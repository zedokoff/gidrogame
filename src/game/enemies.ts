import * as THREE from "three";

export type EnemyKind = "drop" | "elemental" | "golem" | "boss";

export interface EnemyDef {
  name: string;
  hp: number;
  speed: number;
  radius: number;
  height: number;
  melee: number;
  score: number;
  scale: number;
  hit: { y: number; r: number }[];
  core: { y: number; r: number };
  radar: string;
}

export const DEFS: Record<EnemyKind, EnemyDef> = {
  drop: {
    name: "Капля-бегунок",
    hp: 24,
    speed: 6,
    radius: 0.38,
    height: 0.9,
    melee: 9,
    score: 10,
    scale: 1,
    hit: [{ y: 0.5, r: 0.46 }],
    core: { y: 0.5, r: 0.2 },
    radar: "#5fd0ff",
  },
  elemental: {
    name: "Водный элементаль",
    hp: 75,
    speed: 2.9,
    radius: 0.5,
    height: 2,
    melee: 14,
    score: 30,
    scale: 1,
    hit: [
      { y: 0.7, r: 0.55 },
      { y: 1.3, r: 0.5 },
      { y: 1.78, r: 0.3 },
    ],
    core: { y: 1.25, r: 0.3 },
    radar: "#3a8dff",
  },
  golem: {
    name: "Гидро-голем",
    hp: 300,
    speed: 1.8,
    radius: 0.95,
    height: 3.4,
    melee: 28,
    score: 100,
    scale: 1,
    hit: [
      { y: 0.9, r: 0.95 },
      { y: 2, r: 1.1 },
      { y: 3.05, r: 0.5 },
    ],
    core: { y: 2.05, r: 0.5 },
    radar: "#18d9b6",
  },
  boss: {
    name: "Повелитель Потока",
    hp: 1400,
    speed: 2.1,
    radius: 1.55,
    height: 5.6,
    melee: 40,
    score: 1000,
    scale: 1.65,
    hit: [
      { y: 0.9 * 1.65, r: 0.95 * 1.65 },
      { y: 2 * 1.65, r: 1.1 * 1.65 },
      { y: 3.05 * 1.65, r: 0.5 * 1.65 },
    ],
    core: { y: 2.05 * 1.65, r: 0.55 * 1.65 },
    radar: "#ff4de1",
  },
};

const WHITE = new THREE.Color(0xffffff);
let sphereGeo: THREE.SphereGeometry | null = null;
let coneGeo: THREE.ConeGeometry | null = null;

const PALETTE: Record<EnemyKind, { body: number; emissive: number; core: number }> = {
  drop: { body: 0x4ec3ff, emissive: 0x0a6fc0, core: 0xd2fbff },
  elemental: { body: 0x2f8dff, emissive: 0x0a3f99, core: 0xa6fdff },
  golem: { body: 0x1fa89a, emissive: 0x0a5a55, core: 0xfff1a0 },
  boss: { body: 0x6a5cff, emissive: 0x24137a, core: 0xff59e6 },
};

export class Enemy {
  kind: EnemyKind;
  def: EnemyDef;
  hp: number;
  maxHp: number;
  group = new THREE.Group();
  vx = 0;
  vz = 0;
  kbx = 0;
  kbz = 0;
  state: "spawning" | "alive" | "dying" = "spawning";
  stateT = 0;
  t = Math.random() * 10;
  attackCd = 1 + Math.random();
  shootCd = 1.5 + Math.random() * 2;
  windup = 0; // >0 — замах голема
  specialCd = 6;
  flash = 0;
  side = Math.random() < 0.5 ? -1 : 1;
  blockT = 0;
  stuckT = 0;
  stuckX = 0;
  stuckZ = 0;
  armPose = 0;
  moving = false;
  speedMul: number;
  private body: THREE.Mesh[] = [];
  private bodyMat: THREE.MeshStandardMaterial;
  private coreMat: THREE.MeshBasicMaterial;
  private coreMesh: THREE.Mesh;
  private root = new THREE.Group();
  private orbiters: { m: THREE.Mesh; r: number; s: number; ph: number; y: number }[] = [];
  private arms: THREE.Group[] = [];
  private baseCore: THREE.Color;

  constructor(kind: EnemyKind, wave: number) {
    this.kind = kind;
    this.def = DEFS[kind];
    const hpMul = 1 + Math.max(0, wave - 1) * 0.1;
    this.maxHp = Math.round(this.def.hp * hpMul);
    this.hp = this.maxHp;
    this.speedMul = 1 + Math.min(0.35, wave * 0.025) + (Math.random() - 0.5) * 0.15;
    sphereGeo ??= new THREE.SphereGeometry(1, 16, 12);
    coneGeo ??= new THREE.ConeGeometry(1, 1, 6);
    const pal = PALETTE[kind];
    this.bodyMat = new THREE.MeshStandardMaterial({
      color: pal.body,
      emissive: pal.emissive,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.74,
      roughness: 0.06,
      metalness: 0.1,
      depthWrite: false,
    });
    this.coreMat = new THREE.MeshBasicMaterial({ color: pal.core });
    this.baseCore = new THREE.Color(pal.core);
    this.coreMesh = new THREE.Mesh(sphereGeo, this.coreMat);
    this.group.add(this.root);
    this.build();
  }

  private blob(x: number, y: number, z: number, sx: number, sy = sx, sz = sx, parent: THREE.Object3D = this.root) {
    const m = new THREE.Mesh(sphereGeo!, this.bodyMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.renderOrder = 2;
    parent.add(m);
    this.body.push(m);
    return m;
  }

  private orbiter(r: number, y: number, size: number, s: number) {
    const m = new THREE.Mesh(sphereGeo!, this.bodyMat);
    m.scale.setScalar(size);
    this.root.add(m);
    this.orbiters.push({ m, r, s, ph: Math.random() * 6.28, y });
  }

  private armGroup(x: number, y: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    this.root.add(g);
    this.arms.push(g);
    return g;
  }

  private build() {
    const k = this.kind;
    if (k === "drop") {
      this.blob(0, 0.5, 0, 0.4, 0.46, 0.4);
      this.blob(0, 0.24, -0.22, 0.2, 0.2, 0.26);
      this.coreMesh.scale.setScalar(0.14);
      this.coreMesh.position.set(0, 0.5, 0.05);
      this.root.add(this.coreMesh);
      this.orbiter(0.5, 0.5, 0.07, 6);
      this.orbiter(0.45, 0.6, 0.06, -5);
    } else if (k === "elemental") {
      this.blob(0, 0.4, 0, 0.5, 0.42, 0.5);
      this.blob(0, 0.8, 0, 0.42, 0.4, 0.42);
      this.blob(0, 1.25, 0, 0.44, 0.5, 0.38);
      this.blob(0, 1.78, 0, 0.26, 0.28, 0.26);
      for (const s of [-1, 1]) {
        const a = this.armGroup(s * 0.5, 1.45, 0);
        this.blob(0, -0.25, 0.05, 0.16, 0.26, 0.16, a);
        this.blob(0, -0.6, 0.12, 0.2, 0.2, 0.2, a);
      }
      this.coreMesh.scale.setScalar(0.17);
      this.coreMesh.position.set(0, 1.25, 0.2);
      this.root.add(this.coreMesh);
      for (let i = 0; i < 4; i++) this.orbiter(0.85, 1.1 + (i % 2) * 0.4, 0.1, 2.2 + i * 0.3);
    } else {
      const bossy = k === "boss";
      this.blob(-0.5, 0.8, 0, 0.55, 0.85, 0.55);
      this.blob(0.5, 0.8, 0, 0.55, 0.85, 0.55);
      this.blob(0, 2, 0, 0.95, 0.95, 0.8);
      this.blob(0, 3.1, 0, 0.42, 0.4, 0.4);
      for (const s of [-1, 1]) {
        const a = this.armGroup(s * 1.15, 2.5, 0);
        this.blob(0, -0.6, 0.05, 0.42, 0.62, 0.42, a);
        this.blob(0, -1.35, 0.25, 0.62, 0.6, 0.62, a);
      }
      this.coreMesh.scale.setScalar(0.3);
      this.coreMesh.position.set(0, 2.05, 0.6);
      this.root.add(this.coreMesh);
      for (let i = 0; i < 5; i++) this.orbiter(1.5, 1.2 + (i % 3) * 0.8, 0.17, 1.5 + i * 0.2);
      if (bossy) {
        const crown = new THREE.MeshStandardMaterial({ color: 0xbdb6ff, emissive: 0x7a5cff, emissiveIntensity: 0.9, roughness: 0.2 });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const c = new THREE.Mesh(coneGeo!, crown);
          c.position.set(Math.cos(a) * 0.38, 3.55, Math.sin(a) * 0.38);
          c.scale.set(0.12, 0.7 + (i % 2) * 0.25, 0.12);
          this.root.add(c);
        }
        this.root.scale.setScalar(this.def.scale);
      }
    }
    // «лёгкая подсветка» воды
    this.group.userData.enemy = this;
  }

  /** Урон: возвращает true, если убит. */
  damage(n: number) {
    this.hp -= n;
    this.flash = 1;
    return this.hp <= 0;
  }

  /** Горизонтальный центр хитбоксов в мировых координатах */
  worldY(localY: number) {
    return this.group.position.y + localY;
  }

  startDying() {
    this.state = "dying";
    this.stateT = 0;
  }

  animate(dt: number) {
    this.t += dt;
    this.stateT += dt;
    const t = this.t;
    const root = this.root;
    const k = this.kind;
    this.flash = Math.max(0, this.flash - dt * 6);

    // цвет вспышки
    this.bodyMat.emissiveIntensity = 0.55 + this.flash * 2.2;
    this.coreMat.color.copy(this.baseCore).lerp(WHITE, this.flash);
    if (this.windup > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 30);
      this.coreMat.color.setRGB(1, 0.35 + pulse * 0.3, 0.1);
    }

    let sx = 1;
    let sy = 1;
    if (this.state === "spawning") {
      const p = Math.min(1, this.stateT / 0.9);
      sy = 0.05 + 0.95 * p;
      sx = 1.3 - 0.3 * p;
      this.bodyMat.opacity = 0.3 + 0.44 * p;
      if (p >= 1) this.state = "alive";
    } else if (this.state === "dying") {
      const p = Math.min(1, this.stateT / 0.35);
      sy = 1 - p * 0.95;
      sx = 1 + p * 0.7;
      this.bodyMat.opacity = 0.74 * (1 - p);
      this.coreMat.color.multiplyScalar(1 - p);
    }

    const bob = k === "drop" ? 0 : Math.sin(t * 2.4) * 0.07;
    if (k === "drop") {
      const sq = Math.sin(t * (this.moving ? 14 : 4));
      root.scale.set(sx * (1 - 0.1 * sq), sy * (1 + 0.14 * sq), sx * (1 - 0.1 * sq));
    } else {
      const base = k === "boss" ? this.def.scale : 1;
      root.scale.set(sx * base, sy * base * (1 + Math.sin(t * 2) * 0.015), sx * base);
    }
    root.position.y = bob + (k === "elemental" ? 0.12 : 0);

    // руки
    const pose = this.armPose;
    this.arms.forEach((a, i) => {
      const dir = i === 0 ? 1 : -1;
      if (k === "elemental") {
        a.rotation.x = -pose * 1.4 + Math.sin(t * 3 + i * 2) * 0.25 * (1 - pose);
        a.rotation.z = dir * (0.2 + Math.sin(t * 2 + i) * 0.1);
      } else {
        const swing = this.moving ? Math.sin(t * 3.2 + i * Math.PI) * 0.45 : Math.sin(t * 1.5 + i) * 0.08;
        a.rotation.x = swing * (1 - pose) - pose * 2.6;
        a.rotation.z = dir * 0.12;
      }
    });

    // орбитальные капли
    for (const o of this.orbiters) {
      const a = o.ph + t * o.s;
      o.m.position.set(Math.cos(a) * o.r, o.y + Math.sin(a * 1.7) * 0.1, Math.sin(a) * o.r);
    }
  }

  dispose() {
    this.bodyMat.dispose();
    this.coreMat.dispose();
  }
}
