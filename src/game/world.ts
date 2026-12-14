import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Colliders } from "./colliders";

/**
 * Локация: макет Вырицкой ГЭС (по файлу gdfgdfg.html из репозитория zedokoff/gidrogame).
 * Геометрия перенесена один-в-один (включая детерминированный генератор случайных чисел),
 * сверху добавлены коллизии, лестницы, окружающие скалы и небо.
 */

let seed = 44;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

type TexKind = "wall" | "brick" | "rock" | "water";

function makeTexture(kind: TexKind): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const size = 512;
  canvas.width = canvas.height = size;
  ctx.fillStyle = "#eee";
  ctx.fillRect(0, 0, size, size);
  if (kind === "brick") {
    for (let r = 0; r < 32; r++) {
      for (let o = -1; o < 16; o++) {
        ctx.fillStyle = "hsl(" + (15 + rnd() * 12) + " 28% " + (58 + rnd() * 22) + "%)";
        ctx.fillRect(o * 32 + (r % 2) * 16, r * 16, 31, 15);
      }
    }
  }
  if (kind === "wall") {
    for (let r = 0; r < 200; r++) {
      ctx.fillStyle = "rgba(40,34,24,.08)";
      ctx.fillRect(rnd() * 512, rnd() * 512, rnd() * 7, rnd() * 160);
    }
  }
  for (let r = 4; r <= 512; r *= 2) {
    const c = document.createElement("canvas");
    c.width = c.height = r;
    const cx = c.getContext("2d")!;
    const img = cx.createImageData(r, r);
    for (let l = 0; l < img.data.length; l += 4) {
      const h = rnd() * 255;
      img.data.set([h, h, h, 255], l);
    }
    cx.putImageData(img, 0, 0);
    ctx.globalAlpha = kind === "water" ? 0.33 : kind === "brick" ? 0.085 : 0.16;
    ctx.drawImage(c, 0, 0, size, size);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 1;
  return tex;
}

export interface World {
  colliders: Colliders;
  /** точки появления элементалей */
  spawnPoints: { x: number; z: number }[];
  update(time: number): void;
}

export function buildWorld(scene: THREE.Scene): World {
  const group = new THREE.Group();
  scene.add(group);
  const colliders = new Colliders();

  let pending: THREE.BufferGeometry[] = [];

  const wallTex = makeTexture("wall");
  const brickTex = makeTexture("brick");
  const rockTex = makeTexture("rock");
  const waterTex = makeTexture("water");

  function applyTexture(tex: THREE.Texture) {
    const mesh = group.children[group.children.length - 1] as THREE.Mesh;
    const m = mesh.material as THREE.MeshStandardMaterial;
    m.map = tex;
    m.bumpScale = 0.075;
    m.color.setScalar(tex === brickTex ? 1.38 : 1.75);
  }

  function flush(name: string) {
    const mesh = new THREE.Mesh(
      mergeGeometries(pending)!,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: true })
    );
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    pending = [];
  }

  function addPart(
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: number,
    rotX = 0
  ) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute("uv");
    g.scale(sx, sy, sz);
    g.rotateX(rotX);
    g.translate(x, y, z);
    const uv: number[] = [];
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(nor.getX(i));
      const ay = Math.abs(nor.getY(i));
      const az = Math.abs(nor.getZ(i));
      uv.push(
        (ax > az ? pos.getZ(i) : pos.getX(i)) / 5,
        (ay > Math.max(ax, az) ? (ax > az ? pos.getX(i) : pos.getZ(i)) : pos.getY(i)) / 5
      );
    }
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    const col: number[] = [];
    const c = new THREE.Color(color);
    for (let i = 0; i < pos.count; i++) col.push(c.r, c.g, c.b);
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    pending.push(g);
  }

  const box = (...a: [number, number, number, number, number, number, number, number?]) =>
    addPart(new THREE.BoxGeometry(), ...a);
  const rock = (...a: [number, number, number, number, number, number, number, number?]) =>
    addPart(new THREE.IcosahedronGeometry(1, 0), ...a);

  const C_BASE = 9670274;
  const C_DARK = 4276033;
  const C_LIGHT = 13025198;
  const C_WINDOW = 2373705;
  const C_VOID = 1516331;

  // ───────── Здание ГЭС ─────────
  box(-5, 3.35, 2, 14, 2.7, 10, C_BASE);
  box(-5, 1, 1, 14, 2, 8, C_VOID);
  for (const [x, w] of [
    [-9.75, 4.5],
    [-4, 0.55],
    [0.75, 2.5],
  ])
    box(x, 1, 6, w, 2, 2, 6910316);
  for (const x of [-7.55, -4.25, -3.75, -0.45]) box(x, 1, 7.1, 0.12, 2, 0.19, C_DARK);
  box(-4, 2.08, 7.12, 7.35, 0.17, 0.22, C_DARK);
  for (let i = 0; i < 8; i++) box(-5, 2.25 + i * 0.32, 7.01, 14, 0.019, 0.02, 6842726);
  box(-5, 4.7, 2, 14.24, 0.19, 10.22, C_LIGHT);
  flush("Основание");
  applyTexture(wallTex);

  box(-5, 6.83, 2, 14, 4.1, 10, 13877945);
  flush("Кирпич");
  applyTexture(brickTex);

  function windowBay(x0: number, z0: number, flip = false) {
    const n = (s: number, y: number, o: number, a: number, c: number, color: number) => {
      if (flip) box(x0 + c, y, z0 + s, 0.05, a, o, color);
      else box(x0 + s, y, z0 + c, o, a, 0.05, color);
    };
    n(0, 6.35, 1.94, 3.12, 0.04, C_LIGHT);
    n(0, 6.34, 1.74, 2.94, 0.08, C_WINDOW);
    for (let s = -4; s <= 4; s++) n(s * 0.205, 6.34, 0.036, 2.95, 0.13, 7963784);
    for (let s = 0; s <= 5; s++) n(0, 4.91 + s * 0.57, 1.75, 0.046, 0.15, C_DARK);
    n(0, 7.98, 2.16, 0.19, 0.09, C_LIGHT);
  }
  for (const x of [-9.3, -5, -0.7]) windowBay(x, 7);
  windowBay(2, 2, true);
  box(-5, 8.94, 2, 14.5, 0.24, 10.44, C_DARK);
  box(-5, 9.08, 2, 14.24, 0.12, 10.24, C_BASE);
  for (const x of [-12, 2]) box(x, 9.24, 2, 0.23, 0.49, 10.42, C_LIGHT);
  for (let i = 0; i < 18; i++) box(-11.8 + 0.8 * i, 9.16, 2, 0.035, 0.037, 10, 7630436);
  flush("Здание");
  applyTexture(wallTex);

  // ───────── Мост / водосброс ─────────
  box(5.5, 6.64, -5.5, 7, 1.24, 5, C_BASE);
  box(0, 7.32, -5.5, 38, 0.22, 5, 12627345);
  box(9.48, 2, -1, 1, 4, 14, C_BASE);
  box(5.5, 2, -5.5, 7, 4, 5, C_VOID);

  function railing(a: number, b: number, z: number, color: number) {
    for (let s = a; s <= b; s += 1.5) box(s, 8.02, z, 0.09, 1.23, 0.1, color);
    for (const y of [7.6, 7.93, 8.26, 8.61]) box((a + b) / 2, y, z, b - a, y > 8.2 ? 0.13 : 0.056, 0.105, color);
  }
  railing(2, 17, -3, C_DARK);
  railing(-18, 18, -8, 7622201);
  for (let i = 0; i < 12; i++) box(2.2 + i * 0.59, 5, -3.03, 0.09, 2, 0.25, C_DARK);
  flush("Мост");
  applyTexture(wallTex);

  // ───────── Козловой кран ─────────
  box(-2, 7.15, -9.6, 17, 0.55, 3.2, C_BASE);
  railing(-10.5, 6.5, -11.15, 8674625);
  for (const z of [-8.4, -10]) {
    for (const x of [-7, -3.6, -0.2, 3.2]) {
      box(x, 9.78, z, 0.41, 4.8, 0.42, 14920248);
      box(x, 11.98, z, 0.59, 0.65, 0.6, C_LIGHT);
      box(x, 12.42, -9.2, 0.22, 0.21, 2.4, C_DARK);
    }
    box(-1.9, 12.21, z, 10.95, 0.36, 0.4, C_LIGHT);
    box(-1.9, 11.85, z, 10.65, 0.29, 0.26, 13407796);
    for (const x of [-5.3, -1.9, 1.5]) {
      box(x, 9.4, z, 0.15, 4, 0.15, C_WINDOW);
      box(x, 10.5, z, 0.9, 0.57, 0.65, 2512516);
      box(x, 7.82, -10.51, 0.79, 0.78, 0.62, 12286273);
    }
  }
  for (let i = 3.8; i < 6.6; i += 0.64) box(i, 8.3, -9.4, 0.11, 1.8, 0.12, 2123097);
  box(5.1, 9.2, -9.4, 3.1, 0.17, 0.26, 2123097);
  flush("Рамы");
  applyTexture(wallTex);

  // ───────── Опоры ─────────
  for (const [x, w] of [
    [-15, 8],
    [14, 10],
  ])
    box(x, 3.45, -5.5, w, 7.64, 5, 7894114);
  box(-5, 3.45, -5.5, 14, 7.6, 5, C_BASE);
  flush("Опоры");
  applyTexture(wallTex);

  // ───────── Лестницы (добавлены для игры) ─────────
  function stairs(xMin: number, xMax: number, zBegin: number, zEnd: number, depth: number, n: number, y0: number, y1: number) {
    for (let k = 1; k <= n; k++) {
      const top = y0 + ((y1 - y0) * k) / n;
      const zs = zBegin - (k - 1) * depth;
      const bottom = y0 - 0.1;
      box((xMin + xMax) / 2, (top + bottom) / 2, (zs + zEnd) / 2, xMax - xMin, top - bottom, zs - zEnd, C_LIGHT);
      colliders.add(xMin, xMax, bottom, top, zEnd, zs);
    }
  }
  for (const [a, b] of [
    [-18.8, -17.3],
    [17.3, 18.8],
  ]) {
    stairs(a, b, 9.8, 6, 0.4, 9, 0, 3.4);
    stairs(a, b, 2.8, -3, 0.5, 10, 3.4, 7.4);
  }
  // лестница на крышу здания: с моста вдоль стены
  for (let k = 1; k <= 4; k++) {
    const top = 7.43 + 0.425 * k;
    const xmax = -8 - (k - 1) * 0.95;
    box((-11.9 + xmax) / 2, (top + 7.4) / 2, -3.75, xmax + 11.9, top - 7.4, 1.5, C_LIGHT);
    colliders.add(-11.9, xmax, 7.4, top, -4.5, -3);
  }
  flush("Лестницы");
  applyTexture(wallTex);

  // ───────── Дно и чаши воды ─────────
  box(0, -1.1, 0, 38, 1.4, 32, 3623760);
  box(0, -0.24, 6.5, 38, 0.48, 19, 2180694);
  box(0, 3, -12, 38, 5.9, 8, 2705750);
  flush("Вода");
  group.children[group.children.length - 1].userData.landscape = true;

  const waterPlanes: { g: THREE.PlaneGeometry; tex: THREE.Texture; speed: number }[] = [];
  function waterPlane(
    name: string,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ru: number,
    rv: number,
    speed: number,
    color: number
  ) {
    const g = new THREE.PlaneGeometry(w, h, Math.ceil(w * 3), Math.ceil(h * 6));
    const tex = waterTex.clone();
    tex.repeat.set(ru, rv);
    const m = new THREE.MeshStandardMaterial({
      color,
      map: tex,
      bumpMap: tex,
      bumpScale: 0.21,
      roughness: 0.34,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
    waterPlanes.push({ g, tex, speed });
  }
  waterPlane("Течение", 38, 19, 0, 0.053, 6.5, -Math.PI / 2, 1.8, 4.7, 0.22, 6863828);
  waterPlane("Водохранилище", 38, 8, 0, 6, -12, -Math.PI / 2, 1.6, 2, 0.045, 6463421);
  waterPlane("Поток", 6.98, 5.55, 5.5, 2.1, -1.23, -0.68, 6, 0.47, 0.54, 12840703);

  // ───────── Брызги (инстансы) ─────────
  type Splash = [number, number, number, number, boolean];
  const splashes: Splash[] = [];
  for (let i = 0; i < 680; i++) {
    const t = rnd();
    const e = i < 420;
    const x = 2.15 + rnd() * 6.65;
    const n = e ? 1.5 + rnd() * 3 : 1.5 + rnd() * 4;
    const s = e ? 0.4 + rnd() * 0.38 : 1.6 + rnd() * 2;
    splashes.push([x, t, n, s, e]);
  }
  const foam = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 14811135 }),
    splashes.length
  );
  foam.frustumCulled = false;
  scene.add(foam);
  const dummy = new THREE.Object3D();

  // решётки затворов и пена у водосброса
  for (let i = 0; i < 70; i++) {
    const t = 2.05 + i * 0.099;
    box(t, 2, -1.68, 0.107, 5.3, 0.15 + rnd() * 0.13, [8833233, 14152431, 6466234, 11919843][i % 4], -0.68);
  }
  for (let i = 0; i < 340; i++) {
    rock(2 + rnd() * 7, rnd() * 0.14, 0.47 + rnd() ** 3 * 2, 0.08 + rnd() * 0.32, 0.08 + rnd() * 0.21, 0.48, 13955052);
  }
  flush("Пена");

  // ───────── Берега и деревья ─────────
  const trunks: { x: number; z: number; top: number }[] = [];
  for (const [bx, bw] of [
    [-15.5, 7],
    [14.5, 9],
  ]) {
    box(bx, 1.52, 1.5, bw, 3.05, 9, 7694675);
    box(bx, 3.22, 1.5, bw, 0.36, 9, 7504962);
    for (let e = 0; e < 170; e++) {
      const n = bx + (rnd() - 0.5) * (bw - 1);
      const s = rnd() * 9 - 2.7;
      const r = Math.max(0, 3.5 - s * 0.64);
      rock(n, 3.34 + r * 0.45, s, 1, 0.32 + r * 0.55, 1, [7505473, 8492103, 6584638][e % 3]);
      const o = 0.27 + rnd() * 0.72;
      rock(n, rnd() * 2.9, 5.95, o, o, o, 7827549);
      rock(n, rnd() * 0.34, 6 + rnd() * 2.3, o, o, o, e % 2 ? C_BASE : 5988944);
    }
    for (let e = 0; e < 5; e++) {
      const n = bx + (rnd() - 0.5) * (bw - 2);
      const s = 1 + rnd() * 4;
      const r = 2 + rnd() * 4;
      // ствол начинается от земли (в оригинале «висел» на 0.6 выше)
      box(n, 3.4 + (r + 0.6) / 2, s, 0.24, r + 0.6, 0.24, 5588023);
      trunks.push({ x: n, z: s, top: 4 + r });
      for (let o = 0; o < 9; o++) {
        rock(n + rnd() * 2 - 1, 4 + r + rnd() * 2, s + rnd() * 2 - 1, 1.25, 1.65, 1.2, [3760962, 5403966, 6916935][o % 3]);
      }
    }
  }
  flush("Берега");
  group.children[group.children.length - 1].userData.landscape = true;
  applyTexture(rockTex);

  // ───────── Окружение: скальное ущелье, лес, небо ─────────
  box(33, 5, 0, 28, 16, 90, 5855577);
  box(-33, 5, 0, 28, 16, 90, 5855577);
  box(0, 4.8, 31, 90, 15.6, 30, 5592405);
  box(0, 4.8, -33, 90, 15.6, 34, 5592405);
  let sd = 7;
  const r2 = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  // валуны на склонах
  for (let i = 0; i < 160; i++) {
    const side = i % 4;
    const a = (r2() - 0.5) * 36;
    const y = r2() * 11;
    const s = 0.9 + r2() * 2.4;
    const gray = [0x6f7a66, 0x7d8470, 0x5c6857, 0x8a8f80][i % 4];
    if (side === 0) rock(19 + r2() * 0.6, y, a * 0.85, s, s * 0.8, s, gray);
    else if (side === 1) rock(-19 - r2() * 0.6, y, a * 0.85, s, s * 0.8, s, gray);
    else if (side === 2) rock(a * 1.0, y, 16.3 + r2() * 0.6, s, s * 0.8, s, gray);
    else rock(a * 1.0, Math.max(7, y), -16.3 - r2() * 0.6, s, s * 0.8, s, gray);
  }
  flush("Скалы");
  applyTexture(rockTex);

  // сосны на вершинах (инстансы)
  const pineGeo = new THREE.ConeGeometry(1, 3.2, 7);
  pineGeo.translate(0, 1.6, 0);
  const pines = new THREE.InstancedMesh(
    pineGeo,
    new THREE.MeshStandardMaterial({ color: 0x2f5a3a, roughness: 0.9, flatShading: true }),
    320
  );
  for (let i = 0; i < 320; i++) {
    const side = i % 4;
    const u = (r2() - 0.5) * 80;
    const d = 20 + r2() * 28;
    const sc = 1.1 + r2() * 1.6;
    let px = 0;
    let pz = 0;
    if (side === 0) {
      px = d;
      pz = u;
    } else if (side === 1) {
      px = -d;
      pz = u;
    } else if (side === 2) {
      px = u;
      pz = 18 + (d - 20) * 0.9;
    } else {
      px = u;
      pz = -18 - (d - 20) * 0.9;
    }
    dummy.position.set(px, 13 + r2() * 0.6, pz);
    dummy.scale.set(sc, sc * (1 + r2() * 0.8), sc);
    dummy.rotation.set(0, r2() * 6, 0);
    dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix);
    pines.setColorAt(i, new THREE.Color().setHSL(0.36 + r2() * 0.05, 0.35, 0.2 + r2() * 0.1));
  }
  scene.add(pines);

  // небо
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(250, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {},
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: [
        "varying vec3 vP;",
        "void main(){",
        "  float h = clamp(normalize(vP).y, 0., 1.);",
        "  vec3 c = mix(vec3(.894,.929,.937), vec3(.36,.62,.86), pow(h,.55));",
        "  gl_FragColor = vec4(c,1.);",
        "  #include <colorspace_fragment>",
        "}",
      ].join("\n"),
    })
  );
  sky.renderOrder = -1;
  scene.add(sky);

  // ───────── Освещение ─────────
  const sun = new THREE.DirectionalLight(16773078, 2.2);
  sun.position.set(17, 29, 19);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 90 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.026;
  scene.add(sun, new THREE.HemisphereLight(15135999, 14602685, 1.8));

  // ───────── Коллизии ─────────
  colliders.add(-19, 19, -3, -0.4, -16, 16); // основание
  colliders.add(-19, 19, -3, 0, -3, 16); // русло
  colliders.add(-19, -12, -3, 3.4, -3, 6); // левый берег
  colliders.add(10, 19, -3, 3.4, -3, 6); // правый берег
  colliders.add(-19, 19, -3, 7.43, -8, -3); // мост + опоры
  colliders.add(-19, 19, -3, 5.95, -16, -8); // водохранилище
  colliders.add(-12, 2, -3, 9.14, -3, 7); // здание ГЭС
  colliders.add(2, 9, -3, 6.02, -3, 0.5); // водосброс
  colliders.add(9, 10, -3, 4, -8, 6); // стенка водосброса
  colliders.add(-19, 19, 7.4, 9.1, -8.12, -7.88); // перила севера
  colliders.add(2, 17, 7.4, 9.1, -3.12, -2.88); // перила юга
  // скалы вокруг
  colliders.add(19, 60, -3, 40, -40, 40);
  colliders.add(-60, -19, -3, 40, -40, 40);
  colliders.add(-60, 60, -3, 40, 16, 40);
  colliders.add(-60, 60, -3, 40, -40, -16);
  // стволы деревьев (кроме лестниц)
  for (const t of trunks) {
    if (Math.abs(Math.abs(t.x) - 18) < 1.3) continue;
    colliders.add(t.x - 0.14, t.x + 0.14, 3.3, t.top, t.z - 0.14, t.z + 0.14);
  }

  const spawnPoints: { x: number; z: number }[] = [];
  for (let i = 0; i < 12; i++) spawnPoints.push({ x: -16 + i * 2.9, z: 14.6 - (i % 3) * 1.2 });
  for (let i = 0; i < 4; i++) spawnPoints.push({ x: 3.5 + i * 1.5, z: 1.8 });
  for (let i = 0; i < 4; i++) spawnPoints.push({ x: -17 + (i % 2) * 33, z: 9 + i * 1.3 });

  const update = (time: number) => {
    for (const { g, tex, speed } of waterPlanes) {
      tex.offset.y = time * speed;
      const p = g.attributes.position;
      for (let o = 0; o < p.count; o++) {
        const a = p.getX(o);
        const c = p.getY(o);
        const l = c + time * speed * 6;
        p.setZ(
          o,
          speed > 0.4
            ? 0.055 * Math.sin(a * 11 + Math.sin(l * 3)) + 0.11 * Math.cos(10.6 * a) + 0.03 * Math.sin(13 * l + a)
            : 0.022 * Math.sin(6 * l + Math.sin(a * 1.52 + time)) +
                0.014 * Math.sin(11 * l + a * 2.7 + time) +
                0.012 * Math.cos(a * 3 - c * 2 + time)
        );
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
    }
    splashes.forEach(([x, ph, n, s, e], i) => {
      const a = (ph + time / s) % 1;
      const c = Math.sin(Math.PI * a) ** 0.5;
      dummy.position.set(
        x + Math.sin(ph * 80) * a * 0.65,
        e ? 0.12 + n * s * a * (1 - a) : 0.104 + 0.025 * Math.cos(8 * a + ph),
        0.65 + (e ? a * s * n : a * n * 1.7)
      );
      dummy.scale.set(e ? 0.074 : 0.23, e ? 0.095 : 0.026, e ? 0.074 : 0.17).multiplyScalar(c);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      foam.setMatrixAt(i, dummy.matrix);
    });
    foam.instanceMatrix.needsUpdate = true;
  };

  return { colliders, spawnPoints, update };
}
