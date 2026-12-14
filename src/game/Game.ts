import * as THREE from "three";
import { buildWorld, type World } from "./world";
import { Particles } from "./particles";
import { Sfx } from "./audio";
import { Enemy, type EnemyKind } from "./enemies";

export type Phase = "menu" | "playing" | "paused" | "dead";

export interface HudState {
  phase: Phase;
  hp: number;
  maxHp: number;
  mag: number;
  magSize: number;
  reserve: number;
  reloading: boolean;
  wave: number;
  score: number;
  kills: number;
  remaining: number;
  shock: number;
  banner: { text: string; sub: string; key: number };
  boss: { name: string; hp: number; max: number } | null;
  hurtKey: number;
  hitKey: number;
  hitKill: boolean;
  best: number;
  lowHp: boolean;
  pickupMsg: { text: string; key: number };
  locked: boolean;
}

interface Projectile {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  dmg: number;
}

interface Pickup {
  mesh: THREE.Mesh;
  kind: "health" | "ammo";
  life: number;
  baseY: number;
  t: number;
}

interface Effect {
  tick(dt: number): boolean; // false => удалить
}

interface Beam {
  line: THREE.Line;
  life: number;
}

const PLAYER_R = 0.35;
const PLAYER_H = 1.8;
const EYE = 1.65;
const STEP = 0.55;
const GRAVITY = 24;
const MAG = 36;
const FIRE_DT = 0.09;
const DMG = 14;
const SHOCK_CD = 9;
const SHOCK_R = 11;
const BEST_KEY = "gidroshtorm-best";

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const angDiff = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

function raySphere(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, cy: number, cz: number, r: number
): number {
  const lx = cx - ox;
  const ly = cy - oy;
  const lz = cz - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > r * r) return -1;
  const thc = Math.sqrt(r * r - d2);
  let t = tca - thc;
  if (t < 0) t = tca + thc;
  return t;
}

export class Game {
  phase: Phase = "menu";
  touchMode = false;

  private container: HTMLElement;
  private radar: HTMLCanvasElement | null = null;
  private onState: (s: HudState) => void;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(75, 1, 0.05, 400);
  private wScene = new THREE.Scene();
  private wCamera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  private weapon = new THREE.Group();
  private coils: THREE.Mesh[] = [];
  private tip!: THREE.Mesh;
  private flashLight = new THREE.PointLight(0x9fe8ff, 0, 16, 2);

  private world: World;
  private water: Particles;
  private sparks: Particles;
  private sfx = new Sfx();

  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private pickups: Pickup[] = [];
  private effects: Effect[] = [];
  private beams: Beam[] = [];
  private projGeo = new THREE.SphereGeometry(0.2, 10, 8);
  private projMat = new THREE.MeshBasicMaterial({ color: 0x8be8ff });
  private pickGeo = new THREE.OctahedronGeometry(0.3, 0);

  // игрок
  private p = { x: -3, y: 0, z: 11, vx: 0, vz: 0, vy: 0, grounded: true };
  private yaw = 0;
  private pitch = 0.05;
  private hp = 100;
  private maxHp = 100;
  private bobT = 0;
  private stepT = 0;
  private shake = 0;
  private recoil = 0;
  private flash = 0;

  // оружие
  private mag = MAG;
  private reserve = 180;
  private fireCd = 0;
  private reloadT = 0;
  private shockT = 0;

  // ввод
  private keys = new Set<string>();
  private mouseDown = false;
  private touchFire = false;
  private jumpQueued = false;
  private lockOk = false;
  private noLock = false;
  private stick = { id: -1, ox: 0, oy: 0, dx: 0, dy: 0 };
  private look = { id: -1, x: 0, y: 0 };

  // волны
  private wave = 0;
  private score = 0;
  private kills = 0;
  private queue: EnemyKind[] = [];
  private waveState: "idle" | "intermission" | "spawning" | "fighting" | "cleared" = "idle";
  private waveTimer = 0;
  private spawnTimer = 0;
  private banner = { text: "", sub: "", key: 0 };
  private hurtKey = 0;
  private hitKey = 0;
  private hitKill = false;
  private pickupMsg = { text: "", key: 0 };
  private best = 0;

  // время
  private last = 0;
  private time = 0;
  private waterAcc = 0;
  private hudAcc = 0;
  private radarAcc = 0;
  private raf = 0;
  private disposed = false;
  private tmpV = new THREE.Vector3();
  private fwd = new THREE.Vector3();

  constructor(container: HTMLElement, radar: HTMLCanvasElement | null, onState: (s: HudState) => void) {
    this.container = container;
    this.radar = radar;
    this.onState = onState;
    try {
      this.best = Number(localStorage.getItem(BEST_KEY) || 0);
    } catch {
      this.best = 0;
    }

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    container.prepend(this.renderer.domElement);

    this.scene.background = new THREE.Color(15002863);
    this.scene.fog = new THREE.Fog(0xdfe9ec, 50, 150);
    this.scene.add(this.camera);
    this.world = buildWorld(this.scene);
    this.renderer.shadowMap.needsUpdate = true;

    this.water = new Particles(this.scene, 1800, false);
    this.sparks = new Particles(this.scene, 1200, true);
    this.scene.add(this.flashLight);

    this.buildWeapon();
    this.resize();
    this.bind();
    this.resetPlayer();
    this.menuCamera(0);
    this.emit();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ───────────────────────── Оружие (вид от первого лица) ─────────────────────────
  private buildWeapon() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x33444d, metalness: 0.7, roughness: 0.35 });
    const white = new THREE.MeshStandardMaterial({ color: 0xdfe9ec, metalness: 0.2, roughness: 0.5 });
    const glow = new THREE.MeshStandardMaterial({ color: 0xc9a227, emissive: 0xff9d00, emissiveIntensity: 0.5 });
    const cyan = new THREE.MeshBasicMaterial({ color: 0x9ff3ff });
    const w = this.weapon;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.46), metal);
    w.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.3), white);
    top.position.set(0, 0.075, 0.02);
    w.add(top);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.42, 10), metal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01, -0.4);
    w.add(barrel);
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 8, 18), glow);
      c.position.set(0, 0.01, -0.27 - i * 0.1);
      w.add(c);
      this.coils.push(c);
    }
    this.tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), cyan);
    this.tip.position.set(0, 0.01, -0.63);
    w.add(this.tip);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.17, 0.07), metal);
    grip.position.set(0, -0.13, 0.14);
    grip.rotation.x = 0.25;
    w.add(grip);
    const cell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.24, 12),
      new THREE.MeshStandardMaterial({ color: 0x66e0ff, emissive: 0x1aa3d6, emissiveIntensity: 0.9, transparent: true, opacity: 0.85 })
    );
    cell.rotation.x = Math.PI / 2;
    cell.position.set(0.075, 0.0, -0.02);
    w.add(cell);
    w.scale.setScalar(0.7);
    w.position.set(0.2, -0.19, -0.42);
    this.wCamera.add(w);
    this.wScene.add(this.wCamera);
    this.wScene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const dl = new THREE.DirectionalLight(0xfff2d6, 2.5);
    dl.position.set(1, 2, 1);
    this.wScene.add(dl);
  }

  // ───────────────────────── Ввод ─────────────────────────
  private bind() {
    const cv = this.renderer.domElement;
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("pointerlockchange", this.onLockChange);
    document.addEventListener("pointerlockerror", this.onLockError);
    window.addEventListener("mousemove", this.onMouseMove);
    cv.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    cv.addEventListener("touchstart", this.onTouchStart, { passive: false });
    cv.addEventListener("touchmove", this.onTouchMove, { passive: false });
    cv.addEventListener("touchend", this.onTouchEnd, { passive: false });
    cv.addEventListener("touchcancel", this.onTouchEnd, { passive: false });
  }

  private resize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.wCamera.aspect = w / h;
    this.wCamera.updateProjectionMatrix();
    const scale = (h * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.water.material.uniforms.uScale.value = scale;
    this.sparks.material.uniforms.uScale.value = scale;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    this.keys.add(e.code);
    if (this.phase === "playing") {
      if (e.code === "Space") this.jumpQueued = true;
      if (e.code === "KeyR") this.startReload();
      if (e.code === "KeyE" || e.code === "KeyQ") this.shockwave();
      if (e.code === "Escape" || e.code === "KeyP") this.pause();
      if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };
  private onBlur = () => {
    this.keys.clear();
    this.mouseDown = false;
    if (this.phase === "playing" && !this.touchMode) this.pause();
  };
  private onLockChange = () => {
    this.lockOk = document.pointerLockElement === this.renderer.domElement;
    if (this.lockOk) this.noLock = false;
    if (!this.lockOk && this.phase === "playing" && !this.noLock) this.pause();
    this.emit();
  };
  private onLockError = () => {
    // например, внутри iframe без разрешения — играем с перетаскиванием мыши
    this.noLock = true;
    this.emit();
  };
  private onMouseMove = (e: MouseEvent) => {
    if (this.phase !== "playing") return;
    if (this.lockOk || (this.noLock && (e.buttons & 1 || e.buttons & 2))) {
      const s = 0.0022;
      this.yaw -= e.movementX * s;
      this.pitch = clamp(this.pitch - e.movementY * s, -1.5, 1.5);
    }
  };
  private onMouseDown = (e: MouseEvent) => {
    if (this.phase !== "playing") return;
    this.sfx.init();
    if (!this.lockOk && !this.touchMode) this.requestLock();
    if (e.button === 0) this.mouseDown = true;
    if (e.button === 2) this.shockwave();
  };
  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDown = false;
  };

  private onTouchStart = (e: TouchEvent) => {
    e.preventDefault();
    this.sfx.init();
    for (const t of Array.from(e.changedTouches)) {
      if (t.clientX < window.innerWidth * 0.42 && this.stick.id < 0) {
        this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, dx: 0, dy: 0 };
      } else if (this.look.id < 0) {
        this.look = { id: t.identifier, x: t.clientX, y: t.clientY };
      }
    }
  };
  private onTouchMove = (e: TouchEvent) => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stick.id) {
        this.stick.dx = clamp((t.clientX - this.stick.ox) / 55, -1, 1);
        this.stick.dy = clamp((t.clientY - this.stick.oy) / 55, -1, 1);
      } else if (t.identifier === this.look.id) {
        this.yaw -= (t.clientX - this.look.x) * 0.0055;
        this.pitch = clamp(this.pitch - (t.clientY - this.look.y) * 0.0055, -1.5, 1.5);
        this.look.x = t.clientX;
        this.look.y = t.clientY;
      }
    }
  };
  private onTouchEnd = (e: TouchEvent) => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stick.id) this.stick = { id: -1, ox: 0, oy: 0, dx: 0, dy: 0 };
      if (t.identifier === this.look.id) this.look.id = -1;
    }
  };

  // публичные команды для сенсорного интерфейса
  setFire(v: boolean) {
    this.touchFire = v;
    if (v) this.sfx.init();
  }
  jump() {
    this.jumpQueued = true;
  }
  reload() {
    this.startReload();
  }
  shock() {
    this.shockwave();
  }

  // ───────────────────────── Состояние игры ─────────────────────────
  start() {
    this.sfx.init();
    this.reset();
    this.phase = "playing";
    this.requestLock();
    this.beginWave(1);
    this.emit();
  }

  resume() {
    if (this.phase !== "paused") return;
    this.sfx.init();
    this.phase = "playing";
    this.requestLock();
    this.emit();
  }

  pause() {
    if (this.phase !== "playing") return;
    this.phase = "paused";
    this.mouseDown = false;
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
    this.emit();
  }

  private requestLock() {
    if (this.touchMode) return;
    const cv = this.renderer.domElement;
    try {
      const r = cv.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r && typeof r.catch === "function") r.catch(() => (this.noLock = true));
    } catch {
      this.noLock = true;
    }
  }

  private resetPlayer() {
    this.p = { x: -3, y: 0, z: 11, vx: 0, vz: 0, vy: 0, grounded: true };
    this.yaw = 0;
    this.pitch = 0.08;
  }

  private reset() {
    for (const e of this.enemies) {
      this.scene.remove(e.group);
      e.dispose();
    }
    this.enemies = [];
    for (const pr of this.projectiles) this.scene.remove(pr.mesh);
    this.projectiles = [];
    for (const pk of this.pickups) this.scene.remove(pk.mesh);
    this.pickups = [];
    this.effects = [];
    this.resetPlayer();
    this.hp = this.maxHp = 100;
    this.mag = MAG;
    this.reserve = 180;
    this.fireCd = 0;
    this.reloadT = 0;
    this.shockT = 3;
    this.wave = 0;
    this.score = 0;
    this.kills = 0;
    this.queue = [];
    this.waveState = "idle";
    this.shake = 0;
  }

  private beginWave(n: number) {
    this.wave = n;
    const q: EnemyKind[] = [];
    const drops = Math.min(26, 4 + n * 2);
    const elems = n >= 2 ? Math.min(14, Math.floor(n * 1.4)) : 0;
    const golems = n >= 3 ? Math.min(6, Math.floor((n - 1) / 2)) : 0;
    for (let i = 0; i < drops; i++) q.push("drop");
    for (let i = 0; i < elems; i++) q.push("elemental");
    for (let i = 0; i < golems; i++) q.push("golem");
    for (let i = q.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [q[i], q[j]] = [q[j], q[i]];
    }
    const boss = n % 5 === 0;
    if (boss) q.unshift("boss");
    this.queue = q;
    this.waveState = "intermission";
    this.waveTimer = n === 1 ? 3.2 : 4;
    this.banner = {
      text: boss ? `ВОЛНА ${n} — БОСС` : `ВОЛНА ${n}`,
      sub: boss ? "Повелитель Потока поднимается из воды!" : n === 1 ? "Водные элементали атакуют ГЭС" : "Элементали усиливаются",
      key: this.banner.key + 1,
    };
    this.sfx.wave();
    if (boss) setTimeout(() => this.sfx.boss(), 700);
  }

  private die() {
    this.phase = "dead";
    this.mouseDown = false;
    this.sfx.over();
    if (document.pointerLockElement) document.exitPointerLock();
    if (this.score > this.best) {
      this.best = this.score;
      try {
        localStorage.setItem(BEST_KEY, String(this.best));
      } catch {
        /* ignore */
      }
    }
    this.emit();
  }

  private hurt(n: number) {
    if (this.phase !== "playing") return;
    this.hp = Math.max(0, this.hp - n);
    this.hurtKey++;
    this.shake = Math.min(1, this.shake + 0.35);
    this.sfx.hurt();
    if (this.hp <= 0) this.die();
  }

  private say(text: string) {
    this.pickupMsg = { text, key: this.pickupMsg.key + 1 };
  }

  // ───────────────────────── Главный цикл ─────────────────────────
  private loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    this.time += dt;

    // анимация воды (≈30 Гц)
    this.waterAcc += dt;
    if (this.waterAcc > 0.033) {
      this.waterAcc = 0;
      this.world.update(this.time);
    }

    if (this.phase === "playing") {
      this.update(dt);
    } else if (this.phase === "menu" || this.phase === "paused") {
      if (this.phase === "menu") this.menuCamera(dt);
      this.water.update(dt);
      this.sparks.update(dt);
    } else if (this.phase === "dead") {
      this.p.y = Math.max(this.p.y, this.world.colliders.groundAt(this.p.x, this.p.z, this.p.y + 0.6));
      this.camera.position.y += (this.p.y + 0.35 - this.camera.position.y) * Math.min(1, dt * 3);
      this.camera.rotation.z += (0.7 - this.camera.rotation.z) * Math.min(1, dt * 3);
      for (const e of this.enemies) e.animate(dt);
      this.water.update(dt);
      this.sparks.update(dt);
    }

    this.render();

    this.hudAcc += dt;
    if (this.hudAcc > 0.1) {
      this.hudAcc = 0;
      this.emit();
    }
    this.radarAcc += dt;
    if (this.radarAcc > 0.04) {
      this.radarAcc = 0;
      this.drawRadar();
    }
  };

  private menuCamera(dt: number) {
    const t = this.time * 0.12;
    const x = Math.sin(t) * 13;
    this.camera.position.set(x, 8.5 + Math.sin(t * 0.7) * 1.2, 14.5);
    this.camera.lookAt(-3 + Math.sin(t * 0.8) * 2, 5, 0);
    void dt;
  }

  private render() {
    this.flashLight.intensity = this.flash * 45;
    this.flash = Math.max(0, this.flash - 0.016 * 9);
    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    if (this.phase === "playing" || this.phase === "paused") {
      r.clearDepth();
      r.render(this.wScene, this.wCamera);
    }
  }

  // ───────────────────────── Обновление игры ─────────────────────────
  private update(dt: number) {
    this.updatePlayer(dt);
    this.updateWeapon(dt);
    this.updateWaves(dt);
    for (let i = this.enemies.length - 1; i >= 0; i--) this.updateEnemy(this.enemies[i], dt, i);
    this.separate();
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.effects = this.effects.filter((e) => e.tick(dt));
    this.updateBeams(dt);
    this.water.update(dt);
    this.sparks.update(dt);
    this.shockT = Math.max(0, this.shockT - dt);
    this.shake = Math.max(0, this.shake - dt * 1.8);
    this.updateCamera(dt);
  }

  private updatePlayer(dt: number) {
    const p = this.p;
    const col = this.world.colliders;
    let ix = 0;
    let iz = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iz += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iz -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
    if (this.stick.id >= 0) {
      ix += this.stick.dx;
      iz -= this.stick.dy;
    }
    const len = Math.hypot(ix, iz);
    if (len > 1) {
      ix /= len;
      iz /= len;
    }
    const sprint = (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || (this.touchMode && len > 0.9)) && iz > 0;
    let speed = sprint ? 9 : 6.2;
    const ground = col.groundAt(p.x, p.z, p.y + STEP);
    const inWater = p.grounded && ground < 0.25 && p.y < 0.3;
    if (inWater) speed *= 0.82;
    // yaw: вперёд = (-sin, -cos)
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const tx = (-sin * iz + cos * ix) * speed;
    const tz = (-cos * iz - sin * ix) * speed;
    const k = Math.min(1, (p.grounded ? 14 : 3) * dt);
    p.vx += (tx - p.vx) * k;
    p.vz += (tz - p.vz) * k;
    col.moveCircle(p, p.vx * dt, p.vz * dt, PLAYER_R, PLAYER_H, p.y + STEP);

    // вертикаль
    const g = col.groundAt(p.x, p.z, p.y + STEP);
    if (this.jumpQueued && p.grounded) {
      p.vy = 7.8;
      p.grounded = false;
      this.sfx.jump();
    }
    this.jumpQueued = false;
    if (!p.grounded || p.vy > 0 || p.y > g + 0.02) {
      p.vy -= GRAVITY * dt;
      p.y += p.vy * dt;
      if (p.y <= g && p.vy <= 0) {
        if (!p.grounded && p.vy < -6 && g < 0.25) this.splash(p.x, g, p.z, 14, 3);
        p.y = g;
        p.vy = 0;
        p.grounded = true;
      } else {
        p.grounded = false;
      }
    } else {
      p.y = g;
      p.vy = 0;
      p.grounded = true;
    }
    if (p.y < -6) {
      this.resetPlayer();
    }

    const moving = Math.hypot(p.vx, p.vz);
    if (p.grounded && moving > 1) {
      this.bobT += dt * moving * 1.35;
      this.stepT -= dt * moving;
      if (this.stepT <= 0) {
        this.stepT = 2.6;
        if (inWater) {
          this.sfx.step();
          this.splash(p.x, 0.05, p.z, 5, 1.8);
        }
      }
    }
  }

  private splash(x: number, y: number, z: number, n: number, speed: number) {
    this.water.burst(x, y + 0.1, z, n, speed, 0.7, 0.12, 0xbfe9ff, 9, speed * 0.7);
  }

  private updateCamera(dt: number) {
    const p = this.p;
    const moving = Math.hypot(p.vx, p.vz);
    const bob = p.grounded ? Math.sin(this.bobT) * 0.035 * Math.min(1, moving / 6) : 0;
    const sh = this.shake * this.shake;
    this.camera.position.set(
      p.x + (Math.random() - 0.5) * sh * 0.25,
      p.y + EYE + bob + (Math.random() - 0.5) * sh * 0.25,
      p.z + (Math.random() - 0.5) * sh * 0.25
    );
    this.camera.rotation.set(this.pitch + this.recoil * 0.02, this.yaw, (Math.random() - 0.5) * sh * 0.06, "YXZ");
    // оружие
    this.recoil = Math.max(0, this.recoil - dt * 9);
    const w = this.weapon;
    const sway = Math.sin(this.bobT * 0.5) * 0.008 * Math.min(1, moving / 6);
    let rx = this.recoil * 0.07;
    let ry = 0;
    let rz = 0;
    if (this.reloadT > 0) {
      const prog = 1 - this.reloadT / 1.5;
      const s = Math.sin(prog * Math.PI);
      rx -= s * 0.9;
      rz += s * 0.5;
      ry += s * 0.25;
    }
    w.position.set(0.2 + sway, -0.19 + Math.abs(sway) * 0.6 + (this.reloadT > 0 ? -0.05 : 0), -0.42 + this.recoil * 0.05);
    w.rotation.set(rx, ry, rz);
    const t = this.time;
    this.coils.forEach((c, i) => {
      const m = c.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 0.45 + 0.25 * Math.sin(t * 14 - i * 1.3) + this.recoil * 1.2;
    });
    this.tip.scale.setScalar(1 + this.recoil * 1.8 + Math.sin(t * 20) * 0.1);
  }

  // ───────────────────────── Оружие ─────────────────────────
  private updateWeapon(dt: number) {
    this.fireCd -= dt;
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const need = MAG - this.mag;
        const take = Math.min(need, this.reserve);
        this.mag += take;
        this.reserve -= take;
      }
      return;
    }
    const wants = this.mouseDown || this.touchFire;
    if (wants && this.fireCd <= 0) {
      if (this.mag > 0) this.fire();
      else if (this.reserve > 0) this.startReload();
      else {
        this.fireCd = 0.3;
        this.sfx.empty();
      }
    }
  }

  private startReload() {
    if (this.phase !== "playing" || this.reloadT > 0 || this.mag >= MAG || this.reserve <= 0) return;
    this.reloadT = 1.5;
    this.sfx.reload();
  }

  private muzzle(): THREE.Vector3 {
    this.camera.updateMatrixWorld();
    return this.tmpV.set(0.2, -0.16, -0.75).applyMatrix4(this.camera.matrixWorld).clone();
  }

  private fire() {
    this.mag--;
    this.fireCd = FIRE_DT;
    this.recoil = Math.min(1.5, this.recoil + 0.7);
    this.flash = 1;
    this.sfx.shoot();
    this.camera.getWorldDirection(this.fwd);
    const spread = 0.004 + Math.min(0.012, Math.hypot(this.p.vx, this.p.vz) * 0.0015) + (this.p.grounded ? 0 : 0.01);
    const d = this.fwd.clone();
    d.x += (Math.random() - 0.5) * spread * 2;
    d.y += (Math.random() - 0.5) * spread * 2;
    d.z += (Math.random() - 0.5) * spread * 2;
    d.normalize();
    const o = this.camera.position;
    const col = this.world.colliders;
    const range = 90;
    const tWall = col.rayHit(o.x, o.y, o.z, d.x, d.y, d.z, range);
    let bestT = Math.min(tWall, range);
    let target: Enemy | null = null;
    let crit = false;
    for (const e of this.enemies) {
      if (e.state === "dying") continue;
      const pos = e.group.position;
      let tHit = -1;
      let isCrit = false;
      const c = e.def.core;
      const tc = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, pos.x, pos.y + c.y, pos.z, c.r);
      if (tc > 0) {
        tHit = tc;
        isCrit = true;
      }
      for (const s of e.def.hit) {
        const ts = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, pos.x, pos.y + s.y, pos.z, s.r);
        if (ts > 0 && (tHit < 0 || ts < tHit)) {
          tHit = ts;
          isCrit = tc > 0;
        }
      }
      if (tHit > 0 && tHit < bestT) {
        bestT = tHit;
        target = e;
        crit = isCrit;
      }
    }
    const end = new THREE.Vector3(o.x + d.x * bestT, o.y + d.y * bestT, o.z + d.z * bestT);
    const mz = this.muzzle();
    this.flashLight.position.copy(mz);
    this.spawnBeam(mz, end);
    if (target) {
      const dmg = crit ? DMG * 2 : DMG;
      this.sparks.burst(end.x, end.y, end.z, 5, 4, 0.25, 0.16, crit ? 0xfff1a0 : 0xbdf6ff);
      this.water.burst(end.x, end.y, end.z, 6, 3.2, 0.5, 0.11, 0x9fdcff, 9);
      const killed = target.damage(dmg);
      this.hitKey++;
      this.hitKill = killed;
      if (crit) this.sfx.crit();
      else this.sfx.hit();
      target.kbx += d.x * 0.8;
      target.kbz += d.z * 0.8;
      if (killed) this.killEnemy(target);
    } else if (tWall < range) {
      this.sparks.burst(end.x, end.y, end.z, 4, 3, 0.2, 0.12, 0xfff0b0, 6);
    }
  }

  private spawnBeam(a: THREE.Vector3, b: THREE.Vector3) {
    const pts: THREE.Vector3[] = [];
    const n = 9;
    const dir = b.clone().sub(a);
    const len = dir.length();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    const up = new THREE.Vector3().crossVectors(dir, side).normalize();
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const j = i === 0 || i === n ? 0 : Math.min(0.25, len * 0.012);
      const pt = a.clone().lerp(b, f);
      pt.addScaledVector(side, (Math.random() - 0.5) * j * 2).addScaledVector(up, (Math.random() - 0.5) * j * 2);
      pts.push(pt);
      if (i % 2 === 0 && i > 0) this.sparks.emit(pt.x, pt.y, pt.z, 0, 0, 0, 0.1, 0.16, 0x9fe8ff);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0xd8f8ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.scene.add(line);
    this.beams.push({ line, life: 0.07 });
  }

  private updateBeams(dt: number) {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      (b.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, b.life / 0.07);
      if (b.life <= 0) {
        this.scene.remove(b.line);
        b.line.geometry.dispose();
        (b.line.material as THREE.Material).dispose();
        this.beams.splice(i, 1);
      }
    }
  }

  private shockwave() {
    if (this.phase !== "playing" || this.shockT > 0) return;
    this.shockT = SHOCK_CD;
    this.sfx.shock();
    this.shake = 1;
    const { x, y, z } = this.p;
    for (const e of this.enemies) {
      if (e.state === "dying") continue;
      const dx = e.group.position.x - x;
      const dz = e.group.position.z - z;
      const d = Math.hypot(dx, dz);
      if (d > SHOCK_R + e.def.radius || Math.abs(e.group.position.y - y) > 6) continue;
      const f = 1 - d / (SHOCK_R + e.def.radius);
      const killed = e.damage(30 + 60 * f);
      const push = (e.kind === "golem" ? 5 : e.kind === "boss" ? 2 : 14) * (0.4 + f);
      e.kbx += (dx / (d || 1)) * push;
      e.kbz += (dz / (d || 1)) * push;
      e.attackCd += 1.2;
      e.shootCd += 1.2;
      this.sparks.burst(e.group.position.x, e.group.position.y + 1, e.group.position.z, 10, 6, 0.4, 0.2, 0xfff1a0);
      if (killed) this.killEnemy(e);
    }
    this.hitKey++;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (Math.hypot(pr.mesh.position.x - x, pr.mesh.position.z - z) < SHOCK_R) {
        this.sparks.burst(pr.mesh.position.x, pr.mesh.position.y, pr.mesh.position.z, 8, 4, 0.3, 0.15, 0xbdf6ff);
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
    // визуальная волна
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xbdf0ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.15, z);
    this.scene.add(ring);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x8fe0ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
    dome.position.set(x, y, z);
    this.scene.add(dome);
    let t = 0;
    this.effects.push({
      tick: (dt) => {
        t += dt;
        const f = t / 0.6;
        const s = 0.5 + f * SHOCK_R;
        ring.scale.setScalar(s);
        dome.scale.setScalar(s);
        ringMat.opacity = Math.max(0, 0.9 * (1 - f));
        domeMat.opacity = Math.max(0, 0.35 * (1 - f));
        if (f >= 1) {
          this.scene.remove(ring, dome);
          ring.geometry.dispose();
          dome.geometry.dispose();
          ringMat.dispose();
          domeMat.dispose();
          return false;
        }
        return true;
      },
    });
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      this.sparks.emit(x, y + 0.3, z, Math.cos(a) * SHOCK_R * 1.6, 1, Math.sin(a) * SHOCK_R * 1.6, 0.5, 0.3, 0xdff9ff);
    }
  }

  // ───────────────────────── Волны / враги ─────────────────────────
  private updateWaves(dt: number) {
    const alive = this.enemies.filter((e) => e.state !== "dying").length;
    if (this.waveState === "intermission") {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveState = "spawning";
        this.spawnTimer = 0;
      }
    } else if (this.waveState === "spawning") {
      this.spawnTimer -= dt;
      const cap = Math.min(18, 8 + this.wave);
      if (this.spawnTimer <= 0 && alive < cap && this.queue.length) {
        this.spawnEnemy(this.queue.shift()!);
        this.spawnTimer = Math.max(0.35, 1.0 - this.wave * 0.05);
      }
      if (!this.queue.length) this.waveState = "fighting";
    } else if (this.waveState === "cleared") {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) this.beginWave(this.wave + 1);
    } else if (this.waveState === "fighting") {
      if (alive === 0) {
        const bonus = 100 * this.wave;
        this.score += bonus;
        this.hp = Math.min(this.maxHp, this.hp + 25);
        this.reserve = Math.min(360, this.reserve + 60);
        this.say(`Волна отбита! +${bonus} очков, +25 HP, +60 заряда`);
        this.sfx.pickup();
        this.waveState = "cleared";
        this.waveTimer = 2.2;
      }
    }
  }

  private spawnPos(): { x: number; z: number } {
    const pts = this.world.spawnPoints.filter((s) => Math.hypot(s.x - this.p.x, s.z - this.p.z) > 10);
    const list = pts.length ? pts : this.world.spawnPoints;
    const s = list[Math.floor(Math.random() * list.length)];
    return { x: s.x + (Math.random() - 0.5) * 1.5, z: s.z + (Math.random() - 0.5) * 1.2 };
  }

  private spawnEnemy(kind: EnemyKind, at?: { x: number; z: number }) {
    const e = new Enemy(kind, this.wave);
    const s = at ?? this.spawnPos();
    const col = this.world.colliders;
    e.group.position.set(s.x, col.groundAt(s.x, s.z, 1), s.z);
    e.stuckX = s.x;
    e.stuckZ = s.z;
    this.scene.add(e.group);
    this.enemies.push(e);
    this.splash(s.x, e.group.position.y, s.z, kind === "boss" ? 50 : 16, kind === "boss" ? 6 : 3.5);
    this.sfx.spawn();
    if (kind === "boss") {
      this.shake = Math.max(this.shake, 0.5);
    }
  }

  private killEnemy(e: Enemy) {
    if (e.state === "dying") return;
    e.startDying();
    const pos = e.group.position;
    this.score += e.def.score;
    this.kills++;
    this.sfx.kill();
    const n = e.kind === "boss" ? 120 : e.kind === "golem" ? 55 : e.kind === "elemental" ? 32 : 16;
    this.water.burst(pos.x, pos.y + e.def.height * 0.5, pos.z, n, 5 + e.def.height, 0.9, 0.16 + e.def.radius * 0.1, 0xa6dcff, 12);
    this.sparks.burst(pos.x, pos.y + e.def.core.y, pos.z, 10, 4, 0.4, 0.2, e.kind === "golem" ? 0xfff1a0 : 0xbdf6ff);
    // трофеи
    const r = Math.random();
    if (e.kind === "boss") {
      this.dropPickup(pos.x - 1, pos.z, "health");
      this.dropPickup(pos.x + 1, pos.z, "ammo");
      this.dropPickup(pos.x, pos.z + 1.2, "health");
    } else if (e.kind === "golem") {
      this.dropPickup(pos.x, pos.z, r < 0.5 ? "health" : "ammo");
    } else if (e.kind === "elemental" && r < 0.3) {
      this.dropPickup(pos.x, pos.z, r < 0.15 ? "health" : "ammo");
    } else if (e.kind === "drop" && r < 0.06) {
      this.dropPickup(pos.x, pos.z, "ammo");
    }
  }

  private dropPickup(x: number, z: number, kind: "health" | "ammo") {
    const col = this.world.colliders;
    const gy = col.groundAt(x, z, this.p.y + 1.5);
    const color = kind === "health" ? 0x3cffb0 : 0xffd84a;
    const mesh = new THREE.Mesh(this.pickGeo, new THREE.MeshBasicMaterial({ color }));
    mesh.scale.setScalar(kind === "health" ? 1.15 : 1);
    mesh.position.set(x, gy + 0.8, z);
    this.scene.add(mesh);
    this.pickups.push({ mesh, kind, life: 22, baseY: gy + 0.8, t: Math.random() * 6 });
  }

  private updatePickups(dt: number) {
    const p = this.p;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life -= dt;
      pk.t += dt;
      pk.mesh.rotation.y += dt * 2.5;
      pk.mesh.position.y = pk.baseY + Math.sin(pk.t * 3) * 0.12;
      if (pk.life < 4) pk.mesh.visible = Math.sin(pk.life * 14) > -0.3;
      if (Math.hypot(pk.mesh.position.x - p.x, pk.mesh.position.z - p.z) < 1.4 && Math.abs(pk.baseY - p.y) < 2.2) {
        if (pk.kind === "health") {
          if (this.hp >= this.maxHp) continue;
          this.hp = Math.min(this.maxHp, this.hp + 25);
          this.say("+25 здоровья");
        } else {
          this.reserve = Math.min(360, this.reserve + 48);
          this.say("+48 заряда");
        }
        this.sfx.pickup();
        pk.life = 0;
      }
      if (pk.life <= 0) {
        this.scene.remove(pk.mesh);
        (pk.mesh.material as THREE.Material).dispose();
        this.pickups.splice(i, 1);
      }
    }
  }

  private hasLOS(fx: number, fy: number, fz: number, tx: number, ty: number, tz: number): boolean {
    const dx = tx - fx;
    const dy = ty - fy;
    const dz = tz - fz;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.1) return true;
    const t = this.world.colliders.rayHit(fx, fy, fz, dx / d, dy / d, dz / d, d);
    return t > d - 0.4;
  }

  private shootBolt(e: Enemy, spreadYaw = 0, speed = 13, dmg = 10) {
    const p = this.p;
    const pos = e.group.position;
    const sy = pos.y + e.def.core.y;
    let dx = p.x - pos.x;
    let dy = p.y + 1.1 - sy;
    let dz = p.z - pos.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    dx /= d;
    dy /= d;
    dz /= d;
    if (spreadYaw) {
      const c = Math.cos(spreadYaw);
      const s = Math.sin(spreadYaw);
      const nx = dx * c - dz * s;
      const nz = dx * s + dz * c;
      dx = nx;
      dz = nz;
    }
    const mesh = new THREE.Mesh(this.projGeo, this.projMat);
    const off = e.def.radius + 0.3;
    mesh.position.set(pos.x + dx * off, sy + dy * off, pos.z + dz * off);
    mesh.scale.setScalar(e.kind === "boss" ? 1.5 : 1);
    this.scene.add(mesh);
    this.projectiles.push({ mesh, vx: dx * speed, vy: dy * speed, vz: dz * speed, life: 5, dmg });
    this.sfx.enemyShot();
  }

  private updateProjectiles(dt: number) {
    const p = this.p;
    const col = this.world.colliders;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const m = pr.mesh.position;
      m.x += pr.vx * dt;
      m.y += pr.vy * dt;
      m.z += pr.vz * dt;
      pr.life -= dt;
      this.water.emit(m.x, m.y, m.z, 0, 0, 0, 0.3, 0.2, 0x8be8ff);
      let remove = pr.life <= 0;
      if (!remove && Math.hypot(m.x - p.x, m.z - p.z) < 0.6 && m.y > p.y - 0.1 && m.y < p.y + PLAYER_H + 0.1) {
        this.hurt(pr.dmg);
        this.splash(m.x, m.y, m.z, 10, 3);
        remove = true;
      } else if (!remove && (col.inside(m.x, m.y, m.z) || m.y < 0)) {
        this.splash(m.x, Math.max(0, m.y), m.z, 8, 2.5);
        remove = true;
      }
      if (remove) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateEnemy(e: Enemy, dt: number, index: number) {
    const col = this.world.colliders;
    const p = this.p;
    const pos = e.group.position;
    e.animate(dt);
    if (e.state === "dying") {
      if (e.stateT > 0.4) {
        this.scene.remove(e.group);
        e.dispose();
        this.enemies.splice(index, 1);
      }
      return;
    }
    if (e.state === "spawning") return;

    let dx = p.x - pos.x;
    let dz = p.z - pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    dx /= dist;
    dz /= dist;
    const dy = p.y - pos.y;
    const def = e.def;

    // поворот лицом к игроку
    const targetYaw = Math.atan2(dx, dz);
    e.group.rotation.y += angDiff(e.group.rotation.y, targetYaw) * Math.min(1, dt * 7);

    // поведение
    let want = 0;
    let strafe = 0;
    switch (e.kind) {
      case "drop":
        want = 1;
        break;
      case "elemental":
        if (dist > 12) want = 1;
        else if (dist < 5) want = -0.7;
        else strafe = e.side * 0.6;
        if (dist < 20 && dist > 4) want += 0.0;
        break;
      case "golem":
        want = dist > 1.6 + def.radius ? 1 : 0;
        break;
      case "boss":
        if (dist > 10) want = 1;
        else if (dist < 5) want = -0.4;
        else strafe = e.side * 0.5;
        break;
    }
    // обход препятствий
    let mdx = dx * want - dz * strafe;
    let mdz = dz * want + dx * strafe;
    if (e.blockT > 0.3 && p.y > pos.y + 1.5 && e.kind !== "drop") {
      // игрок выше, а путь прегражден зданием: обходим к берегу и поднимаемся там
      const wx = (pos.x < -5 ? -16 : 16) - pos.x;
      const wz = 2 - pos.z;
      const wl = Math.hypot(wx, wz) || 1;
      mdx = wx / wl;
      mdz = wz / wl;
    } else if (e.blockT > 0.3) {
      const a = e.side * 1.25;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const nx = mdx * c - mdz * s;
      const nz = mdx * s + mdz * c;
      mdx = nx;
      mdz = nz;
      if (Math.abs(want) < 0.1 && Math.abs(strafe) < 0.1) {
        mdx = dx * e.side;
        mdz = dz * e.side;
      }
    }
    const speed = def.speed * e.speedMul * (e.windup > 0 ? 0.05 : 1);
    const tvx = mdx * speed;
    const tvz = mdz * speed;
    const k = Math.min(1, dt * 6);
    e.vx += (tvx - e.vx) * k;
    e.vz += (tvz - e.vz) * k;
    e.kbx *= Math.exp(-dt * 5);
    e.kbz *= Math.exp(-dt * 5);
    const ox = pos.x;
    const oz = pos.z;
    const stepUp = pos.y + STEP;
    col.moveCircle(pos, (e.vx + e.kbx) * dt, (e.vz + e.kbz) * dt, def.radius, def.height, stepUp);
    const moved = Math.hypot(pos.x - ox, pos.z - oz);
    const intended = Math.hypot(tvx, tvz) * dt;
    e.moving = moved > 0.002;
    if (intended > 0.001 && moved < intended * 0.4) e.blockT += dt;
    else e.blockT = Math.max(0, e.blockT - dt * 2);
    if (e.blockT > 2.4) {
      e.side = -e.side;
      e.blockT = 0.9;
    }

    // «стекание» по стенам, если игрок выше
    const maxTop = p.y + 0.35;
    const ct = col.climbTarget(pos, def.radius, stepUp, maxTop);
    const gy = col.groundAt(pos.x, pos.z, Math.max(stepUp, ct > -Infinity ? ct : stepUp), 0.05);
    const targetY = ct > -Infinity ? Math.max(ct, gy) : gy;
    const dyy = targetY - pos.y;
    pos.y += clamp(dyy, -14 * dt, 3.6 * dt);

    // застрял надолго — «перетекает» к новой точке
    e.stuckT += dt;
    if (e.stuckT > 3) {
      const mv = Math.hypot(pos.x - e.stuckX, pos.z - e.stuckZ);
      if (mv < 0.9 && dist > 4 && e.kind !== "boss") {
        const s = this.spawnPos();
        this.splash(pos.x, pos.y, pos.z, 10, 3);
        pos.set(s.x, col.groundAt(s.x, s.z, 1), s.z);
        this.splash(s.x, pos.y, s.z, 10, 3);
      }
      e.stuckT = 0;
      e.stuckX = pos.x;
      e.stuckZ = pos.z;
    }

    // атаки
    e.attackCd -= dt;
    e.shootCd -= dt;
    e.armPose += ((e.windup > 0 ? 1 : e.shootCd > 0 && e.shootCd < 0.25 && e.kind === "elemental" ? 0.7 : 0) - e.armPose) * Math.min(1, dt * 10);
    const reach = def.radius + PLAYER_R + 0.55;
    const chestY = pos.y + def.core.y;

    if (e.kind === "drop") {
      if (dist < reach + 0.1 && Math.abs(dy) < 1.8) {
        this.hurt(def.melee);
        this.splash(pos.x, pos.y, pos.z, 18, 4);
        e.hp = 0;
        e.startDying();
        this.sfx.kill();
      }
    } else if (e.kind === "elemental") {
      if (dist < reach && Math.abs(dy) < 2 && e.attackCd <= 0) {
        this.hurt(def.melee);
        e.attackCd = 1.2;
        this.splash(p.x, p.y + 1, p.z, 8, 3);
      }
      if (dist < 24 && dist > 3 && e.shootCd <= 0 && this.hasLOS(pos.x, chestY, pos.z, p.x, p.y + 1.1, p.z)) {
        this.shootBolt(e, (Math.random() - 0.5) * 0.08, 12 + this.wave * 0.4, 10);
        e.shootCd = Math.max(1.1, 2.6 - this.wave * 0.08) + Math.random() * 1.2;
      } else if (e.shootCd <= 0) {
        e.shootCd = 0.4;
      }
    } else {
      // голем / босс — удар по земле
      const slamR = e.kind === "boss" ? 6.5 : 4.4;
      if (e.windup > 0) {
        e.windup -= dt;
        if (e.windup <= 0) {
          this.slam(e, slamR);
          e.attackCd = e.kind === "boss" ? 2.2 : 2.4;
        }
      } else if (e.attackCd <= 0 && dist < slamR - 1 && Math.abs(dy) < 2.5) {
        e.windup = 0.85;
      }
      if (e.kind === "boss") {
        e.specialCd -= dt;
        if (e.shootCd <= 0 && dist < 32 && this.hasLOS(pos.x, chestY, pos.z, p.x, p.y + 1.1, p.z)) {
          const n = 7;
          for (let i = 0; i < n; i++) this.shootBolt(e, (i - (n - 1) / 2) * 0.16, 11, 12);
          e.shootCd = 3.2;
        } else if (e.shootCd <= 0) e.shootCd = 0.5;
        if (e.specialCd <= 0) {
          e.specialCd = 13;
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * 6.28;
            this.spawnEnemy("drop", { x: pos.x + Math.cos(a) * 2.5, z: pos.z + Math.sin(a) * 2.5 });
          }
        }
      } else if (dist > 7 && dist < 18 && e.shootCd <= 0 && this.hasLOS(pos.x, chestY, pos.z, p.x, p.y + 1.1, p.z)) {
        // голем иногда швыряет сгусток
        this.shootBolt(e, 0, 10, 14);
        e.shootCd = 4 + Math.random() * 2;
      } else if (e.shootCd <= 0) e.shootCd = 0.6;
    }
  }

  private slam(e: Enemy, radius: number) {
    const pos = e.group.position;
    const p = this.p;
    this.sfx.slam();
    const d = Math.hypot(p.x - pos.x, p.z - pos.z);
    this.shake = Math.max(this.shake, clamp(1 - d / 18, 0.1, 0.9));
    if (d < radius + PLAYER_R && Math.abs(p.y - pos.y) < 2.2) {
      this.hurt(Math.round(e.def.melee * (1 - 0.4 * (d / radius))));
      // отбросить игрока
      const nx = (p.x - pos.x) / (d || 1);
      const nz = (p.z - pos.z) / (d || 1);
      p.vx += nx * 9;
      p.vz += nz * 9;
    }
    this.water.burst(pos.x, pos.y + 0.2, pos.z, 50, radius * 2.2, 0.8, 0.2, 0xbfe9ff, 12, 3);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffb25a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.12, pos.z);
    this.scene.add(ring);
    let t = 0;
    this.effects.push({
      tick: (dt) => {
        t += dt;
        const f = t / 0.45;
        ring.scale.setScalar(0.5 + f * radius);
        mat.opacity = Math.max(0, 0.8 * (1 - f));
        if (f >= 1) {
          this.scene.remove(ring);
          ring.geometry.dispose();
          mat.dispose();
          return false;
        }
        return true;
      },
    });
  }

  private separate() {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.state !== "alive") continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.state !== "alive") continue;
        const dx = b.group.position.x - a.group.position.x;
        const dz = b.group.position.z - a.group.position.z;
        const d = Math.hypot(dx, dz);
        const min = (a.def.radius + b.def.radius) * 0.85;
        if (d < min && d > 0.0001) {
          const push = (min - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          const wa = b.def.radius / (a.def.radius + b.def.radius);
          a.group.position.x -= nx * push * 2 * wa * 0.5;
          a.group.position.z -= nz * push * 2 * wa * 0.5;
          b.group.position.x += nx * push * 2 * (1 - wa) * 0.5;
          b.group.position.z += nz * push * 2 * (1 - wa) * 0.5;
        }
      }
    }
  }

  // ───────────────────────── Радар и HUD ─────────────────────────
  private drawRadar() {
    const cv = this.radar;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const W = cv.width;
    const c = W / 2;
    const range = 26;
    const sc = c / range;
    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(6,40,44,0.62)";
    ctx.fillRect(0, 0, W, W);
    ctx.strokeStyle = "rgba(120,230,230,0.18)";
    ctx.lineWidth = 1;
    for (const r of [range / 3, (2 * range) / 3]) {
      ctx.beginPath();
      ctx.arc(c, c, r * sc, 0, Math.PI * 2);
      ctx.stroke();
    }
    const cs = Math.cos(this.yaw);
    const sn = Math.sin(this.yaw);
    const toScreen = (wx: number, wz: number) => {
      const rx = wx - this.p.x;
      const rz = wz - this.p.z;
      // вперёд игрока (-sin,-cos) → вверх экрана
      const fx = rx * -sn + rz * -cs;
      const sx = rx * cs + rz * -sn;
      return [c + sx * sc, c - fx * sc];
    };
    // контур локации
    const rect = [
      [-19, -3],
      [19, -3],
      [19, 16],
      [-19, 16],
    ];
    ctx.strokeStyle = "rgba(160,255,240,0.45)";
    ctx.beginPath();
    rect.forEach(([x, z], i) => {
      const [sx, sy] = toScreen(x, z);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.stroke();
    const [bx0, by0] = toScreen(-12, -3);
    const [bx1, by1] = toScreen(2, 7);
    ctx.fillStyle = "rgba(160,255,240,0.18)";
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.lineTo(toScreen(2, -3)[0], toScreen(2, -3)[1]);
    ctx.lineTo(bx1, by1);
    ctx.lineTo(toScreen(-12, 7)[0], toScreen(-12, 7)[1]);
    ctx.closePath();
    ctx.fill();
    for (const e of this.enemies) {
      if (e.state === "dying") continue;
      let [sx, sy] = toScreen(e.group.position.x, e.group.position.z);
      const dx = sx - c;
      const dy = sy - c;
      const d = Math.hypot(dx, dy);
      let a = 1;
      if (d > c - 5) {
        sx = c + (dx / d) * (c - 5);
        sy = c + (dy / d) * (c - 5);
        a = 0.55;
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = e.def.radar;
      ctx.beginPath();
      ctx.arc(sx, sy, e.kind === "boss" ? 6 : e.kind === "golem" ? 4.5 : e.kind === "elemental" ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const pk of this.pickups) {
      const [sx, sy] = toScreen(pk.mesh.position.x, pk.mesh.position.z);
      ctx.fillStyle = pk.kind === "health" ? "#3cffb0" : "#ffd84a";
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
    }
    // игрок и сектор обзора
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.arc(c, c, c, -Math.PI / 2 - 0.65, -Math.PI / 2 + 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(c, c - 6);
    ctx.lineTo(c - 4.5, c + 4);
    ctx.lineTo(c + 4.5, c + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private emit() {
    const boss = this.enemies.find((e) => e.kind === "boss" && e.state !== "dying");
    const alive = this.enemies.filter((e) => e.state !== "dying").length;
    this.onState({
      phase: this.phase,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      mag: this.mag,
      magSize: MAG,
      reserve: this.reserve,
      reloading: this.reloadT > 0,
      wave: this.wave,
      score: this.score,
      kills: this.kills,
      remaining: this.queue.length + alive,
      shock: 1 - this.shockT / SHOCK_CD,
      banner: this.banner,
      boss: boss ? { name: boss.def.name, hp: Math.max(0, boss.hp), max: boss.maxHp } : null,
      hurtKey: this.hurtKey,
      hitKey: this.hitKey,
      hitKill: this.hitKill,
      best: Math.max(this.best, this.phase === "dead" ? this.score : 0),
      lowHp: this.hp < 30,
      pickupMsg: this.pickupMsg,
      locked: this.lockOk || this.noLock || this.touchMode,
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    document.removeEventListener("pointerlockerror", this.onLockError);
    window.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("mouseup", this.onMouseUp);
    if (document.pointerLockElement) document.exitPointerLock();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
