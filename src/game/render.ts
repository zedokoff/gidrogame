/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from "three";
import { CELL, FIELD_X, FIELD_Z, MIN_H, NX, NZ, Snow } from "./snow";
import { BallS, BLOCK_Y0, EYE, GameState, GATE_HP, ItemS, LARGE_D, ballMaxHp, PlayerS, SnowmanS, gateScale, snowmanSpheres } from "./types";

const TEAM_COL = [
  { jacket: 0x2f9e44, mitt: 0xd62828, hat: 0x1f6f31 },
  { jacket: 0xf08c00, mitt: 0x1c5fd6, hat: 0xb86500 },
];

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return t;
}

function rnd(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

function kf(u: number, keys: number[][]) {
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) {
      const a = keys[i - 1];
      const b = keys[i];
      const t = (u - a[0]) / (b[0] - a[0] || 1);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return keys[keys.length - 1][1];
}

// лопата: начало координат в середине ручки, лезвие внизу (-y)
function makeShovelModel() {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x9a6a33 });
  const steel = new THREE.MeshLambertMaterial({ color: 0xb4c0d2, emissive: 0x1a2236 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.1, 6), wood);
  g.add(handle);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.05), wood);
  grip.position.y = 0.56;
  g.add(grip);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.03), steel);
  blade.position.y = -0.66;
  g.add(blade);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.02, 0.1, 4), steel);
  tip.rotation.y = Math.PI / 4;
  tip.scale.z = 0.2;
  tip.position.y = -0.88;
  g.add(tip);
  return g;
}

// бутылка: начало у основания, вода — отдельный цилиндр, масштабируется по y
function makeBottleModel() {
  const g = new THREE.Group();
  const glass = new THREE.MeshLambertMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.55 });
  const water = new THREE.MeshLambertMaterial({ color: 0x2a9dff, emissive: 0x0b3a7a });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.26, 10), glass);
  body.position.y = 0.13;
  g.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.08, 10), glass);
  neck.position.y = 0.3;
  g.add(neck);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.035, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  cap.position.y = 0.355;
  g.add(cap);
  const wg = new THREE.CylinderGeometry(0.058, 0.058, 0.24, 10);
  wg.translate(0, 0.12, 0);
  const w = new THREE.Mesh(wg, water);
  w.position.y = 0.01;
  g.add(w);
  return { g, water: w };
}

interface Kid {
  pivot: THREE.Group;
  root: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  bar: Bar;
  shovel: THREE.Group;
  bottle: THREE.Group;
  stars: THREE.Group;
}

interface Bar {
  sprite: THREE.Sprite;
  set: (f: number, col?: string) => void;
}

function makeBar(w: number, h: number): Bar {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 8;
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true, fog: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(w, h, 1);
  let last = -1;
  const set = (f: number, col = "#e63946") => {
    const q = Math.round(f * 62);
    if (q === last) return;
    last = q;
    g.clearRect(0, 0, 64, 8);
    g.fillStyle = "#000";
    g.fillRect(0, 0, 64, 8);
    g.fillStyle = "#333a4d";
    g.fillRect(1, 1, 62, 6);
    g.fillStyle = col;
    g.fillRect(1, 1, q, 6);
    tex.needsUpdate = true;
  };
  set(1);
  return { sprite, set };
}

function makeKid(team: number): Kid {
  const col = TEAM_COL[team];
  const jacket = new THREE.MeshLambertMaterial({ color: col.jacket });
  const mitt = new THREE.MeshLambertMaterial({ color: col.mitt });
  const hat = new THREE.MeshLambertMaterial({ color: col.hat });
  const pants = new THREE.MeshLambertMaterial({ color: 0x2b2f45 });
  const skin = new THREE.MeshLambertMaterial({ color: 0xf2c6a0 });
  const dark = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const pivot = new THREE.Group();
  const root = new THREE.Group();
  pivot.add(root);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), jacket);
  torso.scale.set(1, 1.15, 0.85);
  torso.position.y = 0.64;
  root.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), skin);
  head.position.y = 0.97;
  root.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.175, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hat);
  cap.position.y = 0.99;
  root.add(cap);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), mitt);
  pom.position.y = 1.16;
  root.add(pom);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), dark);
    eye.position.set(sx * 0.06, 0.97, -0.145);
    root.add(eye);
  }
  const mkLimb = (mat: THREE.Material, len: number, rad: number) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.9, len, 7), mat);
    m.position.y = -len / 2;
    g.add(m);
    return g;
  };
  const armL = mkLimb(jacket, 0.34, 0.06);
  const armR = mkLimb(jacket, 0.34, 0.06);
  for (const [a, sx] of [[armL, -1], [armR, 1]] as [THREE.Group, number][]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mitt);
    m.position.y = -0.37;
    a.add(m);
    a.position.set(sx * 0.29, 0.8, 0);
    root.add(a);
  }
  const legL = mkLimb(pants, 0.4, 0.075);
  const legR = mkLimb(pants, 0.4, 0.075);
  for (const [l, sx] of [[legL, -1], [legR, 1]] as [THREE.Group, number][]) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.2), dark);
    boot.position.set(0, -0.4, -0.03);
    l.add(boot);
    l.position.set(sx * 0.1, 0.4, 0);
    root.add(l);
  }
  // «звёздочки» над головой оглушённого игрока
  const stars = new THREE.Group();
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  for (let i = 0; i < 4; i++) {
    const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), starMat);
    const a = (i / 4) * Math.PI * 2;
    st.position.set(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24);
    stars.add(st);
  }
  stars.position.y = 1.3;
  stars.visible = false;
  root.add(stars);
  const bar = makeBar(0.7, 0.09);
  bar.sprite.position.y = 1.5;
  pivot.add(bar.sprite);
  const shovel = makeShovelModel();
  shovel.position.set(0, -0.37, 0);
  shovel.rotation.x = -0.6;
  shovel.visible = false;
  armR.add(shovel);
  const bm = makeBottleModel();
  bm.g.position.set(0, -0.4, 0);
  bm.g.scale.setScalar(1.1);
  bm.g.visible = false;
  armR.add(bm.g);
  return { pivot, root, armL, armR, legL, legR, bar, shovel, bottle: bm.g, stars };
}

interface PView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  fall: number;
  rphase: number; // фаза «бега» по кому
  riding: boolean;
  ease: number; // плавный подъём/спуск камеры при посадке и падении
  inited: boolean;
}

const angLerp = (a: number, b: number, k: number) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  snow: Snow;
  localId: number;
  smooth: boolean;
  scale = 4;

  // снег
  snowGeo!: THREE.BufferGeometry;
  snowAcc = 0;

  // сущности
  kids: Kid[] = [];
  pviews: PView[] = [];
  ballMeshes = new Map<number, THREE.Mesh>();
  ballBars = new Map<number, Bar>();
  ballGeo = new THREE.SphereGeometry(0.5, 16, 12);
  ballMat: THREE.MeshLambertMaterial;
  iceMat: THREE.MeshLambertMaterial;
  blockMats: THREE.MeshLambertMaterial[] = [];
  blockGeo = new THREE.BoxGeometry(1, 1, 1);
  blockMeshes = new Map<number, THREE.Mesh>();
  itemMeshes = new Map<number, { g: THREE.Group; model: THREE.Group; water?: THREE.Mesh }>();
  towerMeshes = new Map<number, { g: THREE.Group; ball: THREE.Mesh }>();
  glowTex!: THREE.CanvasTexture;
  fpShovel = makeShovelModel();
  fpBottle = makeBottleModel();
  smMeshes = new Map<number, { g: THREE.Group; bar: Bar; spheres: THREE.Mesh[] }>();
  gateGroups: THREE.Group[] = [];
  gateBars: Bar[] = [];

  // вид от первого лица
  fp = new THREE.Group();
  fpArmL = new THREE.Group();
  fpArmR = new THREE.Group();
  fpBoot: THREE.Mesh;
  fpPose = { lrx: 0.4, lrz: 0, lx: -0.3, ly: -0.4, lz: -0.2, rrx: 0.4, rrz: 0, rx: 0.3, ry: -0.4, rz: -0.2 };

  // частицы
  pPos: Float32Array;
  pVel: Float32Array;
  pLife: Float32Array;
  pPoints: THREE.Points;
  pNext = 0;
  readonly PMAX = 700;
  flakes: THREE.Points;
  flakePos: Float32Array;
  flakeSeed: Float32Array;

  time = 0;
  camShake = 0;
  disposed = false;

  constructor(canvas: HTMLCanvasElement, snow: Snow, localId: number, smooth: boolean) {
    this.canvas = canvas;
    this.snow = snow;
    this.localId = localId;
    this.smooth = smooth;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.05, 700);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.scene.background = new THREE.Color(0x182650);
    this.scene.fog = new THREE.Fog(0x182650, 45, 170);

    this.ballMat = new THREE.MeshLambertMaterial({
      map: canvasTex(64, 32, (g) => {
        const r = rnd(5);
        g.fillStyle = "#f4f8ff";
        g.fillRect(0, 0, 64, 32);
        for (let i = 0; i < 260; i++) {
          g.fillStyle = r() > 0.5 ? "#c9d8f2" : "#ffffff";
          g.fillRect(Math.floor(r() * 64), Math.floor(r() * 32), 2, 2);
        }
        for (let i = 0; i < 16; i++) {
          g.fillStyle = "#9db2d8";
          g.fillRect(Math.floor(r() * 64), Math.floor(r() * 32), 3, 2);
        }
      }, true),
    });

    this.iceMat = new THREE.MeshLambertMaterial({ color: 0xaee2ff, emissive: 0x1b4f86, map: this.ballMat.map });
    this.glowTex = canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 1, 32, 32, 32);
      gr.addColorStop(0, "rgba(255,255,255,0.95)");
      gr.addColorStop(0.4, "rgba(255,255,255,0.35)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    });
    // сплошной снежный блок: без швов и «кирпичной» кладки, чтобы соседние кубы сливались в цельную стену
    const blockTex = canvasTex(32, 32, (g) => {
      const r = rnd(21);
      g.fillStyle = "#e4eefc";
      g.fillRect(0, 0, 32, 32);
      for (let i = 0; i < 70; i++) {
        g.fillStyle = r() > 0.5 ? "#d6e2f6" : "#f4f8ff";
        g.fillRect(Math.floor(r() * 32), Math.floor(r() * 32), 2, 2);
      }
    });
    this.blockMats = [0xd9ffe4, 0xffedd2].map((c) => new THREE.MeshLambertMaterial({ map: blockTex, color: c }));
    this.buildLights();
    this.buildSky();
    this.buildSnow();
    this.buildFence();
    this.buildHouses();
    this.buildLamps();
    this.buildGates();
    this.buildFirstPerson();
    this.fpBoot = this.fp.children[this.fp.children.length - 1] as THREE.Mesh;
    this.fpShovel.visible = false;
    this.fpBottle.g.visible = false;
    this.fp.add(this.fpShovel);
    this.fp.add(this.fpBottle.g);

    for (let i = 0; i < 2; i++) {
      const k = makeKid(i);
      this.kids.push(k);
      this.scene.add(k.pivot);
      this.pviews.push({ x: 0, y: 0, z: 0, yaw: 0, phase: 0, fall: 0, rphase: 0, riding: false, ease: 0, inited: false });
    }

    // частицы
    this.pPos = new Float32Array(this.PMAX * 3).fill(-100);
    this.pVel = new Float32Array(this.PMAX * 3);
    this.pLife = new Float32Array(this.PMAX);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3));
    this.pPoints = new THREE.Points(
      pg,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.pPoints.frustumCulled = false;
    this.scene.add(this.pPoints);

    // снегопад
    const N = 2600;
    this.flakePos = new Float32Array(N * 3);
    this.flakeSeed = new Float32Array(N);
    const r = rnd(99);
    for (let i = 0; i < N; i++) {
      this.flakePos[i * 3] = (r() - 0.5) * 60;
      this.flakePos[i * 3 + 1] = r() * 28;
      this.flakePos[i * 3 + 2] = (r() - 0.5) * 60;
      this.flakeSeed[i] = r() * 6.28;
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.flakes = new THREE.Points(
      fg,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.flakes.frustumCulled = false;
    this.scene.add(this.flakes);

    this.resize();
  }

  // ---------- сцена ----------
  private buildLights() {
    this.scene.add(new THREE.AmbientLight(0x6678b8, 1.5));
    this.scene.add(new THREE.HemisphereLight(0x7f9cff, 0x22304f, 0.6));
    const moon = new THREE.DirectionalLight(0xb4c8ff, 1.5);
    moon.position.set(0, 60, -85);
    this.scene.add(moon);
  }

  private buildSky() {
    const geo = new THREE.SphereGeometry(450, 24, 16);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const top = new THREE.Color(0x040820);
    const hor = new THREE.Color(0x182650);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, pos.getY(i) / 300));
      c.copy(hor).lerp(top, Math.pow(t, 0.6));
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10;
    this.scene.add(sky);

    // звёзды
    const sp = new Float32Array(400 * 3);
    const r = rnd(7);
    for (let i = 0; i < 400; i++) {
      const th = r() * Math.PI * 2;
      const ph = Math.acos(0.15 + r() * 0.85);
      sp[i * 3] = 400 * Math.sin(ph) * Math.cos(th);
      sp[i * 3 + 1] = 400 * Math.cos(ph);
      sp[i * 3 + 2] = 400 * Math.sin(ph) * Math.sin(th);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, fog: false })));

    // луна
    const moon = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff4d0, fog: false }));
    moon.position.set(0, 190, -300);
    this.scene.add(moon);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: canvasTex(64, 64, (g) => {
          const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
          gr.addColorStop(0, "rgba(255,244,208,0.9)");
          gr.addColorStop(0.3, "rgba(200,215,255,0.35)");
          gr.addColorStop(1, "rgba(120,150,255,0)");
          g.fillStyle = gr;
          g.fillRect(0, 0, 64, 64);
        }),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        transparent: true,
      }),
    );
    glow.position.copy(moon.position);
    glow.scale.set(90, 90, 1);
    this.scene.add(glow);
  }

  private buildSnow() {
    const n = NX * NZ;
    const pos = new Float32Array(n * 3);
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        pos[k * 3] = -FIELD_X + i * CELL;
        pos[k * 3 + 2] = -FIELD_Z + j * CELL;
      }
    }
    const idx = new Uint32Array((NX - 1) * (NZ - 1) * 6);
    let q = 0;
    for (let j = 0; j < NZ - 1; j++) {
      for (let i = 0; i < NX - 1; i++) {
        const a = j * NX + i;
        const b = a + 1;
        const c = a + NX;
        const d = c + 1;
        idx[q++] = a;
        idx[q++] = c;
        idx[q++] = b;
        idx[q++] = b;
        idx[q++] = c;
        idx[q++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.snowGeo = geo;
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.updateSnowMesh();

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: 0xcdd9ef }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0.2;
    this.scene.add(ground);
  }

  updateSnowMesh() {
    const geo = this.snowGeo;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const nor = geo.attributes.normal as THREE.BufferAttribute;
    const col = geo.attributes.color as THREE.BufferAttribute;
    const h = this.snow.h;
    const base = this.snow.base;
    const pa = pos.array as Float32Array;
    const na = nor.array as Float32Array;
    const ca = col.array as Float32Array;
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        const hv = h[k];
        pa[k * 3 + 1] = hv;
        const hl = h[j * NX + (i > 0 ? i - 1 : i)];
        const hr = h[j * NX + (i < NX - 1 ? i + 1 : i)];
        const hd = h[(j > 0 ? j - 1 : j) * NX + i];
        const hu = h[(j < NZ - 1 ? j + 1 : j) * NX + i];
        let nx = hl - hr;
        let nz = hd - hu;
        const ny = 2 * CELL;
        const l = Math.hypot(nx, ny, nz);
        nx /= l;
        nz /= l;
        na[k * 3] = nx;
        na[k * 3 + 1] = ny / l;
        na[k * 3 + 2] = nz;
        // цвет: утоптанный снег темнее и синее
        const ratio = Math.max(0, Math.min(1, hv / Math.max(0.05, base[k])));
        const t = ratio * ratio * (3 - 2 * ratio);
        const bare = hv < MIN_H + 0.04 ? 1 : 0;
        const nz2 = (((i * 7 + j * 13) % 5) - 2) * 0.008;
        let r = 0.6 + 0.37 * t + nz2;
        let g = 0.68 + 0.3 * t + nz2;
        let b = 0.86 + 0.14 * t + nz2;
        const wv = this.snow.wet[k];
        if (wv > 0.02) {
          const m = Math.min(1, wv * 1.5) * 0.85;
          const sh = 0.85 + 0.15 * t;
          r = r * (1 - m) + 0.5 * sh * m;
          g = g * (1 - m) + 0.82 * sh * m;
          b = b * (1 - m) + 1.0 * sh * m;
        } else if (bare) {
          r *= 0.82;
          g *= 0.82;
          b *= 0.86;
        }
        ca[k * 3] = r;
        ca[k * 3 + 1] = g;
        ca[k * 3 + 2] = b;
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
    col.needsUpdate = true;
  }

  private buildFence() {
    const wire = canvasTex(
      16,
      16,
      (g) => {
        g.clearRect(0, 0, 16, 16);
        g.strokeStyle = "#aab4c8";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(16, 16);
        g.moveTo(16, 0);
        g.lineTo(0, 16);
        g.stroke();
      },
      true,
    );
    const post = new THREE.MeshLambertMaterial({ color: 0x4a5870 });
    const mkSide = (len: number, x: number, z: number, rotY: number) => {
      const t = wire.clone();
      t.needsUpdate = true;
      t.repeat.set(len / 0.4, 2.4 / 0.4);
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(len, 2.4),
        new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, color: 0x8a96ad }),
      );
      m.position.set(x, 1.4, z);
      m.rotation.y = rotY;
      this.scene.add(m);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.1), post);
      rail.position.set(x, 2.6, z);
      rail.rotation.y = rotY;
      this.scene.add(rail);
    };
    mkSide(40, 0, -12, 0);
    mkSide(40, 0, 12, 0);
    mkSide(24, -20, 0, Math.PI / 2);
    mkSide(24, 20, 0, Math.PI / 2);
    for (let x = -20; x <= 20; x += 4) {
      for (const z of [-12, 12]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.8, 0.14), post);
        p.position.set(x, 1.4, z);
        this.scene.add(p);
      }
    }
    for (let z = -12; z <= 12; z += 4) {
      for (const x of [-20, 20]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.8, 0.14), post);
        p.position.set(x, 1.4, z);
        this.scene.add(p);
      }
    }
  }

  private buildHouses() {
    const facades: THREE.CanvasTexture[] = [];
    const wallCols = ["#4a4f66", "#5b5260", "#3f4b5e", "#585c6e"];
    for (let v = 0; v < 4; v++) {
      facades.push(
        canvasTex(
          256,
          256,
          (g) => {
            const r = rnd(100 + v * 17);
            g.fillStyle = wallCols[v];
            g.fillRect(0, 0, 256, 256);
            for (let cy = 0; cy < 8; cy++) {
              for (let cx = 0; cx < 8; cx++) {
                const x = cx * 32 + 7;
                const y = cy * 32 + 6;
                const roll = r();
                let c = "#151a2a";
                if (roll < 0.38) c = "#ffd27a";
                else if (roll < 0.48) c = "#ffe9b0";
                else if (roll < 0.55) c = "#9ec8ff";
                g.fillStyle = c;
                g.fillRect(x, y, 18, 20);
                g.fillStyle = "rgba(0,0,0,0.35)";
                g.fillRect(x + 8, y, 2, 20);
                g.fillRect(x, y + 9, 18, 2);
              }
            }
            // панельные швы
            g.fillStyle = "rgba(0,0,0,0.25)";
            for (let i = 0; i < 256; i += 64) g.fillRect(i, 0, 2, 256);
          },
          true,
        ),
      );
    }
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x20243a });
    const defs: [number, number, number, number, number, number][] = [
      // x, z, w, h, d, variant
      [-30, -36, 22, 27, 12, 0],
      [-5, -40, 24, 21, 12, 1],
      [22, -36, 20, 30, 12, 2],
      [-32, 38, 20, 24, 12, 3],
      [-6, 42, 26, 27, 12, 0],
      [24, 38, 22, 21, 12, 1],
      [-50, -8, 12, 24, 26, 2],
      [-52, 22, 12, 30, 20, 3],
      [50, -10, 12, 27, 24, 1],
      [52, 20, 12, 21, 22, 0],
    ];
    for (const [x, z, w, h, d, v] of defs) {
      const mk = (ext: number) => {
        const t = facades[v].clone();
        t.needsUpdate = true;
        t.repeat.set(ext / 24, h / 24);
        return new THREE.MeshBasicMaterial({ map: t, color: 0xc8ccd8 });
      };
      const mats = [mk(d), mk(d), roofMat, roofMat, mk(w), mk(w)];
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
      m.position.set(x, h / 2, z);
      this.scene.add(m);
    }
  }

  private buildLamps() {
    const pole = new THREE.MeshLambertMaterial({ color: 0x2a2f40 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
    const spots: [number, number][] = [
      [-10, -13.6],
      [10, -13.6],
      [-10, 13.6],
      [10, 13.6],
    ];
    for (const [x, z] of spots) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 7, 6), pole);
      p.position.set(x, 3.5, z);
      this.scene.add(p);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2), pole);
      const dir = z < 0 ? 1 : -1;
      arm.position.set(x, 7, z + dir * 1);
      this.scene.add(arm);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), bulbMat);
      bulb.position.set(x, 6.85, z + dir * 1.9);
      this.scene.add(bulb);
      const l = new THREE.PointLight(0xffcf8a, 90, 38, 2);
      l.position.set(x, 6.6, z + dir * 1.9);
      this.scene.add(l);
    }
  }

  private buildGates() {
    const snowM = new THREE.MeshLambertMaterial({ color: 0xe6eefc });
    const brickM = new THREE.MeshLambertMaterial({ color: 0xc4d2ea });
    const dark = new THREE.MeshLambertMaterial({ color: 0x27324a });
    for (let t = 0; t < 2; t++) {
      const grp = new THREE.Group();
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 8), snowM);
      wall.position.set(0, 1.1, 0);
      grp.add(wall);
      for (const sz of [-1, 1]) {
        const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 3.3, 10), brickM);
        tw.position.set(-0.2, 1.65, sz * 4);
        grp.add(tw);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.95, 0.35, 10), snowM);
        cap.position.set(-0.2, 3.4, sz * 4);
        grp.add(cap);
      }
      for (let z = -3.5; z <= 3.5; z += 1) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.6), brickM);
        c.position.set(0.3, 2.4, z);
        grp.add(c);
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.5, 1.8), dark);
      door.position.set(0.62, 0.75, 0);
      grp.add(door);
      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2, 5), dark);
      flagPole.position.set(-0.2, 4.4, 4);
      grp.add(flagPole);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(1.2, 0.8),
        new THREE.MeshBasicMaterial({ color: TEAM_COL[t].jacket, side: THREE.DoubleSide }),
      );
      flag.position.set(-0.2, 4.9, 4.6);
      flag.rotation.y = Math.PI / 2;
      grp.add(flag);
      grp.position.set(t === 0 ? -19 : 19, 0.2, 0);
      grp.rotation.y = t === 0 ? 0 : Math.PI;
      this.scene.add(grp);
      this.gateGroups.push(grp);
      const bar = makeBar(6, 0.7);
      bar.sprite.position.set(t === 0 ? -18.6 : 18.6, 5.6, 0);
      this.scene.add(bar.sprite);
      this.gateBars.push(bar);
    }
  }

  private buildFirstPerson() {
    this.camera.add(this.fp);
    const col = TEAM_COL[this.localId];
    const jacket = new THREE.MeshLambertMaterial({ color: col.jacket });
    const mitt = new THREE.MeshLambertMaterial({ color: col.mitt });
    for (const a of [this.fpArmL, this.fpArmR]) {
      const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.6, 7), jacket);
      sl.position.y = -0.3;
      a.add(sl);
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 6), mitt);
      m.position.y = -0.62;
      a.add(m);
      this.fp.add(a);
    }
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.34), new THREE.MeshLambertMaterial({ color: 0x1b1d28 }));
    boot.position.set(0.18, -0.8, -0.3);
    boot.visible = false;
    this.fp.add(boot);
  }

  // ---------- управление ----------
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.scale = Math.max(2, Math.round(h / 270));
    this.renderer.setSize(Math.max(2, Math.floor(w / this.scale)), Math.max(2, Math.floor(h / this.scale)), false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  applyEvents(events: any[][], applyStamps: boolean) {
    for (const e of events) {
      const k = e[0];
      if (k === "p") {
        if (applyStamps) this.snow.press(e[1], e[2], e[3], e[4], e[5]);
      } else if (k === "w") {
        if (applyStamps) this.snow.wetStamp(e[1], e[2], e[3], e[4]);
      } else if (k === "f") {
        this.puff(e[1], e[2], e[3], e[4], e[5], e[6]);
      }
    }
  }

  puff(x: number, y: number, z: number, n: number, spd: number, up: number) {
    for (let i = 0; i < n; i++) {
      const k = this.pNext;
      this.pNext = (this.pNext + 1) % this.PMAX;
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * spd;
      this.pPos[k * 3] = x + (Math.random() - 0.5) * 0.25;
      this.pPos[k * 3 + 1] = y + Math.random() * 0.15;
      this.pPos[k * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
      this.pVel[k * 3] = Math.cos(a) * s;
      this.pVel[k * 3 + 1] = Math.random() * up + 0.3;
      this.pVel[k * 3 + 2] = Math.sin(a) * s;
      this.pLife[k] = 0.5 + Math.random() * 0.7;
    }
  }

  private updateParticles(dt: number) {
    for (let k = 0; k < this.PMAX; k++) {
      if (this.pLife[k] <= 0) continue;
      this.pLife[k] -= dt;
      if (this.pLife[k] <= 0) {
        this.pPos[k * 3 + 1] = -100;
        continue;
      }
      this.pVel[k * 3 + 1] -= 6 * dt;
      const drag = Math.exp(-1.5 * dt);
      this.pVel[k * 3] *= drag;
      this.pVel[k * 3 + 2] *= drag;
      this.pPos[k * 3] += this.pVel[k * 3] * dt;
      this.pPos[k * 3 + 1] += this.pVel[k * 3 + 1] * dt;
      this.pPos[k * 3 + 2] += this.pVel[k * 3 + 2] * dt;
      const g = this.snow.hAt(this.pPos[k * 3], this.pPos[k * 3 + 2]);
      if (this.pPos[k * 3 + 1] < g) {
        this.pPos[k * 3 + 1] = g;
        this.pVel[k * 3 + 1] = 0;
        this.pVel[k * 3] *= 0.3;
        this.pVel[k * 3 + 2] *= 0.3;
      }
    }
    (this.pPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateFlakes(dt: number) {
    const cp = this.camera.position;
    const arr = (this.flakes.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const t = this.time;
    for (let i = 0; i < this.flakeSeed.length; i++) {
      let y = this.flakePos[i * 3 + 1] - dt * (1.4 + (i % 7) * 0.12);
      if (y < 0) y += 28;
      this.flakePos[i * 3 + 1] = y;
      const sd = this.flakeSeed[i];
      const wx = Math.sin(t * 0.8 + sd) * 0.6 + 0.4;
      const wz = Math.cos(t * 0.6 + sd * 1.3) * 0.4;
      let rx = this.flakePos[i * 3] + wx - cp.x;
      let rz = this.flakePos[i * 3 + 2] + wz - cp.z;
      rx = ((((rx + 30) % 60) + 60) % 60) - 30;
      rz = ((((rz + 30) % 60) + 60) % 60) - 30;
      arr[i * 3] = cp.x + rx;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = cp.z + rz;
    }
    // дрейф по ветру
    for (let i = 0; i < this.flakeSeed.length; i++) this.flakePos[i * 3] += dt * 0.4;
    (this.flakes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  // ---------- кадр ----------
  render(state: GameState, look: { yaw: number; pitch: number }, dt: number) {
    this.time += dt;
    const k = this.smooth ? 1 - Math.exp(-dt * 24) : 1;

    // игроки
    for (let i = 0; i < 2; i++) {
      const p = state.players[i];
      const v = this.pviews[i];
      if (!v.inited) {
        v.x = p.x;
        v.y = p.y;
        v.z = p.z;
        v.yaw = p.yaw;
        v.inited = true;
      }
      const jump = Math.hypot(p.x - v.x, p.z - v.z) > 3;
      const kk = jump ? 1 : k;
      const riding = p.ride >= 0;
      if (riding !== v.riding) {
        v.riding = riding;
        v.ease = 0.6;
      }
      v.ease = Math.max(0, v.ease - dt);
      const ky = v.ease > 0 && !jump ? Math.min(1, dt * 7) : kk;
      v.x += (p.x - v.x) * kk;
      v.y += (p.y - v.y) * ky;
      v.z += (p.z - v.z) * kk;
      if (riding) v.rphase += dt * (3.5 + p.spd * 2.4);
      v.yaw = angLerp(v.yaw, p.yaw, i === this.localId ? 1 : Math.min(1, kk * 1.2));
      const lying = p.st === 1 || p.st === 2;
      v.fall += ((lying ? 1 : 0) - v.fall) * Math.min(1, dt * (lying ? 9 : 3));
      v.phase += p.spd * dt * 2.6;
      this.poseKid(this.kids[i], p, v, dt, i === this.localId, state);
    }

    // шары
    this.syncBalls(state, dt, k);
    this.syncSnowmen(state, dt, k);
    this.syncItems(state, dt);
    this.syncBlocks(state, dt);
    this.syncTowers(state, dt);

    // ворота
    for (let t = 0; t < 2; t++) {
      const g = state.gates[t];
      const grp = this.gateGroups[t];
      const target = gateScale(g);
      grp.scale.y += (target - grp.scale.y) * Math.min(1, dt * 5);
      this.gateBars[t].set(g.hp / GATE_HP, t === 0 ? "#37b24d" : "#f59f00");
      this.gateBars[t].sprite.visible = !g.down;
    }

    this.updateCamera(state, look, dt);
    this.poseFirstPerson(state.players[this.localId], dt, state);

    this.snowAcc += dt;
    if (this.snow.dirty && this.snowAcc > 0.07) {
      this.snow.dirty = false;
      this.snowAcc = 0;
      this.updateSnowMesh();
    }
    this.updateParticles(dt);
    this.updateFlakes(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private poseKid(kid: Kid, p: PlayerS, v: PView, dt: number, local: boolean, state: GameState) {
    const gy = Math.max(0, this.snow.hAt(v.x, v.z) - 0.1);
    kid.pivot.visible = !local;
    kid.bar.sprite.visible = !local && p.st === 0;
    kid.bar.set(p.hp / 100, "#e63946");
    const walk = Math.min(1, p.spd / 3);
    const ph = v.phase;
    let la = -Math.sin(ph) * 0.6 * walk;
    let ra = Math.sin(ph) * 0.6 * walk;
    let lr = 0;
    let rr = 0;
    let leanX = 0;
    let leanZ = 0;
    const t = this.time;
    kid.stars.visible = p.stun > 0 && p.st !== 2 && p.st !== 3;
    kid.stars.rotation.y = t * 4.5;
    kid.shovel.visible = p.item === 1 && p.st === 0;
    kid.bottle.visible = p.item === 2 && p.st === 0;
    if (p.st === 0) {
      if (p.ride >= 0) {
        // стоит на коме: руки в стороны, балансирует
        const sp = Math.min(1, p.spd / 5);
        const w1 = Math.sin(t * 7.3) * (0.15 + 0.2 * sp);
        const w2 = Math.sin(t * 5.1 + 1.3) * (0.15 + 0.2 * sp);
        la = 0.1 + Math.sin(t * 4.3) * 0.25;
        ra = 0.1 + Math.sin(t * 4.3 + 2.1) * 0.25;
        lr = -(1.35 + w1);
        rr = 1.35 + w2;
        leanX = -0.1 * sp + Math.sin(t * 3.7) * 0.05;
        leanZ = Math.sin(t * 3.1) * (0.07 + 0.08 * sp);
      } else if (p.climb > 0) {
        // карабкается: тянется руками вверх
        la = 2.7 + Math.sin(t * 9) * 0.35;
        ra = 2.7 + Math.sin(t * 9 + Math.PI) * 0.35;
        lr = 0.15;
        rr = -0.15;
        leanX = 0.15;
      } else if (p.stun > 0) {
        la = 0.25 + Math.sin(t * 2.3) * 0.2;
        ra = 0.25 + Math.sin(t * 2.3 + 1) * 0.2;
        lr = -0.25;
        rr = 0.25;
        leanX = 0.12;
        leanZ = Math.sin(t * 2.6) * 0.14;
      } else if (p.item === 1) {
        la = ra = 1.0;
        lr = 0.2;
        if (p.swingT > 0) la = ra = kf(1 - p.swingT / 0.36, [[0, 1.0], [0.25, -1.2], [0.5, 1.9], [1, 1.0]]);
        else if (p.scoopT > 0) la = ra = 1.35 + Math.sin(this.time * 12) * 0.1;
      } else if (p.item === 2) {
        ra = 1.25;
        la = 0.2 * walk;
        if (p.drinkT > 0) ra = 2.8;
        kid.bottle.rotation.x = p.scoopT > 0 ? -1.5 : 0;
      } else if (p.rmbMode === 6) {
        // блок: руки скрещены перед лицом
        la = ra = 2.0 + (p.parryT > 0 ? 0.25 : 0);
        lr = 0.55;
        rr = -0.55;
        leanX = -0.08;
      } else if (p.pushT > 0) {
        la = ra = 1.5;
      } else if (p.charge >= 0 && p.held >= 0) {
        la = ra = 2.5 - p.charge * 0.3;
      } else if (p.throwT > 0) {
        la = ra = 1.3;
      } else if (p.held >= 0) {
        la = ra = 1.15;
        lr = 0.3;
        rr = -0.3;
      } else if (p.roll >= 0) {
        la = ra = 0.8;
        leanX = 0.25;
      }
    } else if (p.st === 3) {
      la = ra = 2.9;
      lr = 0.5;
      rr = -0.5;
    } else {
      la = 1.8;
      ra = 1.2;
    }
    const kk = Math.min(1, dt * 18);
    kid.armL.rotation.x += (la - kid.armL.rotation.x) * kk;
    kid.armR.rotation.x += (ra - kid.armR.rotation.x) * kk;
    kid.armL.rotation.z += (lr - kid.armL.rotation.z) * kk;
    kid.armR.rotation.z += (rr - kid.armR.rotation.z) * kk;
    let legL = Math.sin(ph) * 0.7 * walk;
    let legR = -Math.sin(ph) * 0.7 * walk;
    if (p.kickT > 0.05 && p.kickT < 0.35) legR = 1.3;
    if (p.st === 0 && p.ride >= 0) {
      // «бежит» по кому: ноги перебирают, ком крутится под ними
      const amp = 0.7 + 0.35 * Math.min(1, p.spd / 4);
      legL = Math.sin(v.rphase) * amp;
      legR = -Math.sin(v.rphase) * amp;
    } else if (p.st === 0 && p.climb > 0) {
      legL = Math.sin(t * 8) * 0.55;
      legR = -Math.sin(t * 8) * 0.55;
    }
    kid.legL.rotation.x = legL;
    kid.legR.rotation.x = legR;
    kid.root.rotation.x = leanX;
    kid.root.rotation.z = leanZ;

    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), v.yaw);
    if (p.st === 3) {
      // лежит плашмя, лицом в ком: z — наружу от кома, y — вдоль поверхности (голова)
      const n = new THREE.Vector3(p.nx, p.ny, p.nz).normalize();
      const hd = new THREE.Vector3(p.hx, p.hy, p.hz);
      hd.addScaledVector(n, -hd.dot(n));
      if (hd.lengthSq() < 1e-6) hd.set(1, 0, 0).addScaledVector(n, -n.x);
      hd.normalize();
      const xa = new THREE.Vector3().crossVectors(hd, n).normalize();
      kid.pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xa, hd, n));
      kid.pivot.position.set(p.x + n.x * 0.2 - hd.x * 0.6, p.y + n.y * 0.2 - hd.y * 0.6, p.z + n.z * 0.2 - hd.z * 0.6);
      kid.root.position.y = 0;
    } else {
      const axis = new THREE.Vector3(p.fdz, 0, -p.fdx);
      if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
      axis.normalize();
      const qf = new THREE.Quaternion().setFromAxisAngle(axis, v.fall * 1.5);
      kid.pivot.quaternion.copy(qf).multiply(qYaw);
      kid.pivot.position.set(v.x, p.st === 0 ? v.y : Math.max(gy + 0.12, v.y + 0.1), v.z);
      kid.root.position.y = 0;
      if (p.st !== 0) kid.pivot.position.y = gy + 0.1 + (1 - v.fall) * 0.1;
    }
    // подпрыгивание при ходьбе
    if (p.st === 0 && p.onGround) kid.root.position.y = Math.abs(Math.sin(ph)) * 0.03 * walk;
    if (p.st === 0 && p.ride >= 0) kid.root.position.y = Math.abs(Math.sin(v.rphase)) * 0.04;
    // карабкается по кому: тело поднимается вдоль его бока
    if (p.st === 0 && p.climb > 0 && p.roll >= 0) {
      const cb = state.balls.find((b) => b.id === p.roll);
      if (cb) kid.pivot.position.y += Math.min(1, p.climb / 5) * cb.d * 0.75;
    }
  }

  private syncBalls(state: GameState, dt: number, k: number) {
    const seen = new Set<number>();
    const local = state.players[this.localId];
    for (const b of state.balls) {
      seen.add(b.id);
      let m = this.ballMeshes.get(b.id);
      if (!m) {
        m = new THREE.Mesh(this.ballGeo, this.ballMat);
        m.userData = { x: b.x, y: b.y, z: b.z, d: b.d };
        this.ballMeshes.set(b.id, m);
        this.scene.add(m);
      }
      const ud = m.userData as { x: number; y: number; z: number; d: number };
      m.material = b.ice ? this.iceMat : this.ballMat;
      const heldLocal = b.mode === 1 && b.holder === this.localId;
      if (heldLocal) {
        if (m.parent !== this.camera) this.camera.add(m);
        const r = b.d / 2;
        const ch = local.charge > 0 ? Math.min(1, local.charge) : 0;
        if (b.d < 0.3) m.position.set(0.24 - ch * 0.04, -0.3 + ch * 0.1, -0.55 + ch * 0.22);
        else m.position.set(0, -0.22 - r * 0.45 + ch * 0.1, -0.5 - r * 0.9 + ch * 0.35);
        m.scale.setScalar(b.d);
        ud.x = b.x;
        ud.y = b.y;
        ud.z = b.z;
        ud.d = b.d;
        continue;
      }
      if (m.parent !== this.scene) this.scene.add(m);
      m.material = b.ice ? this.iceMat : this.ballMat;
      const jump = Math.hypot(b.x - ud.x, b.z - ud.z) > 2.5;
      const kk = jump || b.mode === 2 ? 1 : k;
      ud.x += (b.x - ud.x) * kk;
      ud.y += (b.y - ud.y) * kk;
      ud.z += (b.z - ud.z) * kk;
      ud.d += (b.d - ud.d) * Math.min(1, dt * 20);
      m.position.set(ud.x, ud.y, ud.z);
      m.scale.setScalar(ud.d);
      m.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]);
      // полоска HP большого кома (видна, когда он повреждён или его катят/держат)
      const mx = ballMaxHp(b);
      const f = Math.max(0, Math.min(1, b.hp / mx));
      const showBar = b.mode === 0 && b.d >= LARGE_D && f < 0.999 && local.ride !== b.id;
      let bar = this.ballBars.get(b.id);
      if (showBar) {
        if (!bar) {
          bar = makeBar(1, 0.1);
          this.ballBars.set(b.id, bar);
          this.scene.add(bar.sprite);
        }
        bar.sprite.visible = true;
        bar.sprite.scale.set(Math.max(0.7, ud.d * 0.7), 0.1, 1);
        bar.sprite.position.set(ud.x, ud.y + ud.d / 2 + 0.3, ud.z);
        bar.set(f, f > 0.5 ? "#37b24d" : f > 0.25 ? "#f59f00" : "#e63946");
      } else if (bar) bar.sprite.visible = false;
    }
    for (const [id, bar] of this.ballBars) {
      if (!seen.has(id)) {
        this.scene.remove(bar.sprite);
        bar.sprite.material.dispose();
        this.ballBars.delete(id);
      }
    }
    for (const [id, m] of this.ballMeshes) {
      if (!seen.has(id)) {
        m.parent?.remove(m);
        this.ballMeshes.delete(id);
      }
    }
  }

  private makeSnowman(sm: SnowmanS) {
    const g = new THREE.Group();
    const white = new THREE.MeshLambertMaterial({ color: 0xf2f6ff });
    const coal = new THREE.MeshBasicMaterial({ color: 0x141414 });
    const carrot = new THREE.MeshLambertMaterial({ color: 0xff7a1a });
    const scarf = new THREE.MeshLambertMaterial({ color: TEAM_COL[sm.team].jacket });
    const sp = snowmanSpheres(sm.d, 0);
    const spheres: THREE.Mesh[] = [];
    sp.forEach((s) => {
      const m = new THREE.Mesh(this.ballGeo, sm.ice && sm.ice[spheres.length] ? this.iceMat : white);
      m.scale.setScalar(s.r * 2);
      m.position.y = s.y;
      g.add(m);
      spheres.push(m);
    });
    const top = sp[sp.length - 1];
    const hr = top.r;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(hr * 0.14, hr * 0.8, 6), carrot);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, top.y, -hr - hr * 0.3);
    g.add(nose);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.1, 6, 6), coal);
      eye.position.set(sx * hr * 0.32, top.y + hr * 0.25, -hr * 0.9);
      g.add(eye);
    }
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.5, hr * 0.6, hr * 0.8, 8), new THREE.MeshLambertMaterial({ color: 0x555b6e }));
    hat.position.set(0, top.y + hr * 1.0, 0);
    g.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.85, hr * 0.85, hr * 0.1, 10), new THREE.MeshLambertMaterial({ color: 0x555b6e }));
    brim.position.set(0, top.y + hr * 0.65, 0);
    g.add(brim);
    const sc = new THREE.Mesh(new THREE.TorusGeometry(hr * 0.75, hr * 0.14, 6, 12), scarf);
    sc.rotation.x = Math.PI / 2;
    sc.position.set(0, top.y - hr * 0.75, 0);
    g.add(sc);
    const mid = sp[Math.min(1, sp.length - 1)];
    for (let i = 0; i < 3; i++) {
      const bt = new THREE.Mesh(new THREE.SphereGeometry(mid.r * 0.1, 6, 6), coal);
      bt.position.set(0, mid.y + (i - 1) * mid.r * 0.4, -mid.r * 0.95);
      g.add(bt);
    }
    const bar = makeBar(Math.max(1, sm.d[0] * 1.2), 0.14);
    bar.sprite.position.y = top.y + hr * 2.2;
    g.add(bar.sprite);
    this.scene.add(g);
    return { g, bar, spheres };
  }

  private syncSnowmen(state: GameState, dt: number, k: number) {
    const seen = new Set<number>();
    for (const sm of state.snowmen) {
      seen.add(sm.id);
      let o = this.smMeshes.get(sm.id);
      if (!o) {
        o = this.makeSnowman(sm);
        o.g.userData = { x: sm.x, z: sm.z, yaw: sm.yaw };
        this.smMeshes.set(sm.id, o);
      }
      const ud = o.g.userData as { x: number; z: number; yaw: number };
      ud.x += (sm.x - ud.x) * k;
      ud.z += (sm.z - ud.z) * k;
      ud.yaw = angLerp(ud.yaw, sm.yaw, Math.min(1, dt * 8));
      o.g.position.set(ud.x, this.snow.hAt(ud.x, ud.z), ud.z);
      o.g.rotation.y = ud.yaw;
      o.g.rotation.z = Math.sin(sm.wt) * 0.07;
      o.bar.set(sm.hp / sm.maxHp, sm.team === 0 ? "#37b24d" : "#f59f00");
    }
    for (const [id, o] of this.smMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(o.g);
        this.smMeshes.delete(id);
      }
    }
  }

  private makeItemMesh(kind: number) {
    const g = new THREE.Group();
    let model: THREE.Group;
    let water: THREE.Mesh | undefined;
    if (kind === 1) {
      model = makeShovelModel();
      model.position.y = 0.6;
      model.rotation.z = 0.35;
      model.scale.setScalar(1.15);
    } else {
      const b = makeBottleModel();
      model = b.g;
      water = b.water;
      model.scale.setScalar(1.7);
      model.position.y = 0.05;
    }
    g.add(model);
    const col = kind === 1 ? 0xffd43b : 0x4dc3ff;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.12, 4, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, depthWrite: false, fog: false, side: THREE.DoubleSide }),
    );
    beam.position.y = 2;
    g.add(beam);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
    glow.scale.set(1.6, 1.6, 1);
    glow.position.y = 0.45;
    g.add(glow);
    this.scene.add(g);
    return { g, model, water };
  }

  private syncItems(state: GameState, dt: number) {
    const seen = new Set<number>();
    for (const it of state.items) {
      seen.add(it.id);
      let o = this.itemMeshes.get(it.id);
      if (!o) {
        o = this.makeItemMesh(it.kind);
        o.g.userData = { x: it.x, y: it.y, z: it.z };
        this.itemMeshes.set(it.id, o);
      }
      const ud = o.g.userData as { x: number; y: number; z: number };
      const k = it.mode === 2 ? 1 : Math.min(1, dt * 14);
      ud.x += (it.x - ud.x) * k;
      ud.y += (it.y - ud.y) * k;
      ud.z += (it.z - ud.z) * k;
      o.g.visible = it.mode !== 1;
      o.g.position.set(ud.x, ud.y, ud.z);
      if (it.kind === 2) {
        if (o.water) o.water.scale.y = Math.max(0.05, it.v);
        o.model.rotation.y += dt * 1.2;
      } else o.model.position.y = 0.6 + Math.sin(this.time * 2) * 0.04;
    }
    for (const [id, o] of this.itemMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(o.g);
        this.itemMeshes.delete(id);
      }
    }
  }

  private syncBlocks(state: GameState, dt: number) {
    const seen = new Set<number>();
    for (const b of state.blocks) {
      seen.add(b.id);
      let m = this.blockMeshes.get(b.id);
      if (!m) {
        m = new THREE.Mesh(this.blockGeo, this.blockMats[b.team].clone());
        m.userData = { y: BLOCK_Y0 + b.lv + 0.5 };
        this.blockMeshes.set(b.id, m);
        this.scene.add(m);
      }
      const ud = m.userData as { y: number };
      ud.y += (BLOCK_Y0 + b.lv + 0.5 - ud.y) * Math.min(1, dt * 12);
      // нижний блок доходит до самой земли — под ним нет щели
      const low = b.lv === 0 ? BLOCK_Y0 : 0;
      m.scale.y = 1 + low;
      m.position.set(b.ix + 0.5, ud.y - low / 2, b.iz + 0.5);
      const f = Math.max(0, Math.min(1, b.hp / 160));
      const mat = m.material as THREE.MeshLambertMaterial;
      const base = b.team === 0 ? [0.85, 1, 0.89] : [1, 0.93, 0.82];
      const sh = 0.4 + 0.6 * f;
      mat.color.setRGB(base[0] * sh, base[1] * sh, base[2] * sh);
    }
    for (const [id, m] of this.blockMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(m);
        (m.material as THREE.Material).dispose();
        this.blockMeshes.delete(id);
      }
    }
  }

  private syncTowers(state: GameState, dt: number) {
    const seen = new Set<number>();
    for (const t of state.towers) {
      seen.add(t.id);
      let o = this.towerMeshes.get(t.id);
      if (!o) {
        const g = new THREE.Group();
        const ball = new THREE.Mesh(this.ballGeo, this.ballMat);
        g.add(ball);
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 6), new THREE.MeshLambertMaterial({ color: 0xff7a1a }));
        nose.rotation.x = -Math.PI / 2;
        nose.position.set(0, 0.02, -t.d * 0.6);
        g.add(nose);
        const band = new THREE.Mesh(new THREE.TorusGeometry(t.d * 0.38, 0.025, 6, 14), new THREE.MeshLambertMaterial({ color: t.team === 0 ? 0x2f9e44 : 0xf08c00 }));
        band.rotation.x = Math.PI / 2;
        band.position.y = -t.d * 0.25;
        g.add(band);
        g.userData = { yaw: t.yaw };
        this.scene.add(g);
        o = { g, ball };
        this.towerMeshes.set(t.id, o);
      }
      const ud = o.g.userData as { yaw: number };
      ud.yaw = angLerp(ud.yaw, t.yaw, Math.min(1, dt * 10));
      o.g.rotation.y = ud.yaw;
      o.g.position.set(t.ix + 0.5, BLOCK_Y0 + 2 + t.d / 2, t.iz + 0.5);
      o.ball.scale.setScalar(t.d);
      o.ball.material = t.ice ? this.iceMat : this.ballMat;
    }
    for (const [id, o] of this.towerMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(o.g);
        this.towerMeshes.delete(id);
      }
    }
  }

  private updateCamera(state: GameState, look: { yaw: number; pitch: number }, dt: number) {
    const p = state.players[this.localId];
    const v = this.pviews[this.localId];
    const cam = this.camera;
    this.camShake = Math.max(0, this.camShake - dt);
    if (p.hurtT > 0.3) this.camShake = 0.25;
    if (p.st === 3) {
      const n = new THREE.Vector3(p.nx, p.ny, p.nz).normalize();
      cam.position.set(p.x + n.x * 0.35, p.y + n.y * 0.35 + 0.1, p.z + n.z * 0.35);
      cam.up.set(0, 1, 0);
      cam.lookAt(p.x + n.x * 4, p.y + n.y * 4, p.z + n.z * 4);
      return;
    }
    cam.up.set(0, 1, 0);
    const lift = 1 - v.fall;
    const bob = p.st === 0 && p.onGround ? Math.abs(Math.sin(v.phase)) * 0.03 * Math.min(1, p.spd / 3) : 0;
    const sh = this.camShake > 0 ? (Math.random() - 0.5) * 0.05 : 0;
    cam.position.set(v.x + sh, v.y + 0.3 + (EYE - 0.3) * lift + bob, v.z);
    const kickDip = p.kickT > 0 ? Math.sin((p.kickT / 0.4) * Math.PI) * 0.12 : 0;
    const tt = this.time;
    let roll = v.fall * 0.25;
    let pw = 0;
    let yw = 0;
    if (p.ride >= 0 && p.st === 0) {
      // балансируем на коме: лёгкое покачивание, сильнее на скорости
      const sp = Math.min(1, p.spd / 5);
      roll += Math.sin(tt * 2.7) * (0.02 + 0.03 * sp) + Math.sin(tt * 5.3) * 0.01 * sp;
      pw += Math.sin(tt * 3.4) * 0.008;
    }
    if (p.climb > 0 && p.st === 0) {
      roll += Math.sin(tt * 9) * 0.012 * Math.min(1, p.climb);
      pw += Math.sin(tt * 7) * 0.01;
    }
    if (p.stun > 0 && p.st === 0) {
      // оглушён: мир плывёт
      const k = Math.min(1, p.stun / 2);
      roll += Math.sin(tt * 1.9) * 0.14 * k;
      pw += Math.sin(tt * 1.3) * 0.07 * k;
      yw += Math.sin(tt * 0.9) * 0.06 * k;
    }
    cam.rotation.set(look.pitch * lift + v.fall * 0.7 - kickDip + pw, look.yaw + yw, roll, "YXZ");
  }

  private poseFirstPerson(p: PlayerS, dt: number, state: GameState) {
    const showFp = p.st === 0;
    this.fp.visible = showFp;
    if (!showFp) return;
    const P = this.fpPose;
    let lrx = 0.5;
    let rrx = 0.5;
    let lrz = 0.08;
    let rrz = -0.08;
    let lx = -0.3;
    let rx = 0.3;
    let ly = -0.45;
    let ry = -0.45;
    let lz = -0.15;
    let rz = -0.15;
    const walk = Math.min(1, p.spd / 3);
    const bobp = this.pviews[this.localId].phase;
    ly += Math.sin(bobp) * 0.02 * walk;
    ry += Math.sin(bobp + Math.PI) * 0.02 * walk;
    const tF = this.time;
    if (p.ride >= 0) {
      // руки в стороны — балансируем
      const w = Math.sin(tF * 6.1) * 0.18;
      lrx = rrx = 0.35;
      lx = -0.5;
      rx = 0.5;
      ly = ry = -0.55;
      lz = rz = -0.5;
      lrz = -1.25 - w;
      rrz = 1.25 + Math.sin(tF * 6.1 + 1.7) * 0.18;
    } else if (p.climb > 0) {
      const j = Math.sin(tF * 12) * 0.08;
      lrx = rrx = 2.3 + j;
      lx = -0.25;
      rx = 0.25;
      ly = ry = -0.35 + Math.sin(tF * 6) * 0.05;
      lz = rz = -0.45;
      lrz = 0.1;
      rrz = -0.1;
    } else if (p.stun > 0) {
      lrx = rrx = 0.2 + Math.sin(tF * 2.3) * 0.15;
      ly = ry = -0.62;
      lrz = -0.2;
      rrz = 0.2;
    } else if (p.rmbMode === 6) {
      // блок: предплечья подняты перед лицом
      const tw = p.blkFx > 0 ? Math.sin(tF * 60) * 0.03 : 0;
      lrx = rrx = 1.85 + (p.parryT > 0 ? 0.2 : 0);
      lx = -0.14 + tw;
      rx = 0.14 - tw;
      ly = ry = -0.2;
      lz = rz = -0.5;
      lrz = 0.35;
      rrz = -0.35;
    } else if (p.pushT > 0) {
      const age = 0.4 - p.pushT;
      const ext = Math.sin(Math.min(1, Math.max(0, (age - 0.02) / 0.3)) * Math.PI);
      lrx = rrx = 1.45;
      lx = -0.2;
      rx = 0.2;
      ly = ry = -0.25;
      lz = rz = -0.1 - ext * 0.55;
      lrz = 0;
      rrz = 0;
    } else if (p.item === 1) {
      lrx = rrx = 1.25;
      lx = -0.1;
      rx = 0.28;
      ly = ry = -0.52;
      lz = -0.55;
      rz = -0.32;
      lrz = 0.3;
      rrz = -0.1;
    } else if (p.item === 2) {
      rrx = 1.3;
      rx = 0.28;
      ry = -0.42;
      rz = -0.45;
      rrz = -0.15;
    } else if (p.held >= 0) {
      const ch = p.charge > 0 ? Math.min(1, p.charge) : 0;
      lrx = rrx = 1.3;
      lx = -0.2 - 0.02 * ch;
      rx = 0.2;
      ly = ry = -0.38 + ch * 0.1;
      lz = rz = -0.3 + ch * 0.25;
      lrz = 0.45;
      rrz = -0.45;
    } else if (p.throwT > 0) {
      const t = p.throwT / 0.3;
      lrx = rrx = 1.6;
      ly = ry = -0.3;
      lz = rz = -0.2 - (1 - t) * 0.4;
      lrz = rrz = 0;
    } else if (p.roll >= 0) {
      lrx = rrx = 1.2;
      lx = -0.28;
      rx = 0.28;
      ly = ry = -0.55;
      lz = rz = -0.5 + Math.sin(bobp * 0.8) * 0.05 * walk;
      lrz = 0.15;
      rrz = -0.15;
    }
    const kk = Math.min(1, dt * 16);
    const l = (a: number, b: number) => a + (b - a) * kk;
    P.lrx = l(P.lrx, lrx);
    P.rrx = l(P.rrx, rrx);
    P.lrz = l(P.lrz, lrz);
    P.rrz = l(P.rrz, rrz);
    P.lx = l(P.lx, lx);
    P.rx = l(P.rx, rx);
    P.ly = l(P.ly, ly);
    P.ry = l(P.ry, ry);
    P.lz = l(P.lz, lz);
    P.rz = l(P.rz, rz);
    this.fpArmL.position.set(P.lx, P.ly, P.lz);
    this.fpArmR.position.set(P.rx, P.ry, P.rz);
    this.fpArmL.rotation.set(P.lrx, 0, P.lrz);
    this.fpArmR.rotation.set(P.rrx, 0, P.rrz);
    // предметы в руках
    this.fpShovel.visible = p.item === 1;
    this.fpBottle.g.visible = p.item === 2;
    if (p.item === 1) {
      let rot = 0.9;
      let px = 0.3;
      let py = -0.35;
      let pz = -0.7;
      if (p.swingT > 0) rot = kf(1 - p.swingT / 0.36, [[0, 0.9], [0.25, -1.3], [0.5, 1.7], [1, 0.9]]);
      else if (p.scoopT > 0) {
        rot = 1.2 + Math.sin(this.time * 12) * 0.08;
        py -= 0.08;
        pz -= 0.1;
      }
      this.fpShovel.position.set(px, py, pz);
      this.fpShovel.rotation.set(rot, 0, 0);
    } else if (p.item === 2) {
      const it = state.items.find((i: ItemS) => i.id === p.itemId);
      this.fpBottle.water.scale.y = Math.max(0.05, it ? it.v : 0);
      if (p.drinkT > 0) {
        const u = Math.sin((1 - p.drinkT / 0.7) * Math.PI);
        this.fpBottle.g.position.set(0.25 - u * 0.25, -0.5 + u * 0.35, -0.5 + u * 0.1);
        this.fpBottle.g.rotation.set(u * 0.9, 0, 0);
      } else if (p.scoopT > 0) {
        this.fpBottle.g.position.set(0.28, -0.35, -0.55);
        this.fpBottle.g.rotation.set(-1.45, 0, 0.1);
      } else {
        this.fpBottle.g.position.set(0.3, -0.58, -0.5);
        this.fpBottle.g.rotation.set(0.15, 0, 0);
      }
    }
    // пинок — виден ботинок
    this.fpBoot.visible = p.kickT > 0;
    if (p.kickT > 0) {
      const t = 1 - p.kickT / 0.4;
      this.fpBoot.position.set(0.15, -0.85 + Math.sin(t * Math.PI) * 0.35, -0.2 - Math.sin(t * Math.PI) * 0.8);
      this.fpBoot.rotation.x = Math.sin(t * Math.PI) * 0.5;
    }
  }

  dispose() {
    this.disposed = true;
    this.renderer.dispose();
  }
}

export type { BallS };
