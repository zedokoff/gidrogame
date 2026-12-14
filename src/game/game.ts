// @ts-nocheck
import * as THREE from 'three';
import { Nav, PathAgent, NAV_CLASSES } from './nav';
import { MOD, resetMods } from './shared';
import { Memes } from './memes';

/* ───────────────────────── Утилиты и константы ───────────────────────── */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const rand = (a, b) => a + Math.random() * (b - a);

// высоты уровней
const FLOOR = -0.3;   // дно реки (мелководье)
const BANK = 3.4;     // берега / террасы
const BRIDGE = 7.43;  // мост по гребню плотины
const ROOF = 9.14;    // крыша здания ГЭС
const LAKE = 5.95;    // дно водохранилища (мелководье)
// границы арены
const MAPX = 72, MAPZN = -62, MAPZP = 62;
// игрок
const PLAYER_R = 0.35, PLAYER_H = 1.8, EYE = 1.65, STEP = 0.55, GRAVITY = 24;
const SHOCK_CD = 9, SHOCK_R = 12;
const BEST_KEY = 'gidroshtorm-best-v2';

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = cx - ox, ly = cy - oy, lz = cz - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > r * r) return -1;
  const thc = Math.sqrt(r * r - d2);
  let t = tca - thc;
  if (t < 0) t = tca + thc;
  return t;
}

let seed = 44;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* ───────────────────────── Процедурные текстуры ───────────────────────── */
function makeTexture(kind) {
  // Спокойная текстура без пиксельного шума: только крупные и средние «пятна»,
  // поэтому на расстоянии и при движении она не рябит.
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const size = 512;
  canvas.width = canvas.height = size;
  ctx.fillStyle = '#d9d9d9';
  ctx.fillRect(0, 0, size, size);
  if (kind === 'brick') {
    ctx.fillStyle = '#b9b9b9'; ctx.fillRect(0, 0, size, size); // раствор — мягкий, не контрастный
    for (let r = 0; r < 32; r++) for (let o = -1; o < 16; o++) {
      ctx.fillStyle = 'hsl(' + (15 + rnd() * 12) + ' 26% ' + (60 + rnd() * 16) + '%)';
      ctx.fillRect(o * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14);
    }
  }
  if (kind === 'wall') {
    for (let r = 0; r < 60; r++) { ctx.fillStyle = 'rgba(40,34,24,.035)'; ctx.fillRect(rnd() * 512, rnd() * 512, 4 + rnd() * 10, 40 + rnd() * 120); }
  }
  // слои шума: от крупного к мелкому, мелочь (> 64 px) намеренно отсутствует
  const layers = kind === 'water' ? [[4, 0.34], [8, 0.26], [16, 0.16]] : kind === 'brick' ? [[4, 0.07], [8, 0.07], [16, 0.06], [32, 0.04]] : [[4, 0.22], [8, 0.2], [16, 0.15], [32, 0.1], [64, 0.05]];
  for (const [r, a] of layers) {
    const c = document.createElement('canvas'); c.width = c.height = r;
    const cx = c.getContext('2d');
    const img = cx.createImageData(r, r);
    for (let l = 0; l < img.data.length; l += 4) { const h = 70 + rnd() * 120; img.data[l] = img.data[l + 1] = img.data[l + 2] = h; img.data[l + 3] = 255; }
    cx.putImageData(img, 0, 0);
    ctx.globalAlpha = a; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, 0, 0, size, size);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  return tex;
}

/* ───────────────────────── Коллизии (оси-выровненные коробки) ───────────────────────── */
class Colliders {
  constructor() { this.boxes = []; }
  add(x0, x1, y0, y1, z0, z1) { this.boxes.push({ x0, x1, y0, y1, z0, z1 }); }

  /** Самая высокая поверхность под ногами, не выше maxY. */
  groundAt(x, z, maxY, pad = 0.15) {
    let g = FLOOR;
    for (const b of this.boxes) {
      if (b.y1 > g && b.y1 <= maxY && x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) g = b.y1;
    }
    return g;
  }
  /** Нижняя грань препятствия над головой. */
  ceilAt(x, z, fromY, pad = 0.15) {
    let c = Infinity;
    for (const b of this.boxes) {
      if (b.y0 >= fromY - 0.02 && b.y0 < c && x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) c = b.y0;
    }
    return c;
  }
  /** Выталкивание круга из коробок (по горизонтали). */
  pushOut(p, r, h, limitY) {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const b of this.boxes) {
        if (b.y1 <= limitY || b.y0 >= p.y + h) continue;
        const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
        const ddx = p.x - cx, ddz = p.z - cz;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 >= r * r) continue;
        moved = true;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2), push = r - d;
          p.x += (ddx / d) * push; p.z += (ddz / d) * push;
        } else {
          const pxn = p.x - b.x0 + r, pxp = b.x1 - p.x + r, pzn = p.z - b.z0 + r, pzp = b.z1 - p.z + r;
          const m = Math.min(pxn, pxp, pzn, pzp);
          if (m === pxn) p.x -= pxn; else if (m === pxp) p.x += pxp; else if (m === pzn) p.z -= pzn; else p.z += pzp;
        }
      }
      if (!moved) break;
    }
  }
  moveCircle(p, dx, dz, r, h, limitY) { p.x += dx; p.z += dz; this.pushOut(p, r, h, limitY); }
  /** Аварийно: если центр тела оказался внутри коробки — поднять на её верх. */
  unstick(p) {
    for (const b of this.boxes) {
      if (p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && p.y + 0.4 > b.y0 && p.y + 0.4 < b.y1) { p.y = b.y1; return true; }
    }
    return false;
  }
  climbTarget(p, r, limitY, maxTop) {
    let t = -Infinity;
    for (const b of this.boxes) {
      if (b.y1 <= limitY || b.y1 > maxTop) continue;
      const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
      const d2 = (p.x - cx) ** 2 + (p.z - cz) ** 2;
      if (d2 < (r + 0.25) ** 2 && b.y0 < p.y + 1) t = Math.max(t, b.y1);
    }
    return t;
  }
  inside(x, y, z) {
    for (const b of this.boxes) if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && z > b.z0 && z < b.z1) return true;
    return false;
  }
  rayHit(ox, oy, oz, dx, dy, dz, maxT) {
    let best = Infinity;
    for (const b of this.boxes) {
      let t0 = 0, t1 = maxT;
      if (Math.abs(dx) < 1e-9) { if (ox < b.x0 || ox > b.x1) continue; }
      else { let ta = (b.x0 - ox) / dx, tb = (b.x1 - ox) / dx; if (ta > tb) { const s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) continue; }
      if (Math.abs(dy) < 1e-9) { if (oy < b.y0 || oy > b.y1) continue; }
      else { let ta = (b.y0 - oy) / dy, tb = (b.y1 - oy) / dy; if (ta > tb) { const s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) continue; }
      if (Math.abs(dz) < 1e-9) { if (oz < b.z0 || oz > b.z1) continue; }
      else { let ta = (b.z0 - oz) / dz, tb = (b.z1 - oz) / dz; if (ta > tb) { const s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) continue; }
      if (t0 < best) best = t0;
    }
    return best;
  }
}

/* ───────────────────────── Частицы ───────────────────────── */
class Particles {
  constructor(scene, capacity, additive) {
    const n = (this.n = capacity);
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1); this.grav = new Float32Array(n); this.baseSize = new Float32Array(n);
    this.cursor = 0; this.tmp = new THREE.Color();
    this.geo = new THREE.BufferGeometry();
    const dyn = (a, k) => new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', dyn(this.pos, 3));
    this.geo.setAttribute('color', dyn(this.col, 3));
    this.geo.setAttribute('aSize', dyn(this.size, 1));
    this.geo.setAttribute('aAlpha', dyn(this.alpha, 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexColors: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 600 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; varying float vA; varying vec3 vC; uniform float uScale;
        void main(){ vC = color; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = aSize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC;
        void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .12, d) * vA; if (a < .01) discard; gl_FragColor = vec4(vC, a);
        #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false; this.points.renderOrder = 10;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, size, color, gravity = 0) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.grav[i] = gravity; this.baseSize[i] = size;
    this.tmp.set(color);
    this.col[i * 3] = this.tmp.r; this.col[i * 3 + 1] = this.tmp.g; this.col[i * 3 + 2] = this.tmp.b;
  }
  burst(x, y, z, count, speed, life, size, color, gravity = 0, up = 0) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), s = speed * (0.3 + Math.random() * 0.7);
      this.emit(x, y, z, Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s + up, Math.sin(b) * Math.sin(a) * s,
        life * (0.6 + Math.random() * 0.4), size * (0.6 + Math.random() * 0.8), color, gravity);
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = Math.min(1, k * 1.6);
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * k);
    }
    const a = this.geo.attributes;
    a.position.needsUpdate = a.color.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = true;
  }
}

/* ───────────────────────── Звук (синтез WebAudio) ───────────────────────── */
class Sfx {
  constructor() { this.ctx = null; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
    } catch (e) { this.ctx = null; }
  }
  tone(f0, f1, dur, type = 'sine', vol = 0.25, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.03);
  }
  noise(dur, vol = 0.25, f0 = 2000, f1 = 500, type = 'lowpass', delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
  }
  shot(id) {
    switch (id) {
      case 'arc': this.tone(950, 220, 0.1, 'sawtooth', 0.11); this.noise(0.06, 0.1, 6000, 1500, 'highpass'); break;
      case 'shotgun': this.noise(0.3, 0.55, 2600, 180, 'lowpass'); this.tone(150, 40, 0.25, 'square', 0.3); this.tone(520, 120, 0.12, 'sawtooth', 0.1, 0.03); this.tone(300, 150, 0.08, 'square', 0.12, 0.42); break;
      case 'rail': this.tone(2600, 90, 0.55, 'sawtooth', 0.18); this.tone(110, 35, 0.45, 'square', 0.38); this.noise(0.45, 0.3, 7000, 300, 'bandpass'); break;
      case 'rocket': this.noise(0.55, 0.4, 1600, 140, 'lowpass'); this.tone(220, 60, 0.45, 'sawtooth', 0.22); break;
      case 'mini': this.noise(0.05, 0.26, 3500, 900, 'bandpass'); this.tone(190, 90, 0.05, 'square', 0.12); break;
      case 'tesla': this.noise(0.28, 0.22, 8000, 700, 'bandpass'); this.tone(1700, 180, 0.28, 'sawtooth', 0.13); this.tone(70, 50, 0.22, 'square', 0.12); break;
      case 'plasma': this.tone(1300, 280, 0.15, 'sine', 0.2); this.tone(520, 1500, 0.09, 'triangle', 0.1); break;
    }
  }
  explode() { this.noise(0.8, 0.6, 1100, 70, 'lowpass'); this.tone(95, 28, 0.6, 'sine', 0.5); }
  hit(crit) { this.tone(crit ? 1800 : 1100, crit ? 900 : 600, 0.06, 'square', 0.06); }
  kill() { this.tone(500, 150, 0.2, 'triangle', 0.18); this.noise(0.22, 0.2, 2500, 400, 'lowpass'); }
  hurt() { this.tone(140, 60, 0.28, 'sawtooth', 0.3); this.noise(0.18, 0.25, 900, 200, 'lowpass'); }
  jump() { this.tone(260, 520, 0.1, 'sine', 0.07); }
  step() { this.noise(0.09, 0.07, 1400, 400, 'bandpass'); }
  reload() { this.tone(300, 200, 0.06, 'square', 0.08); this.tone(450, 300, 0.05, 'square', 0.08, 0.18); }
  reloadDone() { this.tone(260, 520, 0.07, 'square', 0.1); this.tone(520, 700, 0.06, 'square', 0.1, 0.07); }
  empty() { this.tone(200, 160, 0.05, 'square', 0.08); }
  swap() { this.tone(400, 700, 0.07, 'triangle', 0.08); }
  pickup() { this.tone(660, 1320, 0.12, 'sine', 0.18); this.tone(990, 1760, 0.1, 'sine', 0.12, 0.08); }
  spawn() { this.noise(0.3, 0.1, 600, 200, 'lowpass'); }
  enemyShot() { this.tone(700, 260, 0.14, 'sine', 0.1); }
  slam() { this.tone(80, 28, 0.45, 'sine', 0.55); this.noise(0.4, 0.3, 700, 100, 'lowpass'); }
  shock() { this.tone(160, 600, 0.35, 'sawtooth', 0.2); this.noise(0.5, 0.3, 4000, 200, 'bandpass'); }
  wave() { this.tone(220, 330, 0.25, 'triangle', 0.2); this.tone(330, 440, 0.3, 'triangle', 0.2, 0.2); this.tone(440, 660, 0.4, 'triangle', 0.2, 0.42); }
  boss() { this.tone(70, 40, 1.2, 'sawtooth', 0.35); this.tone(75, 45, 1.2, 'square', 0.2, 0.1); }
  over() { this.tone(300, 60, 1.2, 'sawtooth', 0.3); }
  ring() { for (let i = 0; i < 6; i++) { this.tone(1100, 1000, 0.07, 'square', 0.1, i * 0.17 + (i % 2) * 0.02); this.tone(1400, 1300, 0.07, 'square', 0.08, i * 0.17 + 0.07); } }
  kick() { this.tone(150, 38, 0.22, 'sine', 0.55); this.noise(0.05, 0.12, 3000, 800, 'highpass'); }
  bonk() { this.tone(420, 90, 0.18, 'square', 0.3); this.tone(2200, 700, 0.08, 'triangle', 0.15); this.noise(0.12, 0.25, 2500, 300, 'bandpass'); }
  horn() { this.tone(330, 330, 0.35, 'sawtooth', 0.16); this.tone(415, 415, 0.35, 'sawtooth', 0.14); this.tone(495, 495, 0.35, 'sawtooth', 0.12); }
  plane() { this.tone(90, 130, 1.8, 'sawtooth', 0.12); this.tone(95, 140, 1.8, 'square', 0.06, 0.1); }
  meme() { this.tone(523, 784, 0.1, 'square', 0.12); this.tone(659, 988, 0.1, 'square', 0.12, 0.09); this.tone(784, 1318, 0.18, 'square', 0.12, 0.18); }
}

/* ───────────────────────── Небо ───────────────────────── */
function makeSky(radius) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: [
        'varying vec3 vP;',
        'void main(){',
        ' vec3 d = normalize(vP); float h = clamp(d.y,0.,1.);',
        ' vec3 c = mix(vec3(.745,.815,.83), vec3(.1,.34,.72), pow(h,.55));',
        ' vec3 sd = normalize(vec3(17.,29.,19.)); float s = max(dot(d,sd),0.);',
        ' c += vec3(1.,.85,.6)*(pow(s,700.)*4. + pow(s,18.)*.28);',
        ' if(d.y<0.) c = mix(c, vec3(.2,.26,.24), clamp(-d.y*3.,0.,1.));',
        ' gl_FragColor = vec4(c,1.);',
        ' #include <tonemapping_fragment>',
        ' #include <colorspace_fragment>',
        '}',
      ].join('\n'),
    })
  );
}

/* ───────────────────────── Мир: большая локация «Вырицкая ГЭС» ───────────────────────── */
function buildWorld(scene, envMap) {
  const group = new THREE.Group(); scene.add(group);
  const col = new Colliders();
  let s2 = 11; const r2 = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647;

  const wallTex = makeTexture('wall'), brickTex = makeTexture('brick'), rockTex = makeTexture('rock'), waterTex = makeTexture('water');

  // накопители геометрии по типам материала
  const acc = {};
  for (const k of ['wall', 'brick', 'rock', 'metal', 'glass']) acc[k] = { p: [], n: [], u: [], c: [] };
  const rgbCache = new Map();
  const rgb = (hex) => { let v = rgbCache.get(hex); if (!v) { const c = new THREE.Color(hex); v = [c.r, c.g, c.b]; rgbCache.set(hex, v); } return v; };

  // шаблон куба (36 вершин, 12 треугольников)
  const TPL = [];
  for (let ax = 0; ax < 3; ax++) for (const sg of [1, -1]) {
    const n = [0, 0, 0]; n[ax] = sg;
    const u = [0, 0, 0]; u[(ax + 1) % 3] = 1;
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const P = (a, b) => [n[0] + a * u[0] + b * v[0], n[1] + a * u[1] + b * v[1], n[2] + a * u[2] + b * v[2]];
    const p0 = P(-1, -1), p1 = P(1, -1), p2 = P(1, 1), p3 = P(-1, 1);
    TPL.push({ n, v: [p0, p1, p2, p0, p2, p3] });
  }
  // Все коробки сначала копятся в списке, потом из них выкидываются скрытые и «совпадающие»
  // грани (именно они давали z-fighting — мерцание текстур на уровнях).
  const boxList = [];
  function vbox(kind, x0, x1, y0, y1, z0, z1, color) {
    boxList.push({ kind, b: [Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1), Math.min(z0, z1), Math.max(z0, z1)], c: rgb(color), i: boxList.length });
  }
  function emitBoxes() {
    const EPS = 1e-4, CELLG = 8, gmap = new Map();
    const gk = (i, j) => i * 4096 + j;
    for (const A of boxList) {
      const i0 = Math.floor((A.b[0] - EPS) / CELLG), i1 = Math.floor((A.b[1] + EPS) / CELLG), j0 = Math.floor((A.b[4] - EPS) / CELLG), j1 = Math.floor((A.b[5] + EPS) / CELLG);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = gk(i + 64, j + 64); let l = gmap.get(k); if (!l) gmap.set(k, (l = [])); l.push(A); }
    }
    // вычитание прямоугольника из набора прямоугольников [a0,a1,b0,b1]
    const subtract = (list, c0, c1, d0, d1) => {
      const res = [];
      for (const r of list) {
        const i0 = Math.max(r[0], c0), i1 = Math.min(r[1], c1), j0 = Math.max(r[2], d0), j1 = Math.min(r[3], d1);
        if (i0 >= i1 - EPS || j0 >= j1 - EPS) { res.push(r); continue; }
        if (i0 - r[0] > EPS) res.push([r[0], i0, r[2], r[3]]);
        if (r[1] - i1 > EPS) res.push([i1, r[1], r[2], r[3]]);
        if (j0 - r[2] > EPS) res.push([i0, i1, r[2], j0]);
        if (r[3] - j1 > EPS) res.push([i0, i1, j1, r[3]]);
      }
      return res;
    };
    let stampN = 0;
    for (const A of boxList) {
      const a = acc[A.kind], bb = A.b;
      const i0 = Math.floor((bb[0] - EPS) / CELLG), i1 = Math.floor((bb[1] + EPS) / CELLG), j0 = Math.floor((bb[4] - EPS) / CELLG), j1 = Math.floor((bb[5] + EPS) / CELLG);
      const near = []; stampN++;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const l = gmap.get(gk(i + 64, j + 64)); if (!l) continue;
        for (const B of l) if (B !== A && B.st !== stampN) { B.st = stampN; near.push(B); }
      }
      for (let ax = 0; ax < 3; ax++) for (const sg of [1, -1]) {
        const t1 = (ax + 1) % 3, t2 = (ax + 2) % 3, c = sg > 0 ? bb[ax * 2 + 1] : bb[ax * 2];
        const rect = [bb[t1 * 2], bb[t1 * 2 + 1], bb[t2 * 2], bb[t2 * 2 + 1]];
        if (rect[1] - rect[0] < EPS || rect[3] - rect[2] < EPS) continue;
        let hard = [rect], soft = null;
        const softList = [];
        for (const B of near) {
          const q = B.b;
          if (q[t1 * 2] >= rect[1] - EPS || q[t1 * 2 + 1] <= rect[0] + EPS || q[t2 * 2] >= rect[3] - EPS || q[t2 * 2 + 1] <= rect[2] + EPS) continue;
          const bmin = q[ax * 2], bmax = q[ax * 2 + 1];
          let mode = 0; // 1 — скрывает безусловно (внутри / вплотную), 2 — совпадает по плоскости с тем же направлением
          if (bmin < c - EPS && bmax > c + EPS) mode = 1;
          else if (sg > 0 && Math.abs(bmin - c) <= EPS && bmax > c + EPS) mode = 1;
          else if (sg < 0 && Math.abs(bmax - c) <= EPS && bmin < c - EPS) mode = 1;
          else if (sg > 0 && Math.abs(bmax - c) <= EPS && bmin < c - EPS && B.i > A.i) mode = 2;
          else if (sg < 0 && Math.abs(bmin - c) <= EPS && bmax > c + EPS && B.i > A.i) mode = 2;
          if (mode === 2) hard = subtract(hard, q[t1 * 2], q[t1 * 2 + 1], q[t2 * 2], q[t2 * 2 + 1]);
          if (mode) softList.push(q);
          if (!hard.length) break;
        }
        if (!hard.length) continue;
        soft = hard;
        for (const q of softList) { soft = subtract(soft, q[t1 * 2], q[t1 * 2 + 1], q[t2 * 2], q[t2 * 2 + 1]); if (!soft.length) break; }
        if (!soft.length) continue; // грань целиком скрыта
        const n = [0, 0, 0]; n[ax] = sg;
        for (const r of hard) {
          const P = (u, v) => { const o = [0, 0, 0]; o[ax] = c; o[t1] = u; o[t2] = v; return o; };
          const q = sg > 0 ? [P(r[0], r[2]), P(r[1], r[2]), P(r[1], r[3]), P(r[0], r[3])] : [P(r[0], r[2]), P(r[0], r[3]), P(r[1], r[3]), P(r[1], r[2])];
          for (const vi of [0, 1, 2, 0, 2, 3]) {
            const v = q[vi];
            a.p.push(v[0], v[1], v[2]); a.n.push(n[0], n[1], n[2]);
            if (ax === 0) a.u.push(v[2] / 5, v[1] / 5); else if (ax === 2) a.u.push(v[0] / 5, v[1] / 5); else a.u.push(v[0] / 5, v[2] / 5);
            a.c.push(A.c[0], A.c[1], A.c[2]);
          }
        }
      }
    }
  }
  const ICO = new THREE.IcosahedronGeometry(1, 0).toNonIndexed(); ICO.computeVertexNormals();
  function vrock(kind, cx, cy, cz, sx, sy, sz, color, ry = 0) {
    const pos = ICO.attributes.position, nor = ICO.attributes.normal, a = acc[kind], [r, g, b] = rgb(color);
    const cs = Math.cos(ry), sn = Math.sin(ry);
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i) * sx, ly = pos.getY(i) * sy, lz = pos.getZ(i) * sz;
      const x = cx + lx * cs + lz * sn, y = cy + ly, z = cz - lx * sn + lz * cs;
      const n0x = nor.getX(i), n0z = nor.getZ(i), nx = n0x * cs + n0z * sn, nz = -n0x * sn + n0z * cs, ny = nor.getY(i);
      a.p.push(x, y, z); a.n.push(nx, ny, nz);
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      if (ay >= ax && ay >= az) a.u.push(x / 5, z / 5); else if (ax > az) a.u.push(z / 5, y / 5); else a.u.push(x / 5, y / 5);
      a.c.push(r, g, b);
    }
  }
  const mkMat = (tex, k, extra) => {
    const m = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: 0.88, flatShading: true, map: tex, envMap, envMapIntensity: 0.3 }, extra || {}));
    m.color.setScalar(k); return m;
  };
  const mats = {
    wall: mkMat(wallTex, 1.75), brick: mkMat(brickTex, 1.38), rock: mkMat(rockTex, 1.75),
    metal: mkMat(wallTex, 1.5, { roughness: 0.45, metalness: 0.55, envMapIntensity: 0.8 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.7, envMap, envMapIntensity: 1.5, flatShading: true }),
  };

  const C_BASE = 9670274, C_DARK = 4276033, C_LIGHT = 13025198, C_WINDOW = 2373705, C_VOID = 1516331;
  const GRASS = 0x6d7a44, ROCKC = 7694675;

  // «твёрдое»: и видно, и сталкивается — именно поэтому в текстуры не провалиться
  const solid = (kind, x0, x1, y0, y1, z0, z1, color) => { vbox(kind, x0, x1, y0, y1, z0, z1, color); col.add(x0, x1, y0, y1, z0, z1); };
  const slab = (x0, x1, y0, y1, z0, z1, body = ROCKC, top = GRASS, th = 0.3, kind = 'rock') => {
    vbox(kind, x0, x1, y0, y1 - th, z0, z1, body); vbox(kind, x0, x1, y1 - th, y1, z0, z1, top); col.add(x0, x1, y0, y1, z0, z1);
  };

  function stairsZ(xa, xb, zLow, zHigh, n, yb, yt, color = C_LIGHT) {
    const d = Math.sign(zHigh - zLow), depth = Math.abs(zHigh - zLow) / n;
    for (let k = 1; k <= n; k++) {
      const top = yb + ((yt - yb) * k) / n, a = zLow + d * (k - 1) * depth, b = a + d * depth;
      vbox('wall', xa, xb, yb - 0.3, top, Math.min(a, b), Math.max(a, b), k % 2 ? color : 0xc8c8b4);
      col.add(xa, xb, yb - 0.3, top, Math.min(a, zHigh), Math.max(a, zHigh));
    }
  }
  function stairsX(za, zb, xLow, xHigh, n, yb, yt, color = C_LIGHT) {
    const d = Math.sign(xHigh - xLow), depth = Math.abs(xHigh - xLow) / n;
    for (let k = 1; k <= n; k++) {
      const top = yb + ((yt - yb) * k) / n, a = xLow + d * (k - 1) * depth, b = a + d * depth;
      vbox('wall', Math.min(a, b), Math.max(a, b), yb - 0.3, top, za, zb, k % 2 ? color : 0xc8c8b4);
      col.add(Math.min(a, xHigh), Math.max(a, xHigh), yb - 0.3, top, za, zb);
    }
  }
  function rail(axis, a, b, c, y, color = C_DARK, h = 1.45) {
    const t = 0.09;
    if (axis === 'x') {
      for (let s = a; s <= b + 0.01; s += 1.5) vbox('metal', s - t / 2, s + t / 2, y, y + 1.22, c - t / 2, c + t / 2, color);
      for (const f of [0.2, 0.55, 0.9, 1.22]) vbox('metal', a, b, y + f - 0.04, y + f + 0.04, c - 0.05, c + 0.05, color);
      col.add(a, b, y, y + h, c - 0.1, c + 0.1);
    } else {
      for (let s = a; s <= b + 0.01; s += 1.5) vbox('metal', c - t / 2, c + t / 2, y, y + 1.22, s - t / 2, s + t / 2, color);
      for (const f of [0.2, 0.55, 0.9, 1.22]) vbox('metal', c - 0.05, c + 0.05, y + f - 0.04, y + f + 0.04, a, b, color);
      col.add(c - 0.1, c + 0.1, y, y + h, a, b);
    }
  }
  function railRun(axis, a, b, c, y, gaps = [], color = C_DARK) {
    let cur = a;
    for (const [g0, g1] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (g0 > cur) rail(axis, cur, g0, c, y, color); cur = Math.max(cur, g1); }
    if (b > cur) rail(axis, cur, b, c, y, color);
  }

  const CONT = [0xb5452e, 0x2e6db5, 0x3d8a4f, 0xc9a227, 0x7a7f86, 0xa5532f];
  function container(x, z, y, alongX, ci) {
    const L = 6.1, Wd = 2.5, H = 2.6, x1 = x + (alongX ? L : Wd), z1 = z + (alongX ? Wd : L);
    solid('metal', x, x1, y, y + H, z, z1, CONT[ci % CONT.length]);
    const dark = 0x00000 + 0x22262a;
    for (let i = 0; i < 9; i++) {
      const t = 0.35 + (i * (L - 0.7)) / 8;
      if (alongX) { vbox('metal', x + t - 0.04, x + t + 0.04, y + 0.12, y + H - 0.12, z - 0.04, z, dark); vbox('metal', x + t - 0.04, x + t + 0.04, y + 0.12, y + H - 0.12, z1, z1 + 0.04, dark); }
      else { vbox('metal', x - 0.04, x, y + 0.12, y + H - 0.12, z + t - 0.04, z + t + 0.04, dark); vbox('metal', x1, x1 + 0.04, y + 0.12, y + H - 0.12, z + t - 0.04, z + t + 0.04, dark); }
    }
  }
  function crate(x, z, y, s, color = 0x8a6a3c) { solid('wall', x, x + s, y, y + s, z, z + s, color); vbox('wall', x - 0.03, x + s + 0.03, y + s * 0.45, y + s * 0.55, z - 0.03, z + s + 0.03, 0x5a4326); }
  function hill(cx, cz, w, d, base, layers = 4, stepH = 0.9, shr = 0.2, color = 0x6b705f) {
    for (let i = 0; i < layers; i++) {
      const k = 1 - i * shr, hw = (w * k) / 2, hd = (d * k) / 2, ox = (r2() - 0.5) * w * 0.08, oz = (r2() - 0.5) * d * 0.08;
      const top = base + (i + 1) * stepH;
      solid('rock', cx + ox - hw, cx + ox + hw, base - 1, top - 0.2, cz + oz - hd, cz + oz + hd, color);
      vbox('rock', cx + ox - hw, cx + ox + hw, top - 0.2, top, cz + oz - hd, cz + oz + hd, i === layers - 1 ? GRASS : 0x7d8563);
    }
  }
  const pineList = [];
  const treeRects = [];
  function tree(x, z, y) {
    const h = 9.8;
    solid('wall', x - 0.25, x + 0.25, y, y + h, z - 0.25, z + 0.25, 5588023);
    pineList.push([x, y + 2.7, z, 2.1], [x, y + 4.5, z, 1.65], [x, y + 6.3, z, 1.2]);
  }
  function forest(x0, x1, z0, z1, y, n, avoid = []) {
    let placed = 0, tries = 0; const pts = [];
    while (placed < n && tries++ < n * 30) {
      const x = x0 + r2() * (x1 - x0), z = z0 + r2() * (z1 - z0);
      if (pts.some((p) => Math.hypot(p[0] - x, p[1] - z) < 3.2)) continue;
      if (avoid.some((a) => x > a[0] - 1 && x < a[1] + 1 && z > a[2] - 1 && z < a[3] + 1)) continue;
      pts.push([x, z]); tree(x, z, y); placed++;
    }
  }
  function transformer(x0, z0) {
    solid('metal', x0, x0 + 3.2, BANK, BANK + 3.2, z0, z0 + 3, 0x6c7a80);
    for (let i = 0; i < 5; i++) { vbox('metal', x0 - 0.12, x0, BANK + 0.3, BANK + 2.9, z0 + 0.25 + i * 0.55, z0 + 0.45 + i * 0.55, 0x4f5c62); vbox('metal', x0 + 3.2, x0 + 3.32, BANK + 0.3, BANK + 2.9, z0 + 0.25 + i * 0.55, z0 + 0.45 + i * 0.55, 0x4f5c62); }
    for (let i = 0; i < 3; i++) solid('wall', x0 + 0.5 + i * 1.0, x0 + 0.8 + i * 1.0, BANK + 3.2, BANK + 4.5, z0 + 1.35, z0 + 1.65, 0xe8e0d0);
  }
  function pylon(x, z, y) {
    for (const sx of [-1.4, 1.4]) for (const sz of [-1.4, 1.4]) solid('metal', x + sx - 0.2, x + sx + 0.2, y, y + 13, z + sz - 0.2, z + sz + 0.2, 0x8f979b);
    for (const h of [7.5, 10.5]) { vbox('metal', x - 1.4, x + 1.4, y + h, y + h + 0.16, z - 1.5, z - 1.3, 0x8f979b); vbox('metal', x - 1.4, x + 1.4, y + h, y + h + 0.16, z + 1.3, z + 1.5, 0x8f979b); }
    vbox('metal', x - 3.8, x + 3.8, y + 12.2, y + 12.5, z - 0.15, z + 0.15, 0x8f979b);
    for (const s of [-3.4, 0, 3.4]) vbox('glass', x + s - 0.1, x + s + 0.1, y + 11.2, y + 12.2, z - 0.1, z + 0.1, 0x9fd0b0);
  }
  function lightPole(x, z, y) { solid('metal', x - 0.12, x + 0.12, y, y + 9, z - 0.12, z + 0.12, C_DARK); vbox('glass', x - 0.5, x + 0.5, y + 9, y + 9.15, z - 0.25, z + 0.25, 0xfff2b0); vbox('metal', x - 0.6, x + 0.6, y + 9.15, y + 9.3, z - 0.35, z + 0.35, C_DARK); }

  /* ── Основание, берега, скалы по периметру ── */
  solid('rock', -MAPX, MAPX, -6, FLOOR, -3, MAPZP, 3623760);          // дно реки
  solid('rock', -MAPX, MAPX, -6, LAKE, MAPZN, -8, 2705750);           // дно водохранилища
  slab(-MAPX, -12, -6, BANK, -3, 6);                                    // берег у плотины (запад)
  slab(10, MAPX, -6, BANK, -3, 6);                                      // берег у плотины (восток)
  slab(-MAPX, -34, -6, BANK, 6, MAPZP);                                 // западная терраса
  slab(34, MAPX, -6, BANK, 6, MAPZP);                                   // восточная терраса
  slab(-34, 34, -6, BANK, 50, MAPZP);                                   // южная терраса (подстанция)

  const CL = 0x5d6358;
  solid('rock', MAPX, MAPX + 40, -6, 26, -112, 112, CL);
  solid('rock', -MAPX - 40, -MAPX, -6, 26, -112, 112, CL);
  solid('rock', -112, 112, -6, 26, MAPZP, MAPZP + 40, CL);
  solid('rock', -112, 112, -6, 26, MAPZN - 40, MAPZN, CL);
  const grays = [0x6f7a66, 0x7d8470, 0x5c6857, 0x8a8f80];
  for (let i = 0; i < 300; i++) {
    const side = i % 4, s = 1.4 + r2() * 3.6, y = -1 + r2() * 26, a = (r2() - 0.5) * 200, g = grays[i % 4];
    if (side === 0) vrock('rock', MAPX + s * 1.05, y, a, s, s * 0.8, s, g, r2() * 6);
    else if (side === 1) vrock('rock', -MAPX - s * 1.05, y, a, s, s * 0.8, s, g, r2() * 6);
    else if (side === 2) vrock('rock', a, y, MAPZP + s * 1.05, s, s * 0.8, s, g, r2() * 6);
    else vrock('rock', a, y, MAPZN - s * 1.05, s, s * 0.8, s, g, r2() * 6);
  }
  // валуны-«текстура» на террасах (плоские, не мешают ходьбе)
  for (let i = 0; i < 160; i++) {
    const x = (r2() - 0.5) * 140, z = r2() * 120 - 58;
    const onW = x < -34 && z > 6, onE = x > 34 && z > 6, onS = Math.abs(x) < 34 && z > 50, onDam = z > -3 && z < 6 && (x < -12 || x > 10);
    if (!(onW || onE || onS || onDam)) continue;
    vrock('rock', x, BANK - 0.02, z, 0.3 + r2() * 0.7, 0.07, 0.3 + r2() * 0.7, grays[i % 4], r2() * 6);
  }

  /* ── Мост по гребню плотины ── */
  col.add(-MAPX, MAPX, -6, BRIDGE, -8, -3);
  vbox('wall', -MAPX, MAPX, -6, BRIDGE - 0.22, -8, -3, C_BASE);
  vbox('wall', -MAPX, MAPX, BRIDGE - 0.22, BRIDGE, -8, -3, 12627345);
  for (const sg of [-1, 1]) for (let x = 26; x <= 66; x += 8) solid('wall', sg * x - 0.45, sg * x + 0.45, BANK, BRIDGE - 0.22, -3, -2.6, C_LIGHT);
  const STAIR_X = [-55, -18, 18, 55];
  const gapsS = STAIR_X.map((x) => [x - 1.5, x + 1.5]);
  railRun('x', -MAPX, -12, -3.2, BRIDGE, gapsS.filter((g) => g[1] < -12));
  railRun('x', 2, MAPX, -3.2, BRIDGE, gapsS.filter((g) => g[0] > 2));
  railRun('x', -MAPX, MAPX, -7.85, BRIDGE, [[-10.5, 6.5], [-32, -28], [28, 32]], 7622201);
  for (const sx of STAIR_X) {
    stairsZ(sx - 1.1, sx + 1.1, 2.8, -3, 10, BANK, BRIDGE);
    if (Math.abs(sx) < 30) stairsZ(sx - 1.1, sx + 1.1, 10, 6, 9, FLOOR, BANK);
  }

  /* ── Здание ГЭС ── */
  col.add(-12, 2, -6, ROOF, -3, 7);
  vbox('wall', -12, 2, -6, 4.7, -3, 7, C_BASE);
  vbox('brick', -12, 2, 4.7, 8.88, -3, 7, 13877945);
  vbox('wall', -12.2, 2.2, 4.6, 4.82, -3.2, 7.2, C_LIGHT);
  vbox('wall', -12.2, 2.2, 8.88, ROOF - 0.12, -3.2, 7.2, C_DARK);
  vbox('wall', -12.2, 2.2, ROOF - 0.12, ROOF, -3.2, 7.2, C_BASE);
  for (const [x0, x1] of [[-11, -8.5], [-7.6, -5.2], [-3.6, -0.6]]) {
    vbox('glass', x0, x1, 0, 2.6, 7, 7.06, C_VOID); vbox('wall', x0 - 0.15, x1 + 0.15, 2.6, 2.8, 7, 7.12, C_LIGHT);
    for (let i = 1; i < 6; i++) vbox('metal', x0, x1, 2.4 - i * 0.4, 2.45 - i * 0.4, 7.06, 7.1, 6842726);
  }
  const bayZ = (cx, zf) => {
    vbox('wall', cx - 1.6, cx + 1.6, 4.9, 8.0, zf, zf + 0.08, C_LIGHT);
    vbox('glass', cx - 1.45, cx + 1.45, 5.05, 7.85, zf + 0.08, zf + 0.11, C_WINDOW);
    for (let s = 0; s <= 5; s++) vbox('metal', cx - 1.45, cx + 1.45, 5.05 + s * 0.57, 5.1 + s * 0.57, zf + 0.11, zf + 0.15, C_DARK);
    for (let s = -4; s <= 4; s++) vbox('metal', cx + s * 0.3 - 0.02, cx + s * 0.3 + 0.02, 5.05, 7.85, zf + 0.11, zf + 0.14, 7963784);
  };
  const bayX = (cz, xf) => {
    vbox('wall', xf, xf + 0.08, 4.9, 8.0, cz - 1.6, cz + 1.6, C_LIGHT);
    vbox('glass', xf + 0.08, xf + 0.11, 5.05, 7.85, cz - 1.45, cz + 1.45, C_WINDOW);
    for (let s = 0; s <= 5; s++) vbox('metal', xf + 0.11, xf + 0.15, 5.05 + s * 0.57, 5.1 + s * 0.57, cz - 1.45, cz + 1.45, C_DARK);
  };
  for (const x of [-9.3, -5, -0.7]) bayZ(x, 7);
  bayX(3.5, 2);
  // парапет и лестница на крышу
  const PH = 0.9;
  solid('wall', -12, 2, ROOF, ROOF + PH, 6.75, 7, C_LIGHT);
  solid('wall', -9, 2, ROOF, ROOF + PH, -3, -2.75, C_LIGHT);
  solid('wall', -12, -11.75, ROOF, ROOF + PH, -2.75, 6.75, C_LIGHT);
  solid('wall', 1.75, 2, ROOF, ROOF + PH, -2.75, 6.75, C_LIGHT);
  for (let k = 1; k <= 4; k++) {
    const top = BRIDGE + 0.425 * k, xmax = -8 - (k - 1) * 0.95;
    solid('wall', -11.9, xmax, BRIDGE - 0.03, top, -4.5, -3, k % 2 ? C_LIGHT : 0xc8c8b4);
  }
  solid('metal', -8, -5.2, ROOF, ROOF + 1.5, 3, 5.8, 0xb6b6a4); vbox('metal', -7.4, -5.8, ROOF + 1.5, ROOF + 1.58, 3.4, 5.4, C_DARK);
  solid('metal', -3, -0.6, ROOF, ROOF + 1.1, 0.5, 3, 0xb6b6a4);
  solid('metal', -10.4, -10.1, ROOF, ROOF + 7, 4.4, 4.7, C_DARK); vbox('metal', -11.2, -9.3, ROOF + 5.6, ROOF + 5.7, 4.5, 4.6, C_DARK); vbox('metal', -10.9, -9.6, ROOF + 4.3, ROOF + 4.4, 4.5, 4.6, C_DARK);
  solid('glass', -5.5, -2.5, ROOF, ROOF + 0.5, -1.5, 0.2, 0x4a7080);
  // вывеска
  const sc = document.createElement('canvas'); sc.width = 1024; sc.height = 96;
  const sx = sc.getContext('2d'); sx.fillStyle = '#e9e5d2'; sx.fillRect(0, 0, 1024, 96);
  sx.fillStyle = '#1d3b4a'; sx.font = 'bold 66px "Russo One", Arial, sans-serif'; sx.textAlign = 'center'; sx.textBaseline = 'middle'; sx.fillText('ВЫРИЦКАЯ  ГЭС', 512, 52);
  sx.strokeStyle = '#1d3b4a'; sx.lineWidth = 6; sx.strokeRect(5, 5, 1014, 86);
  const signTex = new THREE.CanvasTexture(sc); signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.84), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(-5, 8.44, 7.03); group.add(sign);

  /* ── Водосброс ── */
  solid('wall', 2, 9, -6, 6.02, -3, 0.5, C_BASE);
  solid('wall', 9, 10, -6, 4, -8, 6, C_BASE);
  solid('wall', 2, 9, -6, 0.2, 0.5, 2.8, 0x8a8a78);
  for (let i = 0; i < 8; i++) vbox('metal', 2.1 + i * 0.86, 2.22 + i * 0.86, 0.2, 6.02, 0.5, 0.62, i % 2 ? 8833233 : 6466234);
  vbox('wall', 2, 9, 6.02, 6.2, 0.2, 0.6, C_DARK);

  /* ── Козловой кран на платформе у моста ── */
  slab(-10.5, 6.5, LAKE - 1, BRIDGE, -11.2, -8, C_BASE, 12627345, 0.15, 'wall');
  for (const z of [-8.6, -10.6]) {
    for (const x of [-7, -3.6, -0.2, 3.2]) solid('metal', x - 0.2, x + 0.2, BRIDGE, 12.2, z - 0.2, z + 0.2, 14920248);
    vbox('metal', -7.3, 3.5, 12.2, 12.6, z - 0.2, z + 0.2, C_LIGHT);
    vbox('metal', -7.3, 3.5, 11.85, 12.15, z - 0.12, z + 0.12, 13407796);
  }
  for (const x of [-7, -3.6, -0.2, 3.2]) vbox('metal', x - 0.25, x + 0.25, 12.2, 12.6, -10.9, -8.3, C_LIGHT);
  vbox('metal', -2.6, -1.2, 11.4, 12.2, -10.2, -9.0, 0x333a40);
  vbox('metal', -1.95, -1.85, 9.8, 11.4, -9.65, -9.55, 0x222222);
  vbox('metal', -2.25, -1.55, 9.4, 9.8, -9.95, -9.25, 14920248);
  solid('metal', -9.9, -7.9, BRIDGE, BRIDGE + 2.4, -11.0, -9.4, 0xd9d3c0); vbox('glass', -9.7, -8.1, BRIDGE + 1.1, BRIDGE + 2.0, -9.4, -9.34, C_WINDOW);
  rail('x', -10.5, 6.5, -11.05, BRIDGE, 8674625);
  rail('z', -11.2, -8, -10.4, BRIDGE, 8674625);
  rail('z', -11.2, -8, 6.4, BRIDGE, 8674625);

  /* ── Лестницы с моста вниз, в водохранилище ── */
  for (const sxx of [-30, 30]) stairsZ(sxx - 1.1, sxx + 1.1, -9.8, -8, 3, LAKE, BRIDGE, 0xb8b8a2);

  /* ── Русло (нижний бьеф): острова, колонны, барьеры, контейнеры ── */
  const island = (x0, x1, z0, z1) => {
    solid('wall', x0, x1, -6, 0.75, z0, z1, 0x8a8c80); vbox('wall', x0, x1, 0.6, 0.75, z0, z1, 0xa8a898);
    solid('wall', x0 + 1, x0 + 3.5, -6, 0.25, z1, z1 + 0.9, 0x8a8c80);
  };
  island(-30, -20, 14, 20); island(14, 26, 16, 24); island(-8, 6, 28, 34);
  island(-31, -21, 36, 41); island(16, 28, 36, 42); island(-3, 3, 18, 22);
  for (const [x, z] of [[-8, 12], [10, 13], [-16, 28], [14, 32], [-2, 44], [24, 30], [-24, 30], [-14, 44]]) {
    solid('wall', x - 1, x + 1, -6, 5.5, z - 1, z + 1, C_LIGHT);
    vbox('wall', x - 1.25, x + 1.25, 5.5, 5.8, z - 1.25, z + 1.25, C_DARK);
    vbox('wall', x - 1.1, x + 1.1, -0.3, 0.6, z - 1.1, z + 1.1, 0x6b6a5c);
  }
  for (let i = 0; i < 5; i++) solid('wall', -16 + i * 3.4, -13.2 + i * 3.4, -6, 0.4, 16, 16.8, 0xa09f90);
  for (let i = 0; i < 5; i++) solid('wall', 8 + i * 3.4, 10.8 + i * 3.4, -6, 0.4, 26, 26.8, 0xa09f90);
  container(-7, 29.2, 0.75, true, 0); container(-7, 29.2, 3.35, true, 3); container(-0.5, 29.2, 0.75, true, 1);
  container(15, 17, 0.75, true, 2); container(15, 20.5, 0.75, true, 4);
  container(17, 37, 0.75, true, 5); container(-29, 37, 0.75, true, 1);
  // водовод — труба над мелководьем
  solid('metal', -6, 6, -6, 0.9, 40, 41.6, 0x5a6a72); vbox('metal', -6.2, -5.8, 0.9, 1.1, 40, 41.6, C_DARK); vbox('metal', 5.8, 6.2, 0.9, 1.1, 40, 41.6, C_DARK);
  // лестницы с русла на террасы
  for (const z of [24, 42]) { stairsX(z, z + 2.4, -29.5, -34, 9, FLOOR, BANK); stairsX(z, z + 2.4, 29.5, 34, 9, FLOOR, BANK); }
  for (const x of [-22, 22]) stairsZ(x - 1.1, x + 1.1, 45.5, 50, 9, FLOOR, BANK);

  /* ── Береговая линия у плотины: насосные, ящики ── */
  for (const [x0, x1, lowX, hiX] of [[-30, -24, -20.5, -24], [24, 30, 20.5, 24]]) {
    solid('wall', x0, x1, BANK, BANK + 3, -2, 3, 0xb9b9a5);
    vbox('wall', x0 - 0.2, x1 + 0.2, BANK + 3, BANK + 3.25, -2.2, 3.2, C_DARK);
    vbox('glass', (x0 + x1) / 2 - 1.2, (x0 + x1) / 2 + 1.2, BANK + 0.2, BANK + 2.2, 3, 3.06, 0x1c2429);
    stairsX(-1.5, 0.7, lowX, hiX, 7, BANK, BANK + 3);
  }
  for (const sg of [-1, 1]) {
    crate(sg * 40, 0.5, BANK, 1.6); crate(sg * 41.8, 0.5, BANK, 1.6); crate(sg * 40.5, 0.5, BANK + 1.6, 1.4);
    crate(sg * 62, 2, BANK, 1.8, 0x6e7e6a); crate(sg * 62, 4.2, BANK, 1.5, 0x6e7e6a);
    container(sg * 47 - (sg > 0 ? 0 : 6.1), -2, BANK, true, sg > 0 ? 4 : 2);
  }

  /* ── Западная терраса: ангар, танки, холм, вышка, лес ── */
  solid('wall', -68, -50, BANK, BANK + 6, 12, 30, 0xb9bbb0);
  vbox('wall', -68.3, -49.7, BANK + 6, BANK + 6.3, 11.7, 30.3, C_DARK);
  for (let z = 12.4; z < 30; z += 1.5) vbox('metal', -50.1, -50, BANK, BANK + 6, z, z + 0.12, 0x8d9088);
  vbox('glass', -50.12, -50, BANK, BANK + 4.2, 18, 24, 0x2a3138);
  solid('metal', -64, -60, BANK + 6.3, BANK + 7.5, 16, 20, 0x9aa0a0);
  solid('metal', -58, -55, BANK + 6.3, BANK + 7.0, 22, 26, 0x9aa0a0);
  stairsX(13, 15.2, -43, -50, 14, BANK, BANK + 6);
  const tank = (x0, z0, w, h) => {
    solid('metal', x0, x0 + w, BANK, BANK + h, z0, z0 + w, 0x9a5b3c);
    for (const f of [0.2, 0.5, 0.8]) vbox('metal', x0 - 0.08, x0 + w + 0.08, BANK + h * f - 0.12, BANK + h * f + 0.12, z0 - 0.08, z0 + w + 0.08, 0x5a3a26);
    solid('metal', x0 + w / 2 - 0.8, x0 + w / 2 + 0.8, BANK + h, BANK + h + 0.5, z0 + w / 2 - 0.8, z0 + w / 2 + 0.8, 0x6a6a64);
  };
  tank(-66, 36, 7, 6); tank(-66, 46, 7, 6); tank(-54, 40, 7, 7);
  solid('metal', -59, -54, BANK, BANK + 0.8, 38.8, 39.6, 0x5a6a72); solid('metal', -59, -54, BANK, BANK + 0.8, 48.8, 49.6, 0x5a6a72);
  hill(-42, 22, 10, 8, BANK, 4, 0.9, 0.2);
  // сторожевая вышка
  solid('wall', -42, -38, BANK, BANK + 9, 54, 58, C_BASE);
  slab(-42.5, -37.5, BANK + 9, BANK + 9.3, 53.5, 58.5, C_DARK, 0x9a9a8a, 0.1, 'wall');
  stairsX(54.6, 56.8, -29.5, -37.5, 21, BANK, BANK + 9.3);
  rail('x', -42.5, -37.5, 53.65, BANK + 9.3, C_DARK); rail('x', -42.5, -37.5, 58.35, BANK + 9.3, C_DARK);
  rail('z', 53.5, 58.5, -42.35, BANK + 9.3, C_DARK); railRun('z', 53.5, 58.5, -37.65, BANK + 9.3, [[54.4, 57]]);
  vbox('glass', -42.06, -37.94, BANK + 4, BANK + 6, 53.94, 54, C_WINDOW);
  container(-70, 34, BANK, false, 3); container(-70, 41, BANK, false, 0); container(-62, 3, BANK, true, 5);
  forest(-71, -50, 53, 61.4, BANK, 20, [[-42.5, -37.5, 53.5, 58.5]]);
  forest(-71, -56, 31, 35, BANK, 4, [[-70, -67.5, 34, 47.1]]);
  forest(-71, -50, 6.5, 10, BANK, 5, []);

  /* ── Восточная терраса: контора, контейнерный двор, подстанция, ЛЭП ── */
  solid('brick', 44, 60, BANK, BANK + 7.2, 10, 22, 12614256);
  vbox('wall', 43.8, 60.2, BANK + 7.2, BANK + 7.5, 9.8, 22.2, C_DARK);
  vbox('wall', 43.9, 60.1, BANK + 3.4, BANK + 3.6, 9.9, 22.1, C_LIGHT);
  for (let i = 0; i < 6; i++) for (const yy of [BANK + 1.2, BANK + 4.6]) {
    vbox('glass', 44.8 + i * 2.5, 46.6 + i * 2.5, yy, yy + 1.6, 22, 22.06, C_WINDOW);
    vbox('glass', 43.94, 44, yy, yy + 1.6, 11 + i * 1.8, 12.4 + i * 1.8, C_WINDOW);
  }
  vbox('glass', 51, 53, BANK, BANK + 2.5, 22, 22.08, 0x20262b);
  solid('metal', 47, 50, BANK + 7.5, BANK + 8.7, 13, 16, 0xb6b6a4);
  stairsX(14, 16.2, 37.5, 44, 16, BANK, BANK + 7.2);
  container(40, 30, BANK, true, 0); container(40, 30, BANK + 2.6, true, 3); container(40, 34, BANK, true, 1);
  container(50, 30, BANK, false, 2); container(54, 30, BANK, false, 4); container(58, 30, BANK, false, 5); container(58, 30, BANK + 2.6, false, 0);
  container(48, 40, BANK, true, 3); container(48, 43.5, BANK, true, 1); container(48, 40, BANK + 2.6, true, 2); container(60, 40, BANK, true, 5);
  for (const [x, z] of [[38, 50], [44, 50], [38, 55], [44, 55]]) transformer(x, z);
  hill(62, 54, 14, 10, BANK, 4, 0.9, 0.2);
  pylon(66, 14, BANK); pylon(66, 26, BANK);
  vbox('metal', 65.9, 66.1, BANK + 11.8, BANK + 12, 14, 26, 0x222222);
  forest(60, 71, 6.5, 27, BANK, 8, [[63, 69, 11, 17], [63, 69, 23, 29]]);
  forest(35, 40, 6.5, 12, BANK, 3, []);

  /* ── Южная терраса: диспетчерская, трансформаторы, фонари ── */
  solid('wall', -8, 8, BANK, BANK + 6, 53, 61, 0xb4b7ad);
  vbox('wall', -8.3, 8.3, BANK + 6, BANK + 6.3, 52.7, 61.3, C_DARK);
  for (let i = 0; i < 6; i++) vbox('glass', -7 + i * 2.5, -5.4 + i * 2.5, BANK + 2.6, BANK + 4.4, 52.94, 53, C_WINDOW);
  vbox('glass', -1, 1, BANK, BANK + 2.6, 52.9, 53, 0x20262b);
  stairsX(54, 56.2, 15, 8, 14, BANK, BANK + 6);
  solid('metal', -3.2, -2.9, BANK + 6.3, BANK + 10, 56, 56.3, C_DARK); vbox('metal', -4.4, -1.7, BANK + 9.3, BANK + 9.45, 55.9, 56.4, 0xd9d9d0);
  for (const x0 of [-31, -26, -21, 18, 23, 28]) { transformer(x0, 51); transformer(x0, 57); }
  for (const x of [-14, 14]) solid('wall', x - 2, x + 2, BANK, BANK + 1.1, 50.8, 51.4, 0xa09f90);
  for (const [x, z] of [[-14, 60], [14, 60], [-9, 51], [9, 51]]) lightPole(x, z, BANK);
  for (const x of [-40, 40]) lightPole(x, 3, BANK);

  /* ── Водохранилище: пирсы, плоты, остров-холмы, маяк, эллинг ── */
  const plank = 0x6b5a3e;
  solid('wall', 28.7, 31.3, LAKE - 1, LAKE + 0.45, -36, -9.8, plank);
  solid('wall', -31.3, -28.7, LAKE - 1, LAKE + 0.45, -39, -9.8, plank);
  solid('wall', -28.7, -8, LAKE - 1, LAKE + 0.45, -20, -17.5, plank);
  for (const z of [-34, -26, -18, -12]) { solid('wall', 28.5, 28.8, LAKE + 0.45, LAKE + 1.4, z, z + 0.3, 0x3d3226); solid('wall', 31.2, 31.5, LAKE + 0.45, LAKE + 1.4, z, z + 0.3, 0x3d3226); }
  // эллинг
  solid('wall', 22, 38, LAKE - 1, LAKE + 4.5, -46, -36, 0x8b7352);
  vbox('wall', 21.6, 38.4, LAKE + 4.5, LAKE + 4.9, -46.4, -35.6, C_DARK);
  vbox('glass', 27, 33, LAKE, LAKE + 3.4, -36.06, -36, 0x1c2429);
  for (let x = 22.4; x < 38; x += 1.2) vbox('wall', x, x + 0.1, LAKE, LAKE + 4.5, -36.05, -36, 0x6e5a3e);
  stairsX(-44, -41.8, 43, 38, 10, LAKE, LAKE + 4.5);
  // маяк
  solid('wall', -36, -24, LAKE - 1, LAKE + 3, -50, -39, 0x9a9a8c);
  for (let i = 0; i < 6; i++) solid('wall', -32, -28, LAKE + 3 + i * 3, LAKE + 6 + i * 3, -46, -42, i % 2 ? 0xf2f2ee : 0xcc3b2e);
  solid('metal', -33, -27, LAKE + 21, LAKE + 21.4, -47, -41, C_DARK);
  solid('glass', -31, -29, LAKE + 21.4, LAKE + 23.4, -45, -43, 0xfff2b0);
  vbox('metal', -31.5, -28.5, LAKE + 23.4, LAKE + 24, -45.5, -42.5, C_DARK); vbox('metal', -30.7, -29.3, LAKE + 24, LAKE + 24.6, -44.7, -43.3, C_DARK);
  // острова и плоты
  hill(0, -50, 22, 14, LAKE, 4, 0.9, 0.2, 0x5f6a62); hill(56, -30, 16, 12, LAKE, 3, 0.9, 0.22, 0x5f6a62); hill(-58, -28, 18, 14, LAKE, 4, 0.9, 0.2, 0x5f6a62);
  for (const [x0, x1, z0, z1] of [[-20, -14, -32, -24], [12, 17, -31, -24], [-51, -44, -14, -9.5], [41, 48, -14, -9.5]]) { solid('wall', x0, x1, LAKE - 1, LAKE + 0.7, z0, z1, 0x5a6a72); vbox('wall', x0, x1, LAKE + 0.55, LAKE + 0.7, z0, z1, 0x7a8a92); }
  container(-19.5, -31, LAKE + 0.7, false, 4);
  container(60, -46, LAKE, true, 3); container(60, -43, LAKE, true, 1);
  for (let i = 0; i < 6; i++) crate(-48 + (i % 3) * 2.2, -57 + Math.floor(i / 3) * 2.2, LAKE, 1.8, 0x6a5a3c);

  /* ── Сборка мешей ── */
  emitBoxes();
  const flush = (kind) => {
    const a = acc[kind]; if (!a.p.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(a.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(a.c, 3));
    const m = new THREE.Mesh(g, mats[kind]); m.castShadow = m.receiveShadow = true; group.add(m);
  };
  for (const k of Object.keys(acc)) flush(k);

  // сосны (инстансы): лес на террасах + дальний лес на скалах
  const pineGeo = new THREE.ConeGeometry(1, 3.2, 7); pineGeo.translate(0, 1.6, 0);
  const far = [];
  for (let i = 0; i < 380; i++) {
    const side = i % 4, u = (r2() - 0.5) * 200, d = 78 + r2() * 30, sc = 1.2 + r2() * 1.8;
    const p = side === 0 ? [d, u] : side === 1 ? [-d, u] : side === 2 ? [u, d * 0.8 + 6] : [u, -d * 0.8 - 6];
    far.push([p[0], 26 + r2() * 0.8, p[1], sc, 1 + r2() * 0.8]);
  }
  const pines = new THREE.InstancedMesh(pineGeo, new THREE.MeshStandardMaterial({ color: 0x2f5a3a, roughness: 0.9, flatShading: true }), pineList.length + far.length);
  const dummy = new THREE.Object3D(), tmpC = new THREE.Color();
  pineList.forEach((p, i) => {
    dummy.position.set(p[0], p[1], p[2]); dummy.scale.set(p[3], 1.05, p[3]); dummy.rotation.set(0, r2() * 6, 0); dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix); pines.setColorAt(i, tmpC.setHSL(0.35 + r2() * 0.06, 0.4, 0.17 + r2() * 0.1));
  });
  far.forEach((p, k) => {
    const i = pineList.length + k;
    dummy.position.set(p[0], p[1], p[2]); dummy.scale.set(p[3], p[3] * p[4], p[3]); dummy.rotation.set(0, r2() * 6, 0); dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix); pines.setColorAt(i, tmpC.setHSL(0.36 + r2() * 0.05, 0.35, 0.2 + r2() * 0.1));
  });
  pines.frustumCulled = false; pines.castShadow = true; scene.add(pines);

  /* ── Вода ── */
  const waterPlanes = [];
  function waterPlane(w, h, x, y, z, ru, rv, sx, sy, color, opacity, vertical = false) {
    const tex = waterTex.clone(); tex.needsUpdate = true; tex.repeat.set(ru, rv);
    const m = new THREE.MeshStandardMaterial({ color, map: tex, bumpMap: tex, bumpScale: 0.18, roughness: 0.12, metalness: 0.15, envMap, envMapIntensity: 1.3, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    mesh.position.set(x, y, z); if (!vertical) mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = 1; mesh.receiveShadow = true; group.add(mesh); waterPlanes.push({ tex, sx, sy }); return mesh;
  }
  waterPlane(68, 49.5, 0, 0.05, 25.25, 15, 11, 0.012, 0.07, 0x86c4d6, 0.82);
  waterPlane(144, 54, 0, 6.0, -35, 32, 12, 0.006, 0.01, 0x5d9bb2, 0.84);
  waterPlane(7, 3.5, 5.5, 6.07, -1.25, 2, 1, 0, 0.5, 0xbfe6f4, 0.9);
  waterPlane(7, 6.0, 5.5, 3.05, 0.66, 2, 3, 0, 0.9, 0xd6f2ff, 0.88, true);
  // пена у подножия водопада
  const foamN = 120;
  const foam = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xeaf8ff, roughness: 0.6 }), foamN);
  foam.frustumCulled = false; scene.add(foam);
  const foamData = []; for (let i = 0; i < foamN; i++) foamData.push([2.3 + r2() * 6.4, r2(), 0.7 + r2() * 2.2, 0.12 + r2() * 0.3]);

  // спавн-точки
  const spawns = [];
  const sp = (base, list) => list.forEach(([x, z]) => spawns.push({ x, z, base }));
  sp(FLOOR, [[-30, 10], [-14, 10], [0, 11], [20, 10], [30, 10], [-26, 24], [-12, 36], [8, 38], [28, 28], [-6, 48], [10, 48], [4, 3], [7, 3.5], [5.5, 5], [-30, 30], [30, 38]]);
  sp(BANK, [[-50, 1], [-40, 2], [40, 2], [55, 1], [-62, 5], [-40, 36], [-60, 8], [-46, 24], [-42, 47], [40, 24], [52, 26], [64, 34], [40, 12], [-14, 57], [14, 57], [0, 51], [-30, 58], [30, 58]]);
  sp(LAKE, [[-50, -20], [50, -14], [-15, -38], [15, -38], [0, -30], [45, -45], [-45, -45], [-20, -50], [20, -55]]);
  sp(BRIDGE, [[-40, -5.5], [40, -5.5], [-60, -5.5], [60, -5.5], [-24, -5.5], [24, -5.5]]);

  const radar = [
    { x0: -34, x1: 34, z0: 0.5, z1: 50, f: 'rgba(60,150,220,.28)' },
    { x0: -MAPX, x1: MAPX, z0: -62, z1: -8, f: 'rgba(50,120,190,.22)' },
    { x0: -12, x1: 2, z0: -3, z1: 7, f: 'rgba(200,230,230,.4)' },
    { x0: -MAPX, x1: MAPX, z0: -8, z1: -3, f: 'rgba(200,230,230,.3)' },
    { x0: -34, x1: 34, z0: 50, z1: 62, f: 'rgba(160,200,170,.2)' },
    { x0: -MAPX, x1: -34, z0: 6, z1: 62, f: 'rgba(160,200,170,.2)' },
    { x0: 34, x1: MAPX, z0: 6, z1: 62, f: 'rgba(160,200,170,.2)' },
  ];

  const update = (time) => {
    for (const w of waterPlanes) { w.tex.offset.x = time * w.sx; w.tex.offset.y = time * w.sy; }
    for (let i = 0; i < foamN; i++) {
      const f = foamData[i], a = (f[1] + time / f[2]) % 1, c = Math.sin(Math.PI * a) ** 0.5;
      dummy.position.set(f[0] + Math.sin(f[1] * 80 + time) * 0.15, 0.32 + 0.14 * Math.sin(time * 3 + f[1] * 20), 0.85 + a * 1.4);
      dummy.scale.set(f[3] * 1.4, f[3] * 0.6, f[3] * 1.2).multiplyScalar(c); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); foam.setMatrixAt(i, dummy.matrix);
    }
    foam.instanceMatrix.needsUpdate = true;
  };

  return { col, spawns, radar, update };
}

/* ───────────────────────── Общие геометрии и материалы ───────────────────────── */
const GEO = {};
let ENV = null;
function initGeo(env) {
  ENV = env;
  GEO.sph = new THREE.SphereGeometry(1, 20, 14);
  GEO.sph8 = new THREE.SphereGeometry(1, 10, 8);
  GEO.box = new THREE.BoxGeometry(1, 1, 1);
  const cone = new THREE.ConeGeometry(1, 1, 7); cone.translate(0, 0.5, 0); GEO.cone = cone;
  GEO.cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  GEO.tor = new THREE.TorusGeometry(1, 0.1, 8, 28);
  GEO.torFat = new THREE.TorusGeometry(1, 0.22, 8, 24);
  GEO.torHalf = new THREE.TorusGeometry(1, 0.07, 6, 18, Math.PI);
  GEO.dome = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  GEO.cloak = new THREE.CylinderGeometry(0.9, 1.7, 2.6, 22, 1, true, Math.PI * 0.5, Math.PI);
  GEO.ico = new THREE.IcosahedronGeometry(1, 1);
  GEO.blobs = [1, 2.3, 4.1].map((sd) => {
    const g = new THREE.SphereGeometry(1, 24, 16), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = Math.sin(x * 3.1 + sd) * Math.sin(y * 2.7 + sd * 1.7) * Math.sin(z * 3.3 + sd * 0.6);
      const s = 1 + 0.13 * n + 0.05 * Math.sin(5 * y + sd * 3);
      p.setXYZ(i, x * s, y * s, z * s);
    }
    g.computeVertexNormals(); return g;
  });
}

const DEFS = {
  drop: { name: 'Капля-бегунок', hp: 24, speed: 6, radius: 0.38, height: 0.9, melee: 9, score: 10, scale: 1,
    hit: [{ y: 0.5, r: 0.46 }], core: { y: 0.5, r: 0.2 }, radar: '#5fd0ff' },
  elemental: { name: 'Водный элементаль', hp: 75, speed: 2.9, radius: 0.5, height: 2, melee: 14, score: 30, scale: 1,
    hit: [{ y: 0.7, r: 0.55 }, { y: 1.3, r: 0.5 }, { y: 1.78, r: 0.3 }], core: { y: 1.25, r: 0.3 }, radar: '#3a8dff' },
  golem: { name: 'Гидро-голем', hp: 300, speed: 1.8, radius: 0.95, height: 3.4, melee: 28, score: 100, scale: 1,
    hit: [{ y: 0.9, r: 0.95 }, { y: 2, r: 1.1 }, { y: 3.05, r: 0.5 }], core: { y: 2.05, r: 0.5 }, radar: '#18d9b6' },
  boss: { name: 'Повелитель Потока', hp: 1400, speed: 2.1, radius: 1.55, height: 5.6, melee: 40, score: 1000, scale: 1.65,
    hit: [{ y: 0.9 * 1.65, r: 0.95 * 1.65 }, { y: 2 * 1.65, r: 1.1 * 1.65 }, { y: 3.05 * 1.65, r: 0.5 * 1.65 }], core: { y: 2.05 * 1.65, r: 0.55 * 1.65 }, radar: '#ff4de1' },
};
const PAL = {
  drop: { body: 0x4ec3ff, emis: 0x0a6fc0, core: 0xd2fbff, accent: 0x9fe8ff, armor: 0x3a8fb8, trim: 0xbfe8ff, eye: 0xffffff },
  elemental: { body: 0x2f8dff, emis: 0x0a3f99, core: 0xa6fdff, accent: 0x7ff0ff, armor: 0xbfe8ff, trim: 0xe6f8ff, eye: 0xe8ffff },
  golem: { body: 0x1fa89a, emis: 0x0a5a55, core: 0xfff1a0, accent: 0xffa733, armor: 0x2a4a48, trim: 0x9fb7b3, eye: 0xffb24a },
  boss: { body: 0x6a5cff, emis: 0x24137a, core: 0xff59e6, accent: 0xc6b8ff, armor: 0x2a2650, trim: 0xc9bfff, eye: 0xff7cf0 },
};
const KM = {};
function kindMats(kind) {
  if (KM[kind]) return KM[kind];
  const p = PAL[kind];
  return (KM[kind] = {
    armor: new THREE.MeshStandardMaterial({ color: p.armor, metalness: 0.75, roughness: 0.38, envMap: ENV, envMapIntensity: 1 }),
    trim: new THREE.MeshStandardMaterial({ color: p.trim, metalness: 0.9, roughness: 0.25, envMap: ENV, envMapIntensity: 1.1 }),
    glow: new THREE.MeshBasicMaterial({ color: p.accent }),
    crystal: new THREE.MeshStandardMaterial({ color: p.accent, emissive: p.accent, emissiveIntensity: 0.8, transparent: true, opacity: 0.85, roughness: 0.1, metalness: 0.2, envMap: ENV }),
    eye: new THREE.MeshBasicMaterial({ color: p.eye }),
    pupil: new THREE.MeshBasicMaterial({ color: 0x03141f }),
    foam: new THREE.MeshStandardMaterial({ color: 0xeaf8ff, roughness: 0.5, emissive: 0x335566, emissiveIntensity: 0.35 }),
    bubble: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false }),
    halo: new THREE.MeshBasicMaterial({ color: p.core, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }),
  });
}
const WHITE = new THREE.Color(0xffffff);

/* ───────────────────────── Враги ───────────────────────── */
class Enemy {
  constructor(kind, wave) {
    this.kind = kind; this.def = DEFS[kind];
    this.maxHp = Math.round(this.def.hp * (1 + Math.max(0, wave - 1) * 0.1)); this.hp = this.maxHp;
    this.speedMul = 1 + Math.min(0.35, wave * 0.025) + (Math.random() - 0.5) * 0.15;
    this.cls = { drop: 0, elemental: 1, golem: 2, boss: 3 }[kind]; this.agent = new PathAgent(); this.direct = false; this.sees = false; this.losT = Math.random() * 0.2; this.ooze = false;
    this.group = new THREE.Group(); this.root = new THREE.Group(); this.group.add(this.root);
    this.vx = 0; this.vz = 0; this.kbx = 0; this.kbz = 0;
    this.state = 'spawning'; this.stateT = 0; this.t = Math.random() * 10;
    this.attackCd = 1 + Math.random(); this.shootCd = 1.5 + Math.random() * 2; this.windup = 0; this.specialCd = 6;
    this.flash = 0; this.side = Math.random() < 0.5 ? -1 : 1; this.blockT = 0; this.stuckT = 0; this.stuckX = 0; this.stuckZ = 0;
    this.armPose = 0; this.moving = false; this.mv = 0; this.slow = 0;
    this.legs = []; this.knees = []; this.arms = []; this.elbows = []; this.spin = []; this.orbiters = []; this.wob = [];
    const pal = PAL[kind];
    this.m = kindMats(kind);
    this.bodyMat = new THREE.MeshStandardMaterial({ color: pal.body, emissive: pal.emis, emissiveIntensity: 0.55, transparent: true, opacity: 0.74, roughness: 0.06, metalness: 0.1, depthWrite: false, envMap: ENV, envMapIntensity: 1.4 });
    if (kind === 'boss') this.bodyMat.side = THREE.DoubleSide;
    this.coreMat = new THREE.MeshBasicMaterial({ color: pal.core });
    this.baseCore = new THREE.Color(pal.core);
    this.coreMesh = new THREE.Mesh(GEO.sph, this.coreMat);
    if (kind === 'drop') this.buildDrop(); else if (kind === 'elemental') this.buildElemental(); else this.buildGolem(kind === 'boss');
    this.group.userData.enemy = this;
  }
  W(parent, x, y, z, sx, sy = sx, sz = sx, bi = 0) {
    const m = new THREE.Mesh(GEO.blobs[bi % 3], this.bodyMat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.renderOrder = 2; parent.add(m); return m;
  }
  M(parent, geo, mat, x, y, z, sx, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz);
    if (mat.transparent) m.renderOrder = 3; parent.add(m); return m;
  }
  G(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }
  orbiter(r, y, size, s) {
    const m = this.M(this.root, GEO.sph8, this.bodyMat, 0, y, 0, size); m.renderOrder = 2;
    this.orbiters.push({ m, r, s, ph: Math.random() * 6.28, y });
  }
  core(x, y, z, s, haloS) {
    this.coreMesh.scale.setScalar(s); this.coreMesh.position.set(x, y, z); this.root.add(this.coreMesh);
    this.M(this.root, GEO.sph, this.m.halo, x, y, z, haloS);
  }

  /* — Капля-бегунок: каплевидное тело, глазки, псевдоподии, плавники — */
  buildDrop() {
    const r = this.root, m = this.m;
    this.W(r, 0, 0.5, 0, 0.4, 0.46, 0.4, 0);
    this.W(r, 0, 0.34, -0.26, 0.27, 0.24, 0.34, 1);
    this.M(r, GEO.cone, this.bodyMat, 0, 0.4, -0.38, 0.2, 0.62, 0.2, -Math.PI / 2, 0, 0).renderOrder = 2;
    for (const s of [-1, 1]) {
      this.M(r, GEO.sph8, m.eye, s * 0.145, 0.6, 0.31, 0.085, 0.095, 0.05);
      this.M(r, GEO.sph8, m.pupil, s * 0.145, 0.6, 0.355, 0.04, 0.05, 0.03);
      this.M(r, GEO.box, m.armor, s * 0.15, 0.7, 0.33, 0.13, 0.026, 0.05, 0, 0, -s * 0.4);
    }
    this.M(r, GEO.sph8, m.pupil, 0, 0.4, 0.38, 0.11, 0.045, 0.04);
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 0.2 : -0.2, z = i < 2 ? 0.14 : -0.12;
      const leg = this.M(r, GEO.blobs[2], m.foam, x, 0.12, z, 0.1, 0.11, 0.14);
      this.legs.push({ m: leg, x, z, ph: i * 1.7 });
    }
    for (let i = 0; i < 3; i++) this.M(r, GEO.cone, m.foam, 0, 0.8 - i * 0.04, -0.02 - i * 0.14, 0.06, 0.26 - i * 0.04, 0.06, -0.5 - i * 0.2, 0, 0);
    this.core(0, 0.5, 0.04, 0.14, 0.27);
    const ring = this.G(r, 0, 0.5, 0.04); this.M(ring, GEO.tor, m.glow, 0, 0, 0, 0.26).rotation.x = Math.PI / 2; this.spin.push({ m: ring, s: 5 });
    for (const [x, y, z, s] of [[-0.12, 0.35, -0.05, 0.05], [0.14, 0.62, -0.1, 0.04], [0.02, 0.28, 0.12, 0.035]]) this.M(r, GEO.sph8, m.bubble, x, y, z, s);
    this.orbiter(0.5, 0.5, 0.07, 6); this.orbiter(0.45, 0.62, 0.06, -5); this.orbiter(0.55, 0.4, 0.05, 4);
  }

  /* — Водный элементаль: вихревой хвост, торс с рёбрами, кристаллы, руки с когтями — */
  buildElemental() {
    const r = this.root, m = this.m;
    [[0, 0.26, 0, 0.3, 0.26, 0.3], [0, 0.58, 0, 0.4, 0.34, 0.4], [0, 0.92, 0, 0.42, 0.38, 0.38]].forEach((b, i) => {
      const w = this.W(r, b[0], b[1], b[2], b[3], b[4], b[5], i); this.wob.push({ m: w, x: b[0], a: 0.04 + i * 0.015, ph: i * 1.3 });
    });
    for (let i = 0; i < 3; i++) {
      const g = this.G(r, 0, 0.16 + i * 0.3, 0); const t = this.M(g, GEO.tor, m.foam, 0, 0, 0, 0.55 - i * 0.07); t.rotation.x = Math.PI / 2;
      this.spin.push({ m: g, s: (i % 2 ? 1 : -1) * (2.2 + i * 0.7) });
    }
    this.W(r, 0, 1.25, 0, 0.44, 0.5, 0.38, 0);
    for (let i = 0; i < 3; i++) this.M(r, GEO.torHalf, m.trim, 0, 1.1 + i * 0.15, 0.0, 0.44 - Math.abs(i - 1) * 0.04, 0.38, 1, Math.PI / 2, 0, 0);
    for (const s of [-1, 1]) {
      this.W(r, s * 0.5, 1.52, 0, 0.17, 0.15, 0.17, 1);
      for (let j = 0; j < 3; j++) this.M(r, GEO.cone, m.crystal, s * (0.5 + j * 0.05), 1.6, (j - 1) * 0.07, 0.055, 0.22 + j * 0.06, 0.055, 0, 0, -s * (0.2 + j * 0.25));
    }
    this.W(r, 0, 1.8, 0, 0.24, 0.26, 0.24, 2);
    for (const s of [-1, 1]) { this.M(r, GEO.sph8, m.eye, s * 0.09, 1.84, 0.2, 0.052, 0.034, 0.03); this.M(r, GEO.box, m.armor, s * 0.1, 1.89, 0.21, 0.1, 0.02, 0.03, 0, 0, -s * 0.35); }
    this.M(r, GEO.sph8, m.pupil, 0, 1.73, 0.22, 0.07, 0.022, 0.03);
    for (let i = 0; i < 3; i++) this.M(r, GEO.cone, m.foam, 0, 1.98 - i * 0.04, -0.06 - i * 0.07, 0.045, 0.24 - i * 0.04, 0.045, -0.8 - i * 0.25, 0, 0);
    for (let i = 0; i < 4; i++) this.M(r, GEO.cone, m.crystal, 0, 1.0 + i * 0.2, -0.3 - (i % 2) * 0.03, 0.07, 0.3 - i * 0.03, 0.07, -0.7, 0, 0);
    for (const s of [-1, 1]) {
      const a = this.G(r, s * 0.52, 1.5, 0); this.arms.push(a);
      this.W(a, 0, -0.22, 0, 0.12, 0.25, 0.12, 1);
      const el = this.G(a, 0, -0.45, 0); this.elbows.push(el);
      this.W(el, 0, -0.22, 0.04, 0.1, 0.23, 0.1, 2);
      this.W(el, 0, -0.5, 0.08, 0.13, 0.12, 0.13, 0);
      for (let j = -1; j <= 1; j++) this.M(el, GEO.cone, m.crystal, j * 0.055, -0.56, 0.12, 0.025, 0.17, 0.025, 2.2, 0, 0);
    }
    this.core(0, 1.25, 0.2, 0.17, 0.32);
    const rg = this.G(r, 0, 1.25, 0.2); this.M(rg, GEO.tor, m.glow, 0, 0, 0, 0.27).rotation.x = Math.PI / 2; this.spin.push({ m: rg, s: 3 });
    for (let i = 0; i < 4; i++) this.orbiter(0.85, 1.1 + (i % 2) * 0.4, 0.1, 2.2 + i * 0.3);
    for (const [x, y, z] of [[-0.1, 1.15, 0.1], [0.12, 1.35, -0.05], [0.0, 0.8, 0.1]]) this.M(r, GEO.sph8, m.bubble, x, y, z, 0.06);
  }

  /* — Гидро-голем и босс: бронированные ноги, нагрудные пластины, баки, наплечники — */
  buildGolem(boss) {
    const r = this.root, m = this.m;
    for (const s of [-1, 1]) {
      const hip = this.G(r, s * 0.5, 1.45, 0); this.legs.push({ g: hip, ph: s > 0 ? 0 : Math.PI });
      this.W(hip, 0, -0.4, 0, 0.42, 0.55, 0.42, 1);
      this.M(hip, GEO.box, m.armor, 0, -0.35, 0.3, 0.6, 0.55, 0.12);
      const kn = this.G(hip, 0, -0.75, 0); this.knees.push({ g: kn, ph: s > 0 ? 0 : Math.PI });
      this.W(kn, 0, -0.08, 0, 0.3, 0.28, 0.3, 2);
      this.M(kn, GEO.sph8, m.trim, 0, -0.05, 0.28, 0.16);
      this.W(kn, 0, -0.4, 0, 0.34, 0.45, 0.34, 0);
      this.M(kn, GEO.box, m.armor, 0, -0.4, 0.3, 0.46, 0.5, 0.1);
      this.M(kn, GEO.box, m.armor, 0, -0.74, 0.12, 0.58, 0.22, 0.85);
      this.M(kn, GEO.box, m.trim, 0, -0.66, 0.5, 0.5, 0.06, 0.1);
    }
    this.M(r, GEO.box, m.armor, 0, 1.5, 0, 1.25, 0.34, 0.72);
    for (let i = -2; i <= 2; i++) this.M(r, GEO.sph8, m.glow, i * 0.22, 1.5, 0.37, 0.05);
    this.M(r, GEO.box, m.trim, 0, 1.5, 0.37, 0.2, 0.2, 0.04);
    this.W(r, 0, 2.05, 0, 0.95, 0.95, 0.8, 0);
    for (const s of [-1, 1]) this.M(r, GEO.box, m.armor, s * 0.58, 2.2, 0.62, 0.5, 0.72, 0.13, -0.15, -s * 0.3, 0);
    this.M(r, GEO.box, m.armor, 0, 1.68, 0.56, 0.9, 0.28, 0.12);
    for (const x of [-0.25, -0.08, 0.08, 0.25]) this.M(r, GEO.box, m.trim, x, 2.05, 0.76, 0.035, 0.5, 0.035);
    for (let i = 0; i < 4; i++) this.M(r, GEO.sph8, m.trim, ((i % 2) - 0.5) * 1.5, 2.55 - Math.floor(i / 2) * 0.55, 0.62, 0.05);
    // баллон с водой на спине
    this.M(r, GEO.cyl, this.bodyMat, 0, 2.25, -0.86, 0.4, 1.4, 0.4).renderOrder = 2;
    this.M(r, GEO.cyl, m.armor, 0, 3.0, -0.86, 0.46, 0.12, 0.46); this.M(r, GEO.cyl, m.armor, 0, 1.52, -0.86, 0.46, 0.12, 0.46);
    for (const s of [-1, 1]) this.M(r, GEO.cyl, m.trim, s * 0.5, 2.75, -0.62, 0.06, 0.9, 0.06, 0, 0, s * 1.0);
    for (const [x, y, z, sz] of [[-0.1, 2.0, -0.86, 0.07], [0.12, 2.35, -0.8, 0.05], [0, 2.6, -0.9, 0.06]]) this.M(r, GEO.sph8, m.bubble, x, y, z, sz);
    // голова
    this.W(r, 0, 3.12, 0, 0.4, 0.38, 0.4, 2);
    this.M(r, GEO.dome, m.armor, 0, 3.17, 0, 0.46, 0.4, 0.46);
    this.M(r, GEO.box, m.eye, 0, 3.1, 0.4, 0.34, 0.07, 0.05);
    this.M(r, GEO.box, m.armor, 0, 2.93, 0.33, 0.3, 0.1, 0.12);
    this.M(r, GEO.cone, m.armor, 0, 3.5, -0.05, 0.05, 0.36, 0.4, -0.3, 0, 0);
    // руки
    for (const s of [-1, 1]) {
      const a = this.G(r, s * 1.15, 2.55, 0); this.arms.push(a);
      this.M(a, GEO.dome, m.armor, 0, 0.18, 0, 0.62, 0.42, 0.56);
      for (let j = -1; j <= 1; j++) this.M(a, GEO.cone, m.trim, j * 0.26, 0.5, 0, 0.075, 0.34, 0.075, 0, 0, -j * 0.2 * s);
      this.W(a, 0, -0.6, 0, 0.42, 0.62, 0.42, 1);
      const el = this.G(a, 0, -1.15, 0); this.elbows.push(el);
      this.M(el, GEO.box, m.armor, 0, -0.3, 0, 0.56, 0.5, 0.56);
      this.W(el, 0, -0.8, 0.2, 0.6, 0.58, 0.6, 2);
      for (let j = 0; j < 4; j++) this.M(el, GEO.cone, m.trim, (j - 1.5) * 0.2, -0.72, 0.62, 0.065, 0.2, 0.065, Math.PI / 2, 0, 0);
      if (boss && s > 0) {
        this.M(el, GEO.cyl, m.trim, 0, -0.5, 0.75, 0.05, 3.6, 0.05);
        this.M(el, GEO.cone, m.crystal, 0, 1.3, 0.75, 0.08, 0.8, 0.08);
        for (const q of [-1, 1]) { this.M(el, GEO.cone, m.crystal, q * 0.24, 1.1, 0.75, 0.06, 0.6, 0.06, 0, 0, -q * 0.12); this.M(el, GEO.box, m.trim, q * 0.12, 1.1, 0.75, 0.28, 0.05, 0.05); }
      }
    }
    this.core(0, 2.05, 0.6, 0.3, 0.56);
    for (let i = 0; i < 5; i++) this.orbiter(1.5, 1.2 + (i % 3) * 0.8, 0.17, 1.5 + i * 0.2);
    if (boss) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        this.M(r, GEO.cone, m.crystal, Math.cos(a) * 0.38, 3.55, Math.sin(a) * 0.38, 0.12, 0.7 + (i % 2) * 0.25, 0.12);
      }
      const halo = this.G(r, 0, 3.3, -0.55); halo.rotation.x = 0.35; this.spin.push({ m: halo, s: 0.9 });
      this.M(halo, GEO.tor, m.trim, 0, 0, 0, 1.05);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; this.M(halo, GEO.cone, m.crystal, Math.cos(a) * 1.05, 0, Math.sin(a) * 1.05, 0.09, 0.45, 0.09, Math.sin(a) * 1.4, 0, -Math.cos(a) * 1.4); }
      this.M(r, GEO.cloak, this.bodyMat, 0, 1.9, -0.7, 1.05, 1, 0.75).renderOrder = 2;
      for (const s of [-1, 1]) {
        const w = this.G(r, s * 1.15, 3.2, 0); this.M(w, GEO.torFat, this.bodyMat, 0, 0, 0, 0.5).rotation.x = Math.PI / 2; this.spin.push({ m: w, s: -s * 4 });
        const w2 = this.G(r, s * 1.15, 3.35, 0); this.M(w2, GEO.tor, m.foam, 0, 0, 0, 0.38).rotation.x = Math.PI / 2; this.spin.push({ m: w2, s: s * 6 });
      }
      for (let i = 0; i < 5; i++) this.orbiter(2.1, 0.8 + i * 0.5, 0.2, -1.2 - i * 0.15);
    }
  }

  damage(n) { this.hp -= n * MOD.dmg; this.flash = 1; return this.hp <= 0; }
  startDying() { this.state = 'dying'; this.stateT = 0; }

  animate(dt) {
    this.t += dt; this.stateT += dt;
    const t = this.t, k = this.kind, root = this.root;
    this.flash = Math.max(0, this.flash - dt * 6);
    this.bodyMat.emissiveIntensity = 0.55 + this.flash * 2.2 + (this.slow > 0 ? 0.25 : 0);
    this.coreMat.color.copy(this.baseCore).lerp(WHITE, this.flash);
    if (this.windup > 0) { const pulse = 0.5 + 0.5 * Math.sin(t * 30); this.coreMat.color.setRGB(1, 0.35 + pulse * 0.3, 0.1); }
    this.mv += ((this.moving ? 1 : 0) - this.mv) * Math.min(1, dt * 8);
    let sx = 1, sy = 1;
    if (this.state === 'spawning') {
      const p = Math.min(1, this.stateT / 0.9); sy = 0.05 + 0.95 * p; sx = 1.3 - 0.3 * p; this.bodyMat.opacity = 0.3 + 0.44 * p; if (p >= 1) this.state = 'alive';
    } else if (this.state === 'dying') {
      const p = Math.min(1, this.stateT / 0.35); sy = 1 - p * 0.95; sx = 1 + p * 0.7; this.bodyMat.opacity = 0.74 * (1 - p); this.coreMat.color.multiplyScalar(1 - p);
    }
    const bob = k === 'drop' ? 0 : Math.sin(t * 2.4) * 0.07;
    if (k === 'drop') {
      const sq = Math.sin(t * (this.moving ? 14 : 4));
      root.scale.set(sx * (1 - 0.1 * sq), sy * (1 + 0.14 * sq), sx * (1 - 0.1 * sq));
    } else {
      const base = k === 'boss' ? this.def.scale : 1;
      root.scale.set(sx * base, sy * base * (1 + Math.sin(t * 2) * 0.015), sx * base);
    }
    root.position.y = bob + (k === 'elemental' ? 0.12 : 0);
    const pose = this.armPose, mv = this.mv;
    for (const l of this.legs) {
      if (l.m) { l.m.position.set(l.x, 0.12 + Math.max(0, Math.sin(t * 14 + l.ph)) * 0.12 * mv, l.z + Math.cos(t * 14 + l.ph) * 0.1 * mv); }
      else l.g.rotation.x = Math.sin(t * 3.2 + l.ph) * 0.5 * mv;
    }
    for (const kn of this.knees) kn.g.rotation.x = Math.max(0, Math.sin(t * 3.2 + kn.ph + 1.2)) * 0.8 * mv;
    this.arms.forEach((a, i) => {
      const dir = i === 0 ? 1 : -1;
      if (k === 'elemental') {
        a.rotation.x = -pose * 1.4 + Math.sin(t * 3 + i * 2) * 0.25 * (1 - pose);
        a.rotation.z = dir * (0.2 + Math.sin(t * 2 + i) * 0.1);
        this.elbows[i].rotation.x = -0.4 - pose * 0.9;
      } else {
        const swing = this.moving ? Math.sin(t * 3.2 + i * Math.PI) * 0.45 : Math.sin(t * 1.5 + i) * 0.08;
        a.rotation.x = swing * (1 - pose) - pose * 2.6; a.rotation.z = dir * 0.12;
        this.elbows[i].rotation.x = -0.3 - pose * 0.5;
      }
    });
    for (const s of this.spin) s.m.rotation.y += dt * s.s;
    for (const w of this.wob) w.m.position.x = w.x + Math.sin(t * 2.4 + w.ph) * w.a;
    for (const o of this.orbiters) {
      const a = o.ph + t * o.s;
      o.m.position.set(Math.cos(a) * o.r, o.y + Math.sin(a * 1.7) * 0.1, Math.sin(a) * o.r);
    }
  }
  dispose() { this.bodyMat.dispose(); this.coreMat.dispose(); }
}

/* ───────────────────────── Оружие: характеристики ───────────────────────── */
const WEAPONS = [
  { id: 'arc', name: 'Электроразрядник', short: 'ARC', mag: 36, res: 180, max: 360, rate: 0.09, auto: true, dmg: 14, reload: 1.35, color: 0x9ff3ff, kick: 0.5, pitch: 0.0025, view: [0.2, -0.19, -0.42, 0.7] },
  { id: 'shotgun', name: 'Дробовик «Шквал»', short: 'SHOT', mag: 8, res: 40, max: 96, rate: 0.82, auto: false, dmg: 11, pellets: 11, spread: 0.07, reload: 2.1, color: 0xffc36a, kick: 1.6, pitch: 0.035, view: [0.21, -0.2, -0.5, 0.72] },
  { id: 'rail', name: 'Рельсотрон «Гаусс»', short: 'RAIL', mag: 5, res: 15, max: 40, rate: 1.05, auto: false, dmg: 240, reload: 2.6, color: 0xb4e8ff, kick: 1.5, pitch: 0.045, view: [0.2, -0.2, -0.5, 0.6] },
  { id: 'rocket', name: 'Ракетомёт «Цунами»', short: 'ROCKET', mag: 3, res: 12, max: 30, rate: 0.9, auto: false, dmg: 95, splash: 5.2, splashDmg: 130, reload: 2.5, color: 0xffa040, kick: 2, pitch: 0.04, view: [0.24, -0.22, -0.5, 0.65] },
  { id: 'mini', name: 'Миниган «Ураган»', short: 'MINI', mag: 120, res: 360, max: 900, rate: 0.05, auto: true, dmg: 8, spread: 0.032, reload: 3.2, color: 0xffd27a, kick: 0.35, pitch: 0.0016, view: [0.24, -0.23, -0.55, 0.62] },
  { id: 'tesla', name: 'Тесла-пушка «Гроза»', short: 'TESLA', mag: 20, res: 80, max: 200, rate: 0.3, auto: true, dmg: 32, chain: 4, reload: 1.8, color: 0xc9b6ff, kick: 0.7, pitch: 0.006, view: [0.2, -0.2, -0.48, 0.75] },
  { id: 'plasma', name: 'Плазмомёт «Вихрь»', short: 'PLASMA', mag: 26, res: 130, max: 260, rate: 0.13, auto: true, dmg: 24, splash: 2.4, splashDmg: 22, reload: 1.9, color: 0x7dffb0, kick: 0.6, pitch: 0.004, view: [0.2, -0.2, -0.45, 0.72] },
];

/* ───────────────────────── Оружие: модели от первого лица ───────────────────────── */
const WM = {};
let FLASH_TEX = null;
function initWeaponAssets(env) {
  const S = (o) => new THREE.MeshStandardMaterial(Object.assign({ envMap: env, envMapIntensity: 1 }, o));
  WM.metal = S({ color: 0x33444d, metalness: 0.75, roughness: 0.35 });
  WM.dark = S({ color: 0x151c20, metalness: 0.6, roughness: 0.5 });
  WM.white = S({ color: 0xdfe9ec, metalness: 0.2, roughness: 0.45 });
  WM.orange = S({ color: 0xc9a227, emissive: 0xff9d00, emissiveIntensity: 0.5 });
  WM.copper = S({ color: 0xb87333, metalness: 0.9, roughness: 0.3 });
  WM.brass = S({ color: 0xd8b04a, metalness: 0.85, roughness: 0.3 });
  WM.rubber = S({ color: 0x15191c, metalness: 0.1, roughness: 0.9 });
  WM.olive = S({ color: 0x55604a, metalness: 0.5, roughness: 0.5 });
  WM.red = S({ color: 0xb83a2e, metalness: 0.4, roughness: 0.5 });
  WM.yellow = S({ color: 0xe0b020, metalness: 0.3, roughness: 0.6 });
  WM.cyanG = S({ color: 0x66e0ff, emissive: 0x1aa3d6, emissiveIntensity: 0.9, transparent: true, opacity: 0.85 });
  WM.cyan = new THREE.MeshBasicMaterial({ color: 0x9ff3ff });
  WM.blueTank = S({ color: 0x66c8ff, emissive: 0x1a7ad6, emissiveIntensity: 0.8, transparent: true, opacity: 0.8 });
  WM.greenG = S({ color: 0x66ffa8, emissive: 0x16c060, emissiveIntensity: 1.0, transparent: true, opacity: 0.85 });
  WM.green = new THREE.MeshBasicMaterial({ color: 0x9bffc4 });
  WM.purpleG = S({ color: 0xb898ff, emissive: 0x7a4cff, emissiveIntensity: 1.0 });
  WM.purple = new THREE.MeshBasicMaterial({ color: 0xe4d8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  WM.glass = S({ color: 0xbfeaff, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.32 });
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  FLASH_TEX = new THREE.CanvasTexture(c);
}

function makeWeaponModel(id, color) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, parent = g) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  };
  const box = (w, h, d, mat, x, y, z, rx, ry, rz, p) => add(GEO.box, mat, x, y, z, w, h, d, rx, ry, rz, p);
  const cyl = (r, len, mat, x, y, z, axis = 'z', p) => add(GEO.cyl, mat, x, y, z, r, len, r, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0, p);
  const sph = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1, p) => add(GEO.sph8, mat, x, y, z, r * sx, r * sy, r * sz, 0, 0, 0, p);
  const tor = (r, mat, x, y, z, p, fat) => add(fat ? GEO.torFat : GEO.tor, mat, x, y, z, r, r, r, 0, 0, 0, p);
  const cone = (r, len, mat, x, y, z, rx = 0, p) => add(GEO.cone, mat, x, y, z, r, len, r, rx, 0, 0, p);
  const A = { coils: [], arcs: [] };
  let tip = new THREE.Vector3(0, 0.01, -0.65);
  const M = WM;

  if (id === 'arc') {
    box(0.1, 0.11, 0.46, M.metal, 0, 0, 0); box(0.06, 0.04, 0.3, M.white, 0, 0.075, 0.02);
    cyl(0.024, 0.42, M.metal, 0, 0.01, -0.4); cyl(0.032, 0.06, M.dark, 0, 0.01, -0.62);
    for (let i = 0; i < 4; i++) A.coils.push(tor(0.05, M.orange, 0, 0.01, -0.27 - i * 0.1, g));
    sph(0.03, M.cyan, 0, 0.01, -0.64); box(0.06, 0.17, 0.07, M.metal, 0, -0.13, 0.14, 0.25);
    cyl(0.04, 0.24, M.cyanG, 0.075, 0, -0.02); box(0.04, 0.03, 0.1, M.dark, -0.06, 0.03, 0.1);
    tip.set(0, 0.01, -0.67);
  } else if (id === 'shotgun') {
    box(0.1, 0.13, 0.42, M.metal, 0, 0, 0.02);
    for (const s of [-1, 1]) { cyl(0.032, 0.8, M.dark, s * 0.034, 0.045, -0.5); cyl(0.04, 0.05, M.metal, s * 0.034, 0.045, -0.88); box(0.004, 0.03, 0.3, M.cyan, s * 0.052, 0.01, 0.0); }
    box(0.02, 0.012, 0.8, M.brass, 0, 0.088, -0.5);
    A.pump = new THREE.Group(); A.pump.position.set(0, -0.02, -0.45); g.add(A.pump);
    box(0.135, 0.085, 0.3, M.white, 0, 0, 0, 0, 0, 0, A.pump);
    for (let i = 0; i < 4; i++) box(0.14, 0.012, 0.012, M.dark, 0, 0, -0.1 + i * 0.065, 0, 0, 0, A.pump);
    box(0.07, 0.15, 0.34, M.rubber, 0, -0.04, 0.38, -0.08); box(0.085, 0.17, 0.03, M.dark, 0, -0.05, 0.56, -0.08);
    box(0.055, 0.16, 0.07, M.metal, 0, -0.14, 0.17, 0.3);
    box(0.03, 0.1, 0.2, M.dark, -0.07, 0, 0.08);
    for (let i = 0; i < 4; i++) { cyl(0.013, 0.055, M.red, -0.09, 0.03 - i * 0.025, 0.02 + (i % 2) * 0.1, 'x'); }
    tor(0.07, M.orange, 0, 0.045, -0.3, g).scale.set(0.07, 0.04, 0.07);
    tip.set(0, 0.045, -0.92);
  } else if (id === 'rail') {
    box(0.09, 0.12, 0.55, M.metal, 0, 0, 0.05);
    for (const s of [-1, 1]) box(0.025, 0.045, 1.05, M.dark, s * 0.045, 0.03, -0.55);
    box(0.022, 0.022, 1.0, M.cyan, 0, 0.03, -0.55);
    for (let i = 0; i < 6; i++) A.coils.push(tor(0.068, M.cyanG, 0, 0.03, -0.22 - i * 0.15, g, true));
    cyl(0.05, 0.07, M.metal, 0, 0.03, -1.08);
    cyl(0.03, 0.24, M.dark, 0, 0.14, 0.0); sph(0.034, M.cyan, 0, 0.14, -0.13, 1, 1, 0.4); sph(0.034, M.cyan, 0, 0.14, 0.13, 1, 1, 0.4); box(0.03, 0.05, 0.1, M.metal, 0, 0.1, 0.0);
    for (const s of [-1, 1]) cyl(0.035, 0.3, M.cyanG, s * 0.085, -0.005, 0.12);
    box(0.06, 0.14, 0.3, M.rubber, 0, -0.03, 0.45); box(0.055, 0.16, 0.07, M.metal, 0, -0.14, 0.2, 0.3);
    for (let i = 0; i < 4; i++) box(0.1, 0.01, 0.03, M.dark, 0, 0.065, 0.2 + i * 0.05);
    tip.set(0, 0.03, -1.12);
  } else if (id === 'rocket') {
    cyl(0.085, 0.95, M.olive, 0, 0, -0.2);
    add(GEO.cyl, M.dark, 0, 0, 0.36, 0.12, 0.2, 0.12, Math.PI / 2, 0, 0);
    cyl(0.1, 0.07, M.metal, 0, 0, -0.62); cyl(0.1, 0.06, M.metal, 0, 0, 0.1);
    cyl(0.088, 0.03, M.yellow, 0, 0, -0.5); cyl(0.088, 0.03, M.yellow, 0, 0, -0.42);
    cyl(0.076, 0.02, M.dark, 0, 0, -0.69);
    A.nose = cone(0.07, 0.2, M.orange, 0, 0, -0.66, -Math.PI / 2);
    for (const s of [-1, 1]) { A.tank = cyl(0.05, 0.46, M.blueTank, s * 0.125, -0.025, -0.05); cyl(0.054, 0.04, M.metal, s * 0.125, -0.025, -0.26); cyl(0.054, 0.04, M.metal, s * 0.125, -0.025, 0.16); }
    box(0.02, 0.06, 0.12, M.dark, 0, 0.125, -0.25); box(0.01, 0.045, 0.01, M.red, 0, 0.17, -0.3);
    box(0.05, 0.16, 0.06, M.dark, 0, -0.14, -0.42, 0.1); box(0.055, 0.15, 0.07, M.metal, 0, -0.14, 0.1, 0.3);
    box(0.1, 0.05, 0.2, M.rubber, 0, -0.07, 0.5);
    for (const s of [-1, 1]) cyl(0.02, 0.2, M.metal, s * 0.06, 0.05, 0.42);
    tip.set(0, 0, -0.8);
  } else if (id === 'mini') {
    cyl(0.09, 0.38, M.dark, 0, 0, 0.1); cyl(0.1, 0.05, M.metal, 0, 0, -0.1); cyl(0.1, 0.05, M.metal, 0, 0, 0.28);
    box(0.1, 0.06, 0.24, M.metal, 0, 0.08, 0.15);
    A.spin = new THREE.Group(); A.spin.position.set(0, 0, -0.45); g.add(A.spin);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; cyl(0.019, 0.78, M.dark, Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0, 'z', A.spin); cyl(0.024, 0.04, M.metal, Math.cos(a) * 0.052, Math.sin(a) * 0.052, -0.38, 'z', A.spin); }
    cyl(0.078, 0.025, M.metal, 0, 0, 0.3, 'z', A.spin); cyl(0.078, 0.025, M.metal, 0, 0, -0.05, 'z', A.spin); cyl(0.078, 0.025, M.metal, 0, 0, -0.3, 'z', A.spin);
    cyl(0.02, 0.03, M.orange, 0, 0, 0.0, 'z', A.spin);
    box(0.13, 0.15, 0.22, M.olive, 0.15, -0.15, 0.15);
    for (let i = 0; i < 7; i++) { const t = i / 6; box(0.03, 0.03, 0.05, M.brass, 0.12 - t * 0.12, -0.1 + t * 0.06 - Math.sin(t * 3.14) * 0.03, 0.12 + t * 0.0 - t * 0.02, 0, 0, 0.4 - t * 0.6); }
    for (const s of [-1, 1]) box(0.015, 0.09, 0.015, M.metal, s * 0.03, 0.14, 0.05);
    box(0.02, 0.02, 0.28, M.metal, 0, 0.19, 0.1);
    box(0.05, 0.15, 0.06, M.rubber, 0, -0.14, 0.22, 0.2); box(0.05, 0.12, 0.05, M.rubber, 0, -0.12, -0.0, -0.1);
    tip.set(0, 0, -0.86);
  } else if (id === 'tesla') {
    box(0.09, 0.11, 0.42, M.dark, 0, 0, 0.14); box(0.12, 0.14, 0.2, M.metal, 0, 0.01, 0.38);
    for (let i = 0; i < 4; i++) box(0.125, 0.012, 0.02, M.green, 0, 0.05 - i * 0.025, 0.4);
    cyl(0.04, 0.62, M.dark, 0, 0.02, -0.28);
    for (let i = 0; i < 8; i++) A.coils.push(tor(0.075 - i * 0.004, M.copper, 0, 0.02, -0.08 - i * 0.075, g, true));
    A.ball = sph(0.05, M.purple, 0, 0.02, -0.66); A.halo = sph(0.1, M.purple, 0, 0.02, -0.66); A.halo.material = M.purple.clone(); A.halo.material.opacity = 0.35;
    for (const s of [-1, 1]) { box(0.014, 0.014, 0.62, M.metal, s * 0.085, 0.0, -0.4, 0, -s * 0.1, 0); sph(0.02, M.purpleG, s * 0.1, 0, -0.7); }
    for (let i = 0; i < 4; i++) { const a = new THREE.Mesh(GEO.box, M.purple); a.scale.set(0.006, 0.006, 0.1); g.add(a); A.arcs.push(a); }
    box(0.055, 0.15, 0.07, M.rubber, 0, -0.13, 0.18, 0.3);
    cyl(0.03, 0.1, M.purpleG, 0, 0.09, 0.14, 'y');
    tip.set(0, 0.02, -0.68);
  } else if (id === 'plasma') {
    sph(1, M.white, 0, 0, 0.05, 0.085, 0.1, 0.33); box(0.09, 0.07, 0.3, M.metal, 0, -0.04, -0.1);
    for (let i = 0; i < 3; i++) A.coils.push(tor(0.062 - i * 0.008, M.greenG, 0, 0.0, -0.3 - i * 0.1, g, true));
    cyl(0.035, 0.3, M.dark, 0, 0, -0.48); cyl(0.045, 0.04, M.metal, 0, 0, -0.64);
    sph(0.088, M.glass, 0, 0.09, -0.04);
    A.core = add(GEO.ico, M.greenG, 0, 0.09, -0.04, 0.05, 0.05, 0.05);
    A.core2 = tor(0.075, M.green, 0, 0.09, -0.04, g); A.core2.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) box(0.012, 0.055, 0.1, M.dark, 0, 0.145, 0.02 + i * 0.11);
    cyl(0.03, 0.24, M.greenG, 0, -0.085, -0.22);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(0.006, 0.03, 0.07, M.dark, s * 0.088, 0.0, -0.02 + i * 0.09);
    box(0.055, 0.16, 0.07, M.rubber, 0, -0.14, 0.2, 0.3);
    tip.set(0, 0, -0.68);
  }
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: FLASH_TEX, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  flash.position.copy(tip); flash.scale.setScalar(0.01); g.add(flash);
  g.visible = false;
  return { group: g, tip, flash, anim: A, id };
}

function updateWeaponModel(w, dt, c) {
  const A = w.anim, t = c.t, fk = Math.max(0, 1 - c.since / 0.25);
  switch (w.id) {
    case 'arc': A.coils.forEach((m, i) => { m.material.emissiveIntensity = 0.5 + fk * 2.5 * (1 - i * 0.15) + Math.sin(t * 6 + i) * 0.15; }); break;
    case 'shotgun': if (A.pump) A.pump.position.z = -0.45 + 0.14 * Math.sin(Math.PI * clamp((c.since - 0.22) / 0.4, 0, 1)); break;
    case 'rail': A.coils.forEach((m, i) => { const k = clamp(1 - (c.since * 2.2 - i * 0.12), 0, 1); m.material = k > 0.02 ? WM.cyan : WM.cyanG; m.scale.setScalar(0.068 * (1 + k * 0.25)); }); break;
    case 'rocket': if (A.nose) A.nose.visible = c.loaded; break;
    case 'mini': if (A.spin) A.spin.rotation.z += dt * c.spin * 34; break;
    case 'tesla':
      A.coils.forEach((m, i) => { m.material.emissive = m.material.emissive || new THREE.Color(); });
      if (A.halo) A.halo.scale.setScalar(0.1 * (1 + 0.25 * Math.sin(t * 25) + fk * 0.8));
      A.arcs.forEach((a, i) => {
        const s = i % 2 ? 1 : -1, y0 = (Math.random() - 0.5) * 0.04;
        a.position.set(s * 0.045 + (Math.random() - 0.5) * 0.02, 0.02 + y0, -0.69 + (Math.random() - 0.5) * 0.03);
        a.rotation.set((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, Math.random() * 3); a.scale.z = 0.05 + Math.random() * 0.08; a.visible = Math.random() < 0.7 + fk * 0.3;
      });
      break;
    case 'plasma':
      if (A.core) { A.core.rotation.x += dt * 3; A.core.rotation.y += dt * 4.2; A.core.scale.setScalar(0.05 * (1 + Math.sin(t * 9) * 0.12 + fk * 0.5)); }
      if (A.core2) { A.core2.rotation.y += dt * 5; A.core2.rotation.x += dt * 2; }
      A.coils.forEach((m, i) => { m.material.emissiveIntensity = 1 + fk * 2 + Math.sin(t * 8 - i) * 0.3; });
      break;
  }
  // вспышка у дула
  const fl = w.flash;
  if (c.flashT > 0) { const s = 0.18 + Math.random() * 0.2; fl.scale.setScalar(s * (w.id === 'shotgun' || w.id === 'rocket' ? 1.8 : w.id === 'rail' ? 1.5 : 1)); fl.material.rotation = Math.random() * 6; } else fl.scale.setScalar(0.0001);
}

/* ───────────────────────── Игра ───────────────────────── */
const BEAMGEO = (() => { const g = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); g.rotateX(Math.PI / 2); return g; })();

class Game {
  constructor() {
    this.phase = 'menu';
    this.touchMode = !!(window.matchMedia && matchMedia('(pointer:coarse)').matches && 'ontouchstart' in window);
    this.container = $('gl'); this.radar = $('radar');
    this.sfx = new Sfx();

    const rd = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    rd.setPixelRatio(Math.min(2, window.devicePixelRatio));
    rd.shadowMap.enabled = true; rd.shadowMap.type = THREE.PCFSoftShadowMap;
    rd.toneMapping = THREE.ACESFilmicToneMapping; rd.toneMappingExposure = 1.1;
    rd.autoClear = false;
    rd.domElement.style.touchAction = 'none';
    this.container.appendChild(rd.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdfe9ec);
    this.scene.fog = new THREE.Fog(0xdfe9ec, 70, 240);
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.15, 620);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // окружение для отражений
    const pm = new THREE.PMREMGenerator(rd), es = new THREE.Scene(); es.add(makeSky(60));
    this.env = pm.fromScene(es, 0.02, 0.1, 200).texture;
    initGeo(this.env); initWeaponAssets(this.env);
    this.scene.add(makeSky(480));
    this.world = buildWorld(this.scene, this.env);
    this.nav = new Nav(this.world.col.boxes, -MAPX + 1, MAPX - 1, MAPZN + 1, MAPZP - 1); this.pg = 0;
    this.memes = new Memes(this, WEAPONS);

    // свет
    this.sun = new THREE.DirectionalLight(0xfff5d6, 2.3);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 180 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.normalBias = 0.04; this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight(0xe6f2ff, 0xded1bd, 1.5));
    this.flashLight = new THREE.PointLight(0x9fe8ff, 0, 18, 2); this.scene.add(this.flashLight);

    this.water = new Particles(this.scene, 2400, false);
    this.sparks = new Particles(this.scene, 1800, true);

    // оружие
    this.wScene = new THREE.Scene(); this.wCamera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.holder = new THREE.Group(); this.wCamera.add(this.holder); this.wScene.add(this.wCamera);
    this.wScene.add(new THREE.AmbientLight(0xffffff, 1.3));
    const dl = new THREE.DirectionalLight(0xfff2d6, 2.6); dl.position.set(1, 2, 1); this.wScene.add(dl);
    this.models = WEAPONS.map((w) => { const m = makeWeaponModel(w.id, w.color); this.holder.add(m.group); return m; });
    this.ws = WEAPONS.map((w) => ({ mag: w.mag, res: w.res }));

    // состояние
    this.p = { x: 0, y: 0, z: 12, vx: 0, vz: 0, vy: 0, grounded: true };
    this.yaw = 0; this.pitch = 0.05; this.hp = 100; this.maxHp = 100;
    this.bobT = 0; this.stepT = 0; this.shake = 0;
    this.cur = 0; this.prevW = 1; this.pending = null; this.drop = 0; this.fireCd = 0; this.reloadT = 0; this.sinceFire = 9; this.flashT = 0; this.kick = 0; this.spin = 0; this.clickQ = false; this.swayX = 0; this.swayY = 0;
    this.shockT = 0;
    this.keys = new Set(); this.mouseDown = false; this.touchFire = false; this.jumpQueued = false; this.lockOk = false; this.noLock = false;
    this.stick = { id: -1, ox: 0, oy: 0, dx: 0, dy: 0 }; this.look = { id: -1, x: 0, y: 0 };
    this.enemies = []; this.projectiles = []; this.pbolts = []; this.pickups = []; this.effects = []; this.beams = []; this.beamMats = new Map();
    this.projGeo = new THREE.SphereGeometry(0.2, 10, 8); this.projMat = new THREE.MeshBasicMaterial({ color: 0x8be8ff });
    this.pickGeo = new THREE.OctahedronGeometry(0.3, 0);
    this.wave = 0; this.score = 0; this.kills = 0; this.queue = []; this.waveState = 'idle'; this.waveTimer = 0; this.spawnTimer = 0;
    this.best = 0; try { this.best = Number(localStorage.getItem(BEST_KEY) || 0); } catch (e) { /* ignore */ }
    this.hitT = 0; this.last = 0; this.time = 0; this.waterAcc = 0; this.hudAcc = 0; this.radarAcc = 0; this.shadowAcc = 0;

    this.buildSlots(); this.resize(); this.bind();
    this.resetPlayer(); this.updateWeaponView(0);
    $('bestMenu').textContent = this.best ? 'Рекорд: ' + this.best : '';
    if (this.touchMode) $('touch').classList.remove('off');
    requestAnimationFrame(this.loop);
  }

  /* ── интерфейс ── */
  buildSlots() {
    const box = $('slots'); this.slotEls = [];
    WEAPONS.forEach((w, i) => {
      const d = document.createElement('div'); d.className = 'slot';
      d.style.setProperty('--wc', '#' + w.color.toString(16).padStart(6, '0'));
      d.innerHTML = '<b>' + (i + 1) + '</b><span>' + w.short + '</span><i></i>';
      d.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (this.phase === 'playing') this.selectWeapon(i); });
      d.style.pointerEvents = 'auto'; box.appendChild(d); this.slotEls.push(d);
    });
  }
  setText(id, v) { const el = $(id); if (el._v !== v) { el._v = v; el.textContent = v; } }
  updateHud() {
    const W = WEAPONS[this.cur], S = this.ws[this.cur];
    this.setText('hpnum', Math.ceil(this.hp));
    const hf = $('hpfill'); hf.style.width = (this.hp / this.maxHp) * 100 + '%'; hf.classList.toggle('low', this.hp < 30);
    $('low').classList.toggle('on', this.hp < 30 && this.phase === 'playing');
    this.setText('wave', this.wave); this.setText('score', this.score); this.setText('kills', this.kills);
    const alive = this.enemies.filter((e) => e.state !== 'dying').length;
    this.setText('rem', this.queue.length + alive);
    this.setText('wname', W.name); this.setText('mag', S.mag); this.setText('res', '/ ' + S.res);
    $('wbox').style.setProperty('--wc', '#' + W.color.toString(16).padStart(6, '0'));
    this.setText('reload', this.reloadT > 0 ? 'ПЕРЕЗАРЯДКА' : S.mag === 0 && S.res === 0 ? 'НЕТ ПАТРОНОВ' : '');
    this.slotEls.forEach((el, i) => {
      el.classList.toggle('on', i === (this.pending ?? this.cur));
      const st = this.ws[i]; el.classList.toggle('empty', st.mag + st.res === 0);
      el.lastChild.textContent = st.mag + st.res;
    });
    const sf = $('shockfill'); const f = clamp(1 - this.shockT / SHOCK_CD, 0, 1); sf.style.width = f * 100 + '%'; sf.classList.toggle('rdy', f >= 1);
    const boss = this.enemies.find((e) => e.kind === 'boss' && e.state !== 'dying');
    $('bossbar').classList.toggle('off', !boss);
    if (boss) { this.setText('bossname', boss.def.name.toUpperCase()); $('bossfill').style.width = (Math.max(0, boss.hp) / boss.maxHp) * 100 + '%'; }
  }
  showBanner(text, sub) {
    const b = $('banner'); $('bt').textContent = text; $('bs').textContent = sub;
    b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  }
  say(text) { const el = $('pmsg'); el.textContent = text; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  markHit(kill) {
    const h = $('hitm'); h.classList.remove('on', 'kill'); void h.offsetWidth; h.classList.add('on'); if (kill) h.classList.add('kill'); this.hitT = 0.1;
  }

  /* ── ввод ── */
  bind() {
    const cv = this.renderer.domElement;
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; if (this.phase === 'playing' && !this.touchMode) this.pause(); });
    document.addEventListener('pointerlockchange', () => {
      this.lockOk = document.pointerLockElement === cv;
      if (this.lockOk) this.noLock = false;
      if (!this.lockOk && this.phase === 'playing' && !this.noLock) this.pause();
    });
    document.addEventListener('pointerlockerror', () => { this.noLock = true; });
    window.addEventListener('mousemove', (e) => {
      if (this.phase !== 'playing') return;
      if (this.lockOk || (this.noLock && (e.buttons & 3))) {
        const s = 0.0022; this.yaw -= e.movementX * s; this.pitch = clamp(this.pitch - e.movementY * s, -1.5, 1.5);
      }
    });
    cv.addEventListener('mousedown', (e) => {
      if (this.phase !== 'playing') return;
      this.sfx.init(); if (!this.lockOk && !this.touchMode) this.requestLock();
      if (e.button === 0) { this.mouseDown = true; this.clickQ = true; }
      if (e.button === 2) this.shockwave();
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseDown = false; });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (this.phase === 'playing') this.cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });
    cv.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
    cv.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
    cv.addEventListener('touchend', (e) => this.onTouchEnd(e), { passive: false });
    cv.addEventListener('touchcancel', (e) => this.onTouchEnd(e), { passive: false });
    const hold = (id, on, off) => {
      const el = $(id);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.sfx.init(); on(); }, { passive: false });
      el.addEventListener('touchend', (e) => { e.preventDefault(); e.stopPropagation(); if (off) off(); }, { passive: false });
    };
    hold('tbFire', () => { this.touchFire = true; this.clickQ = true; }, () => { this.touchFire = false; });
    hold('tbJump', () => { this.jumpQueued = true; });
    hold('tbShock', () => this.shockwave());
    hold('tbPetro', () => this.memes.callPetrovich());
    hold('tbReload', () => this.startReload());
    hold('tbNext', () => this.cycleWeapon(1));
    $('btnStart').addEventListener('click', () => this.start());
    $('btnAgain').addEventListener('click', () => this.start());
    $('btnResume').addEventListener('click', () => this.resume());
  }
  onKeyDown(e) {
    if (e.repeat) return;
    this.keys.add(e.code);
    if (this.phase === 'playing') {
      if (e.code === 'Space') this.jumpQueued = true;
      if (e.code === 'KeyR') this.startReload();
      if (e.code === 'KeyE') this.shockwave();
      if (e.code === 'KeyF') this.memes.callPetrovich();
      if (e.code === 'KeyQ') this.selectWeapon(this.prevW);
      if (e.code.startsWith('Digit')) { const n = Number(e.code.slice(5)) - 1; if (n >= 0 && n < WEAPONS.length) this.selectWeapon(n); }
      if (e.code === 'Escape' || e.code === 'KeyP') this.pause();
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    } else if (this.phase === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) this.resume();
  }
  onTouchStart(e) {
    e.preventDefault(); this.sfx.init();
    for (const t of Array.from(e.changedTouches)) {
      if (t.clientX < window.innerWidth * 0.42 && this.stick.id < 0) this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, dx: 0, dy: 0 };
      else if (this.look.id < 0) this.look = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
  }
  onTouchMove(e) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stick.id) { this.stick.dx = clamp((t.clientX - this.stick.ox) / 55, -1, 1); this.stick.dy = clamp((t.clientY - this.stick.oy) / 55, -1, 1); }
      else if (t.identifier === this.look.id) {
        this.yaw -= (t.clientX - this.look.x) * 0.0055; this.pitch = clamp(this.pitch - (t.clientY - this.look.y) * 0.0055, -1.5, 1.5);
        this.look.x = t.clientX; this.look.y = t.clientY;
      }
    }
  }
  onTouchEnd(e) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stick.id) this.stick = { id: -1, ox: 0, oy: 0, dx: 0, dy: 0 };
      if (t.identifier === this.look.id) this.look.id = -1;
    }
  }
  requestLock() {
    if (this.touchMode) return;
    try { const r = this.renderer.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => { this.noLock = true; }); } catch (e) { this.noLock = true; }
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.wCamera.aspect = w / h; this.wCamera.updateProjectionMatrix();
    const scale = (h * this.renderer.getPixelRatio()) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.water.material.uniforms.uScale.value = scale; this.sparks.material.uniforms.uScale.value = scale;
  }

  /* ── фазы игры ── */
  start() {
    this.sfx.init(); this.reset(); this.phase = 'playing';
    for (const id of ['menu', 'pause', 'dead']) $(id).classList.add('off');
    $('hud').classList.remove('off'); this.requestLock(); this.beginWave(1);
  }
  resume() { if (this.phase !== 'paused') return; this.sfx.init(); this.phase = 'playing'; $('pause').classList.add('off'); this.requestLock(); }
  pause() {
    if (this.phase !== 'playing') return;
    this.phase = 'paused'; this.mouseDown = false; this.touchFire = false; this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
    $('pause').classList.remove('off');
  }
  resetPlayer() {
    this.p = { x: 0, y: 0, z: 12, vx: 0, vz: 0, vy: 0, grounded: true };
    this.p.y = this.world.col.groundAt(0, 12, 2);
    this.yaw = 0; this.pitch = 0.08;
  }
  reset() {
    for (const e of this.enemies) { this.scene.remove(e.group); e.dispose(); }
    this.enemies = [];
    for (const pr of this.projectiles) this.scene.remove(pr.mesh); this.projectiles = [];
    for (const pr of this.pbolts) this.scene.remove(pr.mesh); this.pbolts = [];
    for (const pk of this.pickups) this.scene.remove(pk.mesh); this.pickups = [];
    for (const b of this.beams) this.scene.remove(b.m); this.beams = [];
    this.effects = [];
    this.memes.reset();
    this.resetPlayer(); this.hp = this.maxHp = 100;
    this.ws = WEAPONS.map((w) => ({ mag: w.mag, res: w.res }));
    this.cur = 0; this.pending = null; this.drop = 0; this.fireCd = 0; this.reloadT = 0; this.spin = 0;
    this.shockT = 3; this.wave = 0; this.score = 0; this.kills = 0; this.queue = []; this.waveState = 'idle'; this.shake = 0;
    document.getElementById('hud').classList.remove('off');
  }
  beginWave(n) {
    this.wave = n;
    const q = [];
    const drops = Math.min(30, 5 + n * 2), elems = n >= 2 ? Math.min(16, Math.floor(n * 1.5)) : 0, golems = n >= 3 ? Math.min(7, Math.floor((n - 1) / 2)) : 0;
    for (let i = 0; i < drops; i++) q.push('drop');
    for (let i = 0; i < elems; i++) q.push('elemental');
    for (let i = 0; i < golems; i++) q.push('golem');
    for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
    const boss = n % 5 === 0; if (boss) q.unshift('boss');
    this.queue = q; this.waveState = 'intermission'; this.waveTimer = n === 1 ? 3.2 : 4;
    this.showBanner(boss ? 'ВОЛНА ' + n + ' — БОСС' : 'ВОЛНА ' + n, boss ? 'Повелитель Потока поднимается из воды!' : n === 1 ? 'Водные элементали атакуют ГЭС' : 'Элементали усиливаются');
    this.sfx.wave(); if (boss) setTimeout(() => this.sfx.boss(), 700);
  }
  die() {
    this.phase = 'dead'; this.mouseDown = false; this.touchFire = false; this.sfx.over();
    if (document.pointerLockElement) document.exitPointerLock();
    if (this.score > this.best) { this.best = this.score; try { localStorage.setItem(BEST_KEY, String(this.best)); } catch (e) { /* ignore */ } }
    $('deadInfo').textContent = 'Волна ' + this.wave + ' · очки ' + this.score + ' · уничтожено ' + this.kills + ' · рекорд ' + this.best;
    $('bestMenu').textContent = 'Рекорд: ' + this.best;
    setTimeout(() => { if (this.phase === 'dead') $('dead').classList.remove('off'); }, 900);
  }
  hurt(n) {
    if (this.phase !== 'playing') return;
    n = this.memes.absorb(n);
    this.hp = Math.max(0, this.hp - n); this.shake = Math.min(1, this.shake + 0.35); this.sfx.hurt();
    const h = $('hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on');
    if (this.hp <= 0) this.die();
  }

  /* ── главный цикл ── */
  loop = (now) => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016); this.last = now; this.time += dt;
    this.world.update(this.time);
    if (this.phase === 'playing') this.update(dt);
    else if (this.phase === 'menu' || this.phase === 'paused') {
      if (this.phase === 'menu') this.menuCamera();
      this.water.update(dt); this.sparks.update(dt);
    } else if (this.phase === 'dead') {
      const p = this.p; p.y = Math.max(p.y, this.world.col.groundAt(p.x, p.z, p.y + 0.6));
      this.camera.position.y += (p.y + 0.35 - this.camera.position.y) * Math.min(1, dt * 3);
      this.camera.rotation.z += (0.7 - this.camera.rotation.z) * Math.min(1, dt * 3);
      for (const e of this.enemies) e.animate(dt);
      this.updateBeams(dt); this.water.update(dt); this.sparks.update(dt);
    }
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) $('hitm').classList.remove('on'); }
    this.render(dt);
    this.hudAcc += dt; if (this.hudAcc > 0.08) { this.hudAcc = 0; this.updateHud(); }
    this.radarAcc += dt; if (this.radarAcc > 0.04) { this.radarAcc = 0; this.drawRadar(); }
  };
  menuCamera() {
    const t = this.time * 0.1, R = 44;
    this.camera.position.set(Math.sin(t) * R, 16 + Math.sin(t * 0.7) * 3, 30 + Math.cos(t) * 10);
    this.camera.rotation.set(0, 0, 0); this.camera.lookAt(0, 5, 0);
  }
  render(dt) {
    this.flashLight.intensity = this.flashT > 0 ? 40 : 0;
    const r = this.renderer;
    // тени следуют за игроком
    const c = this.phase === 'menu' ? { x: 0, y: 0, z: 0 } : this.p;
    {
      // привязка тени к сетке текселей в пространстве света — края теней не «плывут» при ходьбе
      const off = new THREE.Vector3(22, 38, 25), fwd = off.clone().normalize().negate();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
      const texel = 92 / 2048, t = new THREE.Vector3(c.x, c.y, c.z);
      const tr = t.dot(right), tu = t.dot(up), tf = t.dot(fwd);
      t.addScaledVector(right, Math.round(tr / texel) * texel - tr).addScaledVector(up, Math.round(tu / texel) * texel - tu).addScaledVector(fwd, Math.round(tf / 4) * 4 - tf);
      this.sun.target.position.copy(t);
      this.sun.position.copy(t).add(off);
      this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
    }
    r.clear(); r.render(this.scene, this.camera);
    if (this.phase === 'playing' || this.phase === 'paused') {
      const mdl = this.models[this.cur];
      updateWeaponModel(mdl, this.phase === 'playing' ? dt : 0, { t: this.time, since: this.sinceFire, spin: this.spin, loaded: this.ws[this.cur].mag > 0, flashT: this.flashT });
      r.clearDepth(); r.render(this.wScene, this.wCamera);
    }
  }

  /* ── оружие: выбор, перезарядка ── */
  selectWeapon(i) {
    if (i < 0 || i >= WEAPONS.length) return;
    if (this.pending === null && i === this.cur) return;
    if (this.pending === i) return;
    this.pending = i; this.sfx.swap();
  }
  cycleWeapon(d) { const base = this.pending ?? this.cur; this.selectWeapon((base + d + WEAPONS.length) % WEAPONS.length); }
  startReload() {
    const W = WEAPONS[this.cur], S = this.ws[this.cur];
    if (this.reloadT > 0 || this.pending !== null || S.mag >= W.mag || S.res <= 0) return;
    this.reloadT = W.reload; this.sfx.reload(); this.spin = 0;
  }
  updateWeapon(dt) {
    const S0 = this.ws[this.cur], W0 = WEAPONS[this.cur];
    this.fireCd = Math.max(0, this.fireCd - dt); this.sinceFire += dt; this.flashT = Math.max(0, this.flashT - dt); this.kick *= Math.exp(-dt * 11);
    if (this.pending !== null) {
      this.drop += dt / 0.11;
      if (this.drop >= 1) { this.prevW = this.cur; this.cur = this.pending; this.pending = null; this.reloadT = 0; this.fireCd = 0.15; this.spin = 0; this.sinceFire = 9; }
    } else if (this.drop > 0) this.drop = Math.max(0, this.drop - dt / 0.14);
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { const take = Math.min(W0.mag - S0.mag, S0.res); S0.mag += take; S0.res -= take; this.sfx.reloadDone(); }
    }
    const W = WEAPONS[this.cur], S = this.ws[this.cur];
    const holding = this.mouseDown || this.touchFire;
    let trigger = W.auto ? holding : this.clickQ;
    if (W.id === 'mini') {
      if (holding && S.mag > 0 && this.reloadT <= 0 && this.pending === null) this.spin = Math.min(1, this.spin + dt * 1.7); else this.spin = Math.max(0, this.spin - dt * 1.4);
      trigger = holding && this.spin > 0.8;
    }
    this.clickQ = false;
    if (trigger && this.fireCd <= 0 && this.reloadT <= 0 && this.pending === null && this.drop < 0.25) {
      if (S.mag <= 0) { if (S.res > 0) this.startReload(); else { this.sfx.empty(); this.fireCd = 0.3; } }
      else this.fire(W, S);
    }
  }
  aimDir() { const cp = Math.cos(this.pitch); return new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); }
  basis() {
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), f = this.aimDir();
    const u = new THREE.Vector3(-r.z * f.y, r.z * f.x - r.x * f.z, r.x * f.y);
    return { r, u: u.normalize(), f };
  }
  spreadDir(d, spread) {
    const { r, u } = this.basis(), a = Math.random() * Math.PI * 2, s = Math.sqrt(Math.random()) * spread;
    return d.clone().addScaledVector(r, Math.cos(a) * s).addScaledVector(u, Math.sin(a) * s).normalize();
  }
  muzzlePos(eye, dir) { const { r, u } = this.basis(); return eye.clone().addScaledVector(dir, 0.9).addScaledVector(r, 0.2).addScaledVector(u, -0.17); }
  aimPoint(eye, dir, maxD) {
    let t = this.world.col.rayHit(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, maxD); if (!isFinite(t)) t = maxD;
    let best = t;
    for (const e of this.enemies) { if (e.state === 'dying') continue; const r = this.rayEnemy(eye, dir, e, best, 0); if (r && r.t < best) best = r.t; }
    return eye.clone().addScaledVector(dir, best);
  }
  fire(W, S) {
    S.mag--; this.fireCd = W.rate / MOD.fireRate; this.sinceFire = 0; this.flashT = 0.06; this.kick = W.kick;
    this.pitch = clamp(this.pitch + W.pitch * (0.6 + Math.random() * 0.8), -1.5, 1.5); this.yaw += (Math.random() - 0.5) * W.pitch * 0.6;
    this.shake = Math.min(1, this.shake + W.kick * 0.04);
    this.sfx.shot(W.id); this.flashLight.color.set(W.color);
    const eye = new THREE.Vector3(this.p.x, this.p.y + EYE, this.p.z), dir = this.aimDir(), mz = this.muzzlePos(eye, dir);
    this.flashLight.position.copy(mz);
    switch (W.id) {
      case 'arc': this.shootRay(eye, dir, mz, { dmg: W.dmg, color: 0x9ff3ff, w: 0.022, range: 150, life: 0.07 }); break;
      case 'shotgun':
        for (let i = 0; i < W.pellets; i++) this.shootRay(eye, this.spreadDir(dir, W.spread), mz, { dmg: W.dmg, color: 0xffc36a, w: 0.012, range: 70, falloff: true, life: 0.06 });
        this.sparks.burst(mz.x, mz.y, mz.z, 8, 6, 0.2, 0.18, 0xffd08a); break;
      case 'mini': this.shootRay(eye, this.spreadDir(dir, W.spread), mz, { dmg: W.dmg, color: 0xffd27a, w: 0.012, range: 150, life: 0.05 }); break;
      case 'rail': this.railShot(eye, dir, mz, W); break;
      case 'rocket': this.launch(eye, dir, mz, W, 'rocket'); break;
      case 'plasma': this.launch(eye, dir, mz, W, 'plasma'); break;
      case 'tesla': this.teslaShot(eye, dir, mz, W); break;
    }
    if (S.mag <= 0 && S.res > 0) this.startReload();
  }
  rayEnemy(o, d, e, maxT, pad) {
    const p = e.group.position; let best = Infinity;
    for (const h of e.def.hit) { const t = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, p.x, p.y + h.y, p.z, h.r + pad); if (t >= 0 && t < best) best = t; }
    if (best > maxT) return null;
    const c = e.def.core, tc = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, p.x, p.y + c.y, p.z, c.r * 1.15 + pad * 0.5);
    return { t: best, crit: tc >= 0 && tc <= maxT };
  }
  corePos(e) { const p = e.group.position; return new THREE.Vector3(p.x, p.y + e.def.core.y, p.z); }
  shootRay(eye, d, mz, o) {
    const col = this.world.col;
    let tw = col.rayHit(eye.x, eye.y, eye.z, d.x, d.y, d.z, o.range); const wall = isFinite(tw); if (!wall) tw = o.range;
    let best = null, bt = tw, bc = false;
    for (const e of this.enemies) { if (e.state === 'dying') continue; const r = this.rayEnemy(eye, d, e, bt, 0); if (r && r.t < bt) { best = e; bt = r.t; bc = r.crit; } }
    const end = eye.clone().addScaledVector(d, bt);
    if (best) { let dmg = o.dmg * (bc ? 2 : 1); if (o.falloff) dmg *= clamp(1.3 - bt / 38, 0.3, 1); this.hitEnemy(best, dmg, bc, end); }
    else if (wall) this.sparks.burst(end.x, end.y, end.z, 3, 3, 0.25, 0.12, 0xffe2a0);
    this.beam(mz, end, o.w, o.color, o.life);
  }
  railShot(eye, d, mz, W) {
    const col = this.world.col;
    let tw = col.rayHit(eye.x, eye.y, eye.z, d.x, d.y, d.z, 220); const wall = isFinite(tw); if (!wall) tw = 220;
    const hits = [];
    for (const e of this.enemies) { if (e.state === 'dying') continue; const r = this.rayEnemy(eye, d, e, tw, 0.1); if (r) hits.push({ e, t: r.t, crit: r.crit }); }
    hits.sort((a, b) => a.t - b.t);
    for (const h of hits) this.hitEnemy(h.e, W.dmg * (h.crit ? 1.5 : 1), h.crit, eye.clone().addScaledVector(d, h.t));
    const end = eye.clone().addScaledVector(d, tw);
    this.beam(mz, end, 0.035, 0xffffff, 0.45); this.beam(mz, end, 0.13, 0x66d8ff, 0.5); this.beam(mz, end, 0.25, 0x2a7bff, 0.35);
    const len = mz.distanceTo(end);
    for (let i = 0; i < len; i += 1.4) {
      const q = mz.clone().lerp(end, i / len), a = i * 1.3;
      this.sparks.emit(q.x, q.y, q.z, Math.cos(a) * 1.5, Math.sin(a) * 1.5, Math.cos(a * 0.7), 0.5, 0.16, 0xaee8ff);
    }
    if (wall) { this.sparks.burst(end.x, end.y, end.z, 26, 8, 0.5, 0.25, 0xcdf3ff); this.water.burst(end.x, end.y, end.z, 10, 4, 0.6, 0.18, 0xbfe6ff, 10); }
    this.shake = Math.min(1, this.shake + 0.25);
  }
  teslaShot(eye, d, mz, W) {
    const col = this.world.col, tmax = 32;
    let tw = col.rayHit(eye.x, eye.y, eye.z, d.x, d.y, d.z, tmax); if (!isFinite(tw)) tw = tmax;
    let best = null, bt = tw;
    for (const e of this.enemies) { if (e.state === 'dying') continue; const r = this.rayEnemy(eye, d, e, bt, 0.7); if (r && r.t < bt) { best = e; bt = r.t; } }
    const endPt = best ? this.corePos(best) : eye.clone().addScaledVector(d, tw);
    this.lightning(mz, endPt, 0xc9b6ff);
    if (!best) { this.sparks.burst(endPt.x, endPt.y, endPt.z, 8, 4, 0.3, 0.14, 0xd6c4ff); return; }
    const list = [best]; let cur = best;
    for (let i = 1; i < W.chain; i++) {
      let near = null, nd = 9;
      for (const e of this.enemies) {
        if (e.state === 'dying' || list.includes(e)) continue;
        const dd = this.corePos(e).distanceTo(this.corePos(cur)); if (dd < nd) { nd = dd; near = e; }
      }
      if (!near) break; list.push(near); cur = near;
    }
    list.forEach((e, i) => {
      const cp = this.corePos(e);
      if (i > 0) this.lightning(this.corePos(list[i - 1]), cp, 0xc9b6ff);
      this.hitEnemy(e, W.dmg * (1 - i * 0.13), false, cp);
      this.sparks.burst(cp.x, cp.y, cp.z, 8, 5, 0.3, 0.16, 0xe3d6ff);
    });
  }
  lightning(a, b, color) {
    const n = 8, pts = [a.clone()], dir = b.clone().sub(a), len = dir.length();
    for (let i = 1; i < n; i++) {
      const p = a.clone().addScaledVector(dir, i / n), j = 0.3 * Math.sin((Math.PI * i) / n) * Math.min(1, len / 6) + 0.05;
      p.x += (Math.random() - 0.5) * j * 2; p.y += (Math.random() - 0.5) * j * 2; p.z += (Math.random() - 0.5) * j * 2; pts.push(p);
    }
    pts.push(b.clone());
    for (let i = 0; i < n; i++) { this.beam(pts[i], pts[i + 1], 0.05, color, 0.16); this.beam(pts[i], pts[i + 1], 0.016, 0xffffff, 0.16); }
  }
  beam(a, b, r, color, life) {
    let mat = this.beamMats.get(color);
    if (!mat) { mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }); this.beamMats.set(color, mat); }
    const len = a.distanceTo(b); if (len < 0.01) return;
    const m = new THREE.Mesh(BEAMGEO, mat); m.position.copy(a).lerp(b, 0.5); m.lookAt(b); m.scale.set(r, r, len); m.frustumCulled = false;
    this.scene.add(m); this.beams.push({ m, life, max: life, r });
  }
  updateBeams(dt) {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]; b.life -= dt;
      if (b.life <= 0) { this.scene.remove(b.m); this.beams.splice(i, 1); continue; }
      const k = b.life / b.max; b.m.scale.x = b.m.scale.y = b.r * k;
    }
  }
  launch(eye, dir, mz, W, kind) {
    const target = this.aimPoint(eye, dir, 90), d = target.clone().sub(mz).normalize();
    const g = new THREE.Group();
    if (kind === 'rocket') {
      const body = new THREE.Mesh(GEO.cyl, WM.olive); body.scale.set(0.06, 0.5, 0.06); body.rotation.x = Math.PI / 2; g.add(body);
      const nose = new THREE.Mesh(GEO.cone, WM.orange); nose.scale.set(0.06, 0.18, 0.06); nose.rotation.x = Math.PI / 2; nose.position.z = 0.25; g.add(nose);
      for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(GEO.box, WM.dark); f.scale.set(0.01, 0.12, 0.12); f.position.z = -0.22; f.rotation.z = (i / 3) * Math.PI; g.add(f); }
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: FLASH_TEX, color: kind === 'rocket' ? 0xffa040 : 0x6dffa8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.setScalar(kind === 'rocket' ? 0.9 : 0.8); g.add(glow);
    if (kind === 'plasma') { const core = new THREE.Mesh(GEO.sph8, new THREE.MeshBasicMaterial({ color: 0xcfffe0 })); core.scale.setScalar(0.12); g.add(core); }
    g.position.copy(mz); g.lookAt(mz.clone().add(d)); this.scene.add(g);
    const sp = kind === 'rocket' ? 36 : 52;
    this.pbolts.push({ mesh: g, vx: d.x * sp, vy: d.y * sp, vz: d.z * sp, life: 4, kind, W });
  }
  updatePbolts(dt) {
    const col = this.world.col;
    for (let i = this.pbolts.length - 1; i >= 0; i--) {
      const pr = this.pbolts[i], m = pr.mesh.position;
      const dx = pr.vx * dt, dy = pr.vy * dt, dz = pr.vz * dt, L = Math.hypot(dx, dy, dz) || 0.0001;
      const n = { x: dx / L, y: dy / L, z: dz / L };
      let hitT = col.rayHit(m.x, m.y, m.z, n.x, n.y, n.z, L + 0.15), hitE = null;
      for (const e of this.enemies) {
        if (e.state === 'dying') continue;
        const r = this.rayEnemy(m, n, e, Math.min(L + 0.15, hitT), 0.18); if (r && r.t < hitT) { hitT = r.t; hitE = e; }
      }
      pr.life -= dt;
      if (isFinite(hitT) && hitT <= L + 0.15) {
        const x = m.x + n.x * Math.max(0, hitT - 0.05), y = m.y + n.y * Math.max(0, hitT - 0.05), z = m.z + n.z * Math.max(0, hitT - 0.05);
        if (hitE) this.hitEnemy(hitE, pr.W.dmg, false, new THREE.Vector3(x, y, z));
        if (pr.kind === 'rocket') this.explode(x, y, z, pr.W.splash, pr.W.splashDmg, hitE, true);
        else this.explode(x, y, z, pr.W.splash, pr.W.splashDmg, hitE, false);
        this.scene.remove(pr.mesh); this.pbolts.splice(i, 1); continue;
      }
      m.x += dx; m.y += dy; m.z += dz;
      if (pr.kind === 'rocket') {
        this.sparks.emit(m.x, m.y, m.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), 0.3, 0.25, 0xffa040);
        this.water.emit(m.x, m.y, m.z, rand(-0.5, 0.5), rand(0, 1), rand(-0.5, 0.5), 0.8, 0.3, 0xe4edf0);
      } else this.sparks.emit(m.x, m.y, m.z, rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5), 0.25, 0.2, 0x6dffa8);
      if (pr.life <= 0) { this.scene.remove(pr.mesh); this.pbolts.splice(i, 1); }
    }
  }
  explode(x, y, z, radius, dmg, skip, big) {
    if (big) this.sfx.explode(); else this.sfx.tone(380, 90, 0.12, 'sine', 0.1);
    this.sparks.burst(x, y, z, big ? 50 : 24, radius * 3, 0.5, big ? 0.35 : 0.25, big ? 0xffb060 : 0x7dffb0);
    this.sparks.burst(x, y, z, 14, radius * 1.4, 0.3, 0.5, 0xffffff);
    this.water.burst(x, y, z, big ? 60 : 26, radius * 2, 0.9, 0.3, 0xcfeaff, 12, 3);
    this.flashLight.position.set(x, y + 0.5, z); this.flashLight.color.set(big ? 0xffa050 : 0x6dffa8); this.flashT = 0.1;
    const mat = new THREE.MeshBasicMaterial({ color: big ? 0xffa050 : 0x6dffa8, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    const sph = new THREE.Mesh(GEO.sph, mat); sph.position.set(x, y, z); this.scene.add(sph);
    let t = 0;
    this.effects.push({ tick: (dt) => { t += dt; const f = t / 0.3; sph.scale.setScalar(0.3 + f * radius); mat.opacity = Math.max(0, 0.7 * (1 - f)); if (f >= 1) { this.scene.remove(sph); mat.dispose(); return false; } return true; } });
    for (const e of this.enemies) {
      if (e.state === 'dying' || e === skip) continue;
      const p = e.group.position, cy = p.y + e.def.core.y;
      const d = Math.hypot(p.x - x, cy - y, p.z - z) - e.def.radius * 0.6;
      if (d < radius) {
        const f = 1 - clamp(d / radius, 0, 1) * 0.65;
        const killed = e.damage(dmg * f);
        const dd = Math.hypot(p.x - x, p.z - z) || 1, push = (e.kind === 'golem' ? 4 : e.kind === 'boss' ? 1.5 : 12) * f;
        e.kbx += ((p.x - x) / dd) * push; e.kbz += ((p.z - z) / dd) * push;
        this.markHit(killed); this.sfx.hit(false);
        if (killed) this.killEnemy(e);
      }
    }
    const p = this.p, dp = Math.hypot(p.x - x, p.y + 1 - y, p.z - z);
    if (big && dp < radius * 0.8) {
      const f = 1 - dp / (radius * 0.8);
      if (big && f > 0.1) this.hurt(Math.round(16 * f));
      const dd = Math.hypot(p.x - x, p.z - z) || 1;
      p.vx += ((p.x - x) / dd) * 10 * f; p.vz += ((p.z - z) / dd) * 10 * f; p.vy = Math.max(p.vy, 7 * f); if (f > 0.2) p.grounded = false;
    }
    this.shake = Math.max(this.shake, clamp(1 - Math.hypot(p.x - x, p.z - z) / 25, 0, 0.7));
  }
  hitEnemy(e, dmg, crit, pt) {
    const killed = e.damage(dmg);
    this.markHit(killed); this.sfx.hit(crit);
    this.water.burst(pt.x, pt.y, pt.z, crit ? 8 : 4, 3.5, 0.45, 0.13, 0xa6dcff, 10);
    if (crit) this.sparks.burst(pt.x, pt.y, pt.z, 5, 4, 0.25, 0.12, 0xfff1a0);
    if (killed) this.killEnemy(e);
  }

  /* ── ударная волна ── */
  shockwave() {
    if (this.shockT > 0 || this.phase !== 'playing') return;
    this.shockT = SHOCK_CD; this.sfx.shock(); this.shake = Math.max(this.shake, 0.4);
    const x = this.p.x, y = this.p.y, z = this.p.z;
    for (const e of this.enemies) {
      if (e.state === 'dying') continue;
      const dx = e.group.position.x - x, dz = e.group.position.z - z, d = Math.hypot(dx, dz);
      if (d > SHOCK_R + e.def.radius || Math.abs(e.group.position.y - y) > 6) continue;
      const f = 1 - d / (SHOCK_R + e.def.radius), killed = e.damage(30 + 60 * f);
      const push = (e.kind === 'golem' ? 5 : e.kind === 'boss' ? 2 : 14) * (0.4 + f);
      e.kbx += (dx / (d || 1)) * push; e.kbz += (dz / (d || 1)) * push; e.attackCd += 1.2; e.shootCd += 1.2;
      this.sparks.burst(e.group.position.x, e.group.position.y + 1, e.group.position.z, 10, 6, 0.4, 0.2, 0xfff1a0);
      if (killed) this.killEnemy(e);
    }
    this.markHit(false);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (Math.hypot(pr.mesh.position.x - x, pr.mesh.position.z - z) < SHOCK_R) {
        this.sparks.burst(pr.mesh.position.x, pr.mesh.position.y, pr.mesh.position.z, 8, 4, 0.3, 0.15, 0xbdf6ff);
        this.scene.remove(pr.mesh); this.projectiles.splice(i, 1);
      }
    }
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xbdf0ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 64), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.15, z); this.scene.add(ring);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x8fe0ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), domeMat); dome.position.set(x, y, z); this.scene.add(dome);
    let t = 0;
    this.effects.push({ tick: (dt) => {
      t += dt; const f = t / 0.6, s = 0.5 + f * SHOCK_R;
      ring.scale.setScalar(s); dome.scale.setScalar(s); ringMat.opacity = Math.max(0, 0.9 * (1 - f)); domeMat.opacity = Math.max(0, 0.35 * (1 - f));
      if (f >= 1) { this.scene.remove(ring, dome); ring.geometry.dispose(); dome.geometry.dispose(); ringMat.dispose(); domeMat.dispose(); return false; }
      return true;
    } });
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; this.sparks.emit(x, y + 0.3, z, Math.cos(a) * SHOCK_R * 1.6, 1, Math.sin(a) * SHOCK_R * 1.6, 0.5, 0.3, 0xdff9ff); }
  }

  /* ── игрок: надёжная физика (подшаги, без туннелирования) ── */
  isWaterLevel(g) { return (g < 0.25 && g > -0.6) || Math.abs(g - LAKE) < 0.08; }
  splash(x, y, z, n, speed) { this.water.burst(x, y + 0.1, z, n, speed, 0.7, 0.14, 0xcfeaff, 12, 2); }
  updatePlayer(dt) {
    const p = this.p, col = this.world.col, k = this.keys;
    let ix = 0, iz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) iz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) iz -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
    if (this.stick.id >= 0) { ix += this.stick.dx; iz -= this.stick.dy; }
    const len = Math.hypot(ix, iz); if (len > 1) { ix /= len; iz /= len; }
    const sprint = (k.has('ShiftLeft') || k.has('ShiftRight') || (this.touchMode && len > 0.9)) && iz > 0;
    let speed = (sprint ? 9.5 : 6.4) * MOD.speed;
    const ground = col.groundAt(p.x, p.z, p.y + STEP, 0.2), inWater = p.grounded && this.isWaterLevel(ground);
    if (inWater) speed *= 0.82;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const tx = (-sin * iz + cos * ix) * speed, tz = (-cos * iz - sin * ix) * speed;
    const kk = Math.min(1, (p.grounded ? 14 : 3) * dt);
    p.vx += (tx - p.vx) * kk; p.vz += (tz - p.vz) * kk;
    if (this.jumpQueued && p.grounded) { p.vy = 7.8; p.grounded = false; this.sfx.jump(); }
    this.jumpQueued = false;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / steps;
    for (let i = 0; i < steps; i++) this.stepPlayer(h);
    if (col.unstick(p)) { p.vy = 0; p.grounded = true; }
    if (p.y < -8 || !isFinite(p.y)) this.resetPlayer();
    const moving = Math.hypot(p.vx, p.vz);
    if (p.grounded && moving > 1) {
      this.bobT += dt * moving * 1.35; this.stepT -= dt * moving;
      if (this.stepT <= 0) { this.stepT = 2.6; if (inWater) { this.sfx.step(); this.splash(p.x, ground, p.z, 5, 1.8); } }
    }
  }
  stepPlayer(h) {
    const p = this.p, col = this.world.col;
    p.x = clamp(p.x + p.vx * h, -MAPX + 0.5, MAPX - 0.5); p.z = clamp(p.z + p.vz * h, MAPZN + 0.5, MAPZP - 0.5);
    col.pushOut(p, PLAYER_R, PLAYER_H, p.y + STEP);
    const prevY = p.y;
    if (!p.grounded || p.vy > 0) p.vy = Math.max(-38, p.vy - GRAVITY * MOD.gravity * h);
    const ny = prevY + p.vy * h, g = col.groundAt(p.x, p.z, prevY + STEP, 0.2);
    if (p.vy <= 0) {
      if (ny <= g + 1e-4) {
        if (!p.grounded && p.vy < -6 && this.isWaterLevel(g)) this.splash(p.x, g, p.z, 14, 3);
        if (!p.grounded && p.vy < -16) this.shake = Math.max(this.shake, 0.25);
        p.y = g; p.vy = 0; p.grounded = true;
      } else if (p.grounded && prevY - g <= 0.65) { p.y = g; p.vy = 0; }
      else { p.y = ny; p.grounded = false; }
    } else {
      const c = col.ceilAt(p.x, p.z, prevY + PLAYER_H, 0.2);
      let y = ny; if (y + PLAYER_H > c) { y = c - PLAYER_H; p.vy = 0; }
      if (y < g) y = g;
      p.y = y; p.grounded = false;
    }
  }
  updateCamera(dt) {
    const p = this.p, cam = this.camera;
    const bobAmt = p.grounded ? Math.min(1, Math.hypot(p.vx, p.vz) / 6) : 0, bob = Math.sin(this.bobT) * 0.045 * bobAmt;
    const sh = this.shake * this.shake;
    cam.position.set(p.x + (Math.random() - 0.5) * sh * 0.25, p.y + EYE + bob + (Math.random() - 0.5) * sh * 0.25, p.z + (Math.random() - 0.5) * sh * 0.25);
    const dr = MOD.drunk, tt = this.time;
    cam.rotation.set(this.pitch + Math.sin(tt * 1.3) * 0.035 * dr, this.yaw + Math.cos(tt * 0.9) * 0.05 * dr, Math.sin(this.bobT * 0.5) * 0.004 * bobAmt + (Math.random() - 0.5) * sh * 0.03 + Math.sin(tt * 1.7) * 0.07 * dr);
    const fovT = 75 + (MOD.speed > 1 ? 14 : 0) + (MOD.gravity < 1 ? 6 : 0) + dr * 4;
    if (Math.abs(cam.fov - fovT) > 0.05) { cam.fov += (fovT - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); }
  }
  updateWeaponView(dt) {
    const W = WEAPONS[this.cur], v = W.view, h = this.holder, bobAmt = this.p.grounded ? Math.min(1, Math.hypot(this.p.vx, this.p.vz) / 6) : 0;
    this.models.forEach((m, i) => { m.group.visible = i === this.cur; });
    const rl = this.reloadT > 0 ? Math.sin(Math.PI * clamp(1 - this.reloadT / W.reload, 0, 1)) : 0;
    h.position.set(v[0] + Math.sin(this.bobT * 0.5) * 0.01 * bobAmt + this.swayX * 0.02, v[1] + Math.abs(Math.sin(this.bobT * 0.5)) * 0.01 * bobAmt - this.drop * 0.38 - rl * 0.12 + this.swayY * 0.02, v[2] + this.kick * 0.03);
    h.rotation.set(this.kick * 0.03 - this.drop * 0.9 + rl * 0.55, this.swayX * 0.05, rl * 0.35);
    h.scale.setScalar(v[3]);
  }

  /* ── волны, враги ── */
  update(dt) {
    const oy = this.yaw, op = this.pitch;
    this.nav.budget = 3; this.pg = this.world.col.groundAt(this.p.x, this.p.z, this.p.y + 0.6, 0.1);
    this.updatePlayer(dt); this.updateWeapon(dt); this.updateWaves(dt); this.memes.update(dt);
    for (let i = this.enemies.length - 1; i >= 0; i--) this.updateEnemy(this.enemies[i], dt, i);
    this.separate(); this.updateProjectiles(dt); this.updatePbolts(dt); this.updatePickups(dt);
    this.effects = this.effects.filter((e) => e.tick(dt));
    this.updateBeams(dt); this.water.update(dt); this.sparks.update(dt);
    this.shockT = Math.max(0, this.shockT - dt); this.shake = Math.max(0, this.shake - dt * 1.8);
    this.swayX += ((clamp((oy - this.yaw) * 6, -1, 1)) - this.swayX) * Math.min(1, dt * 8);
    this.swayY += ((clamp((op - this.pitch) * 6, -1, 1)) - this.swayY) * Math.min(1, dt * 8);
    this.updateCamera(dt); this.updateWeaponView(dt);
  }
  updateWaves(dt) {
    const alive = this.enemies.filter((e) => e.state !== 'dying').length;
    if (this.waveState === 'intermission') { this.waveTimer -= dt; if (this.waveTimer <= 0) { this.waveState = 'spawning'; this.spawnTimer = 0; } }
    else if (this.waveState === 'spawning') {
      this.spawnTimer -= dt; const cap = Math.min(22, 9 + this.wave);
      if (this.spawnTimer <= 0 && alive < cap && this.queue.length) { this.spawnEnemy(this.queue.shift()); this.spawnTimer = Math.max(0.35, 1.0 - this.wave * 0.05); }
      if (!this.queue.length) this.waveState = 'fighting';
    } else if (this.waveState === 'cleared') { this.waveTimer -= dt; if (this.waveTimer <= 0) this.beginWave(this.wave + 1); }
    else if (this.waveState === 'fighting' && alive === 0) {
      const bonus = 100 * this.wave; this.score += bonus; this.hp = Math.min(this.maxHp, this.hp + 25);
      this.ws.forEach((s, i) => { s.res = Math.min(WEAPONS[i].max, s.res + Math.ceil(WEAPONS[i].max * 0.22)); });
      this.say('Волна отбита! +' + bonus + ' очков, +25 HP, пополнение боезапаса'); this.sfx.pickup();
      this.waveState = 'cleared'; this.waveTimer = 2.4;
    }
  }
  spawnPos() {
    const pl = this.p, all = this.world.spawns;
    let c = all.filter((s) => { const d = Math.hypot(s.x - pl.x, s.z - pl.z); return d > 16 && d < 65 && Math.abs(s.base - pl.y) < 9.5; });
    if (!c.length) c = all.filter((s) => Math.hypot(s.x - pl.x, s.z - pl.z) > 10);
    if (!c.length) c = all;
    const s = c[Math.floor(Math.random() * c.length)];
    return { x: s.x + (Math.random() - 0.5) * 1.5, z: s.z + (Math.random() - 0.5) * 1.2, base: s.base };
  }
  spawnEnemy(kind, at) {
    const e = new Enemy(kind, this.wave), s = at || this.spawnPos(), col = this.world.col, base = s.base ?? FLOOR;
    e.group.position.set(s.x, col.groundAt(s.x, s.z, base + 0.8, 0.05), s.z);
    col.pushOut(e.group.position, e.def.radius, e.def.height, e.group.position.y + STEP);
    e.stuckX = e.group.position.x; e.stuckZ = e.group.position.z;
    this.scene.add(e.group); this.enemies.push(e);
    this.splash(s.x, e.group.position.y, s.z, kind === 'boss' ? 50 : 16, kind === 'boss' ? 6 : 3.5);
    this.sfx.spawn(); if (kind === 'boss') this.shake = Math.max(this.shake, 0.5);
  }
  killEnemy(e) {
    if (e.state === 'dying') return;
    e.startDying();
    const pos = e.group.position; this.score += Math.round(e.def.score * MOD.score); this.kills++; this.memes.rollDrop(e); this.sfx.kill();
    const n = e.kind === 'boss' ? 120 : e.kind === 'golem' ? 55 : e.kind === 'elemental' ? 32 : 16;
    this.water.burst(pos.x, pos.y + e.def.height * 0.5, pos.z, n, 5 + e.def.height, 0.9, 0.16 + e.def.radius * 0.1, 0xa6dcff, 12);
    this.sparks.burst(pos.x, pos.y + e.def.core.y, pos.z, 10, 4, 0.4, 0.2, e.kind === 'golem' ? 0xfff1a0 : 0xbdf6ff);
    const r = Math.random();
    if (e.kind === 'boss') { this.dropPickup(pos.x - 1, pos.z, 'health'); this.dropPickup(pos.x + 1, pos.z, 'ammo'); this.dropPickup(pos.x, pos.z + 1.2, 'health'); this.dropPickup(pos.x, pos.z - 1.2, 'ammo'); }
    else if (e.kind === 'golem') this.dropPickup(pos.x, pos.z, r < 0.5 ? 'health' : 'ammo');
    else if (e.kind === 'elemental' && r < 0.32) this.dropPickup(pos.x, pos.z, r < 0.15 ? 'health' : 'ammo');
    else if (e.kind === 'drop' && r < 0.07) this.dropPickup(pos.x, pos.z, 'ammo');
  }
  dropPickup(x, z, kind) {
    const gy = this.world.col.groundAt(x, z, this.p.y + 1.5, 0.1), color = kind === 'health' ? 0x3cffb0 : 0xffd84a;
    const mesh = new THREE.Mesh(this.pickGeo, new THREE.MeshBasicMaterial({ color })); mesh.scale.setScalar(kind === 'health' ? 1.15 : 1);
    mesh.position.set(x, gy + 0.8, z); this.scene.add(mesh);
    this.pickups.push({ mesh, kind, life: 24, baseY: gy + 0.8, t: Math.random() * 6 });
  }
  updatePickups(dt) {
    const p = this.p;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i]; pk.life -= dt; pk.t += dt;
      pk.mesh.rotation.y += dt * 2.5; pk.mesh.position.y = pk.baseY + Math.sin(pk.t * 3) * 0.12;
      if (pk.life < 4) pk.mesh.visible = Math.sin(pk.life * 14) > -0.3;
      if (Math.hypot(pk.mesh.position.x - p.x, pk.mesh.position.z - p.z) < 1.5 && Math.abs(pk.baseY - p.y) < 2.2) {
        if (pk.kind === 'health') { if (this.hp >= this.maxHp) continue; this.hp = Math.min(this.maxHp, this.hp + 25); this.say('+25 здоровья'); }
        else {
          this.ws.forEach((s, j) => { s.res = Math.min(WEAPONS[j].max, s.res + Math.ceil(WEAPONS[j].max * (j === this.cur ? 0.2 : 0.09))); });
          this.say('+ боезапас');
        }
        this.sfx.pickup(); pk.life = 0;
      }
      if (pk.life <= 0) { this.scene.remove(pk.mesh); pk.mesh.material.dispose(); this.pickups.splice(i, 1); }
    }
  }
  hasLOS(fx, fy, fz, tx, ty, tz) {
    const dx = tx - fx, dy = ty - fy, dz = tz - fz, d = Math.hypot(dx, dy, dz); if (d < 0.1) return true;
    return this.world.col.rayHit(fx, fy, fz, dx / d, dy / d, dz / d, d) > d - 0.4;
  }
  shootBolt(e, spreadYaw = 0, speed = 13, dmg = 10) {
    const p = this.p, pos = e.group.position, sy = pos.y + e.def.core.y;
    let dx = p.x - pos.x, dy = p.y + 1.1 - sy, dz = p.z - pos.z; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
    if (spreadYaw) { const c = Math.cos(spreadYaw), s = Math.sin(spreadYaw), nx = dx * c - dz * s, nz = dx * s + dz * c; dx = nx; dz = nz; }
    const mesh = new THREE.Mesh(this.projGeo, this.projMat), off = e.def.radius + 0.3;
    mesh.position.set(pos.x + dx * off, sy + dy * off, pos.z + dz * off); mesh.scale.setScalar(e.kind === 'boss' ? 1.5 : 1);
    this.scene.add(mesh); this.projectiles.push({ mesh, vx: dx * speed, vy: dy * speed, vz: dz * speed, life: 5, dmg }); this.sfx.enemyShot();
  }
  updateProjectiles(dt) {
    const p = this.p, col = this.world.col;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i], m = pr.mesh.position;
      const dx = pr.vx * dt, dy = pr.vy * dt, dz = pr.vz * dt, L = Math.hypot(dx, dy, dz) || 0.0001;
      const wallT = col.rayHit(m.x, m.y, m.z, dx / L, dy / L, dz / L, L + 0.1);
      pr.life -= dt; let remove = pr.life <= 0;
      if (!remove && wallT <= L + 0.1) { this.splash(m.x, m.y, m.z, 8, 2.5); remove = true; }
      else { m.x += dx; m.y += dy; m.z += dz; }
      this.water.emit(m.x, m.y, m.z, 0, 0, 0, 0.3, 0.2, 0x8be8ff);
      if (!remove && Math.hypot(m.x - p.x, m.z - p.z) < 0.6 && m.y > p.y - 0.1 && m.y < p.y + PLAYER_H + 0.1) { this.hurt(pr.dmg); this.splash(m.x, m.y, m.z, 10, 3); remove = true; }
      if (remove) { this.scene.remove(pr.mesh); this.projectiles.splice(i, 1); }
    }
  }
  updateEnemy(e, dt, index) {
    const col = this.world.col, nav = this.nav, p = this.p, pos = e.group.position;
    e.animate(dt);
    if (e.state === 'dying') { if (e.stateT > 0.4) { this.scene.remove(e.group); e.dispose(); this.enemies.splice(index, 1); } return; }
    if (e.state === 'spawning') return;
    let dx = p.x - pos.x, dz = p.z - pos.z; const dist = Math.hypot(dx, dz) || 0.001; dx /= dist; dz /= dist;
    const dy = p.y - pos.y, def = e.def, cls = e.cls;
    e.group.rotation.y += angDiff(e.group.rotation.y, Math.atan2(dx, dz)) * Math.min(1, dt * 7);

    // зрение и прямой доступ — несколько раз в секунду
    e.losT -= dt;
    if (e.losT <= 0) {
      e.losT = 0.18 + Math.random() * 0.1;
      const yy = dist < 16 ? nav.walkLine(pos.x, pos.z, pos.y, p.x, p.z, cls, true) : -Infinity;
      e.direct = yy > -Infinity && Math.abs(yy - this.pg) < 1.0;
      e.sees = (e.kind === 'elemental' || e.kind === 'boss') ? this.hasLOS(pos.x, pos.y + def.core.y, pos.z, p.x, p.y + 1.1, p.z) : false;
    }

    // чего хочет враг
    let want = 0, strafe = 0;
    switch (e.kind) {
      case 'drop': want = 1; break;
      case 'elemental': if (e.sees && dist <= 12) { if (dist < 5) want = -0.7; else strafe = e.side * 0.6; } else want = 1; break;
      case 'golem': want = dist > 1.6 + def.radius ? 1 : 0; break;
      case 'boss': if (e.sees && dist <= 10) { if (dist < 5) want = -0.4; else strafe = e.side * 0.5; } else want = 1; break;
    }
    const probe = (ux, uz) => nav.walkable(pos.x + ux * (def.radius + 0.7), pos.z + uz * (def.radius + 0.7), pos.y, cls);
    // безопасное направление: пробуем повернуть, если впереди стена или обрыв
    const safeDir = (mx, mz) => {
      const l = Math.hypot(mx, mz); if (l < 1e-4) return [0, 0];
      const ux = mx / l, uz = mz / l;
      for (const a of [0, 0.6, -0.6, 1.2, -1.2]) {
        const c = Math.cos(a), s = Math.sin(a), vx = ux * c - uz * s, vz = ux * s + uz * c;
        if (probe(vx, vz)) return [vx * l, vz * l];
      }
      return [0, 0];
    };
    let mdx = 0, mdz = 0, usePath = false;
    if (want > 0) {
      if (e.direct || dist < 2.6) { mdx = dx; mdz = dz; }
      else {
        e.agent.tick(dt);
        if (e.agent.needs(p.x, p.z)) e.agent.request(nav, pos, p.x, this.pg, p.z, cls);
        const st = e.agent.steer(nav, pos, cls, dt, 0.45 + def.radius * 0.25);
        if (st) { mdx = st.x; mdz = st.z; usePath = true; } else { mdx = dx; mdz = dz; }
      }
    } else if (want < 0 || strafe) {
      let sx = strafe;
      if (strafe && !probe(-dz * Math.sign(strafe), dx * Math.sign(strafe))) { e.side = -e.side; sx = -strafe; }
      const r = safeDir(dx * want - dz * sx, dz * want + dx * sx); mdx = r[0]; mdz = r[1];
    }
    e.ooze = !usePath && !e.direct && dist > 2.6 && (e.agent.partial || !e.agent.pts);
    if (e.blockT > 0.3 && !usePath && dist > 2.6) {
      const a = e.side * 1.25, c = Math.cos(a), s = Math.sin(a), nx = mdx * c - mdz * s, nz = mdx * s + mdz * c; mdx = nx; mdz = nz;
    }
    const speed = def.speed * e.speedMul * MOD.enemySpeed * (e.windup > 0 ? 0.05 : 1), tvx = mdx * speed, tvz = mdz * speed, k = Math.min(1, dt * 6);
    e.vx += (tvx - e.vx) * k; e.vz += (tvz - e.vz) * k;
    e.kbx *= Math.exp(-dt * 5); e.kbz *= Math.exp(-dt * 5);
    const ox = pos.x, oz = pos.z, stepUp = pos.y + STEP;
    col.moveCircle(pos, (e.vx + e.kbx) * dt, (e.vz + e.kbz) * dt, def.radius, def.height, stepUp);
    pos.x = clamp(pos.x, -MAPX + 1, MAPX - 1); pos.z = clamp(pos.z, MAPZN + 1, MAPZP - 1);
    const moved = Math.hypot(pos.x - ox, pos.z - oz), intended = Math.hypot(tvx, tvz) * dt;
    e.moving = moved > 0.002;
    if (intended > 0.001 && moved < intended * 0.4) e.blockT += dt; else e.blockT = Math.max(0, e.blockT - dt * 2);
    if (e.blockT > 1.0 && usePath) { e.agent.pts = null; e.agent.timer = 0; e.blockT = 0.2; }
    if (e.blockT > 2.4) { e.side = -e.side; e.blockT = 0.9; }
    // «стекание» по стенам к игроку — только если дойти пешком нельзя
    const maxTop = p.y + 0.35, ct = e.ooze ? col.climbTarget(pos, def.radius, stepUp, maxTop) : -Infinity;
    const gy = col.groundAt(pos.x, pos.z, Math.max(stepUp, ct > -Infinity ? ct : stepUp), 0.05);
    const targetY = ct > -Infinity ? Math.max(ct, gy) : gy;
    pos.y += clamp(targetY - pos.y, -14 * dt, 6 * dt);
    // застрял надолго — «перетекает» ближе
    e.stuckT += dt;
    if (e.stuckT > 4) {
      const mv = Math.hypot(pos.x - e.stuckX, pos.z - e.stuckZ);
      if (mv < 0.9 && dist > 4 && e.kind !== 'boss' && !(e.kind !== 'drop' && e.sees)) {
        const s = this.spawnPos(); this.splash(pos.x, pos.y, pos.z, 10, 3);
        pos.set(s.x, col.groundAt(s.x, s.z, s.base + 0.8, 0.05), s.z); col.pushOut(pos, def.radius, def.height, pos.y + STEP); this.splash(s.x, pos.y, s.z, 10, 3);
        e.agent.reset();
      }
      e.stuckT = 0; e.stuckX = pos.x; e.stuckZ = pos.z;
    }
    e.attackCd -= dt; e.shootCd -= dt;
    e.armPose += ((e.windup > 0 ? 1 : e.shootCd > 0 && e.shootCd < 0.25 && e.kind === 'elemental' ? 0.7 : 0) - e.armPose) * Math.min(1, dt * 10);
    const reach = def.radius + PLAYER_R + 0.55, chestY = pos.y + def.core.y;
    if (e.kind === 'drop') {
      if (dist < reach + 0.1 && Math.abs(dy) < 1.8) { this.hurt(def.melee); this.splash(pos.x, pos.y, pos.z, 18, 4); e.hp = 0; e.startDying(); this.sfx.kill(); }
    } else if (e.kind === 'elemental') {
      if (dist < reach && Math.abs(dy) < 2 && e.attackCd <= 0) { this.hurt(def.melee); e.attackCd = 1.2; this.splash(p.x, p.y + 1, p.z, 8, 3); }
      if (dist < 28 && dist > 3 && e.shootCd <= 0 && this.hasLOS(pos.x, chestY, pos.z, p.x, p.y + 1.1, p.z)) {
        this.shootBolt(e, (Math.random() - 0.5) * 0.08, 12 + this.wave * 0.4, 10); e.shootCd = Math.max(1.1, 2.6 - this.wave * 0.08) + Math.random() * 1.2;
      } else if (e.shootCd <= 0) e.shootCd = 0.4;
    } else {
      const slamR = e.kind === 'boss' ? 6.5 : 4.4;
      if (e.windup > 0) { e.windup -= dt; if (e.windup <= 0) { this.slam(e, slamR); e.attackCd = e.kind === 'boss' ? 2.2 : 2.4; } }
      else if (e.attackCd <= 0 && dist < slamR - 1 && Math.abs(dy) < 2.5) e.windup = 0.85;
      if (e.kind === 'boss') {
        e.specialCd -= dt;
        if (e.shootCd <= 0 && dist < 36 && this.hasLOS(pos.x, chestY, pos.z, p.x, p.y + 1.1, p.z)) { const n = 7; for (let i = 0; i < n; i++) this.shootBolt(e, (i - (n - 1) / 2) * 0.16, 11, 12); e.shootCd = 3.2; }
        else if (e.shootCd <= 0) e.shootCd = 0.5;
        if (e.specialCd <= 0) { e.specialCd = 13; for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.28; this.spawnEnemy('drop', { x: pos.x + Math.cos(a) * 2.5, z: pos.z + Math.sin(a) * 2.5, base: pos.y }); } }
      } else if (dist > 7 && dist < 20 && e.shootCd <= 0 && this.hasLOS(pos.x, chestY, pos.z, p.x, p.y + 1.1, p.z)) { this.shootBolt(e, 0, 10, 14); e.shootCd = 4 + Math.random() * 2; }
      else if (e.shootCd <= 0) e.shootCd = 0.6;
    }
  }
  slam(e, radius) {
    const pos = e.group.position, p = this.p; this.sfx.slam();
    const d = Math.hypot(p.x - pos.x, p.z - pos.z);
    this.shake = Math.max(this.shake, clamp(1 - d / 18, 0.1, 0.9));
    if (d < radius + PLAYER_R && Math.abs(p.y - pos.y) < 2.2) {
      this.hurt(Math.round(e.def.melee * (1 - 0.4 * (d / radius))));
      p.vx += ((p.x - pos.x) / (d || 1)) * 9; p.vz += ((p.z - pos.z) / (d || 1)) * 9;
    }
    this.water.burst(pos.x, pos.y + 0.2, pos.z, 50, radius * 2.2, 0.8, 0.2, 0xbfe9ff, 12, 3);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffb25a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), mat); ring.rotation.x = -Math.PI / 2; ring.position.set(pos.x, pos.y + 0.12, pos.z); this.scene.add(ring);
    let t = 0;
    this.effects.push({ tick: (dt) => { t += dt; const f = t / 0.45; ring.scale.setScalar(0.5 + f * radius); mat.opacity = Math.max(0, 0.8 * (1 - f)); if (f >= 1) { this.scene.remove(ring); ring.geometry.dispose(); mat.dispose(); return false; } return true; } });
  }
  separate() {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i]; if (a.state !== 'alive') continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]; if (b.state !== 'alive') continue;
        const dx = b.group.position.x - a.group.position.x, dz = b.group.position.z - a.group.position.z, d = Math.hypot(dx, dz), min = (a.def.radius + b.def.radius) * 0.85;
        if (d < min && d > 0.0001) {
          const push = (min - d) * 0.5, nx = dx / d, nz = dz / d, wa = b.def.radius / (a.def.radius + b.def.radius);
          a.group.position.x -= nx * push * wa; a.group.position.z -= nz * push * wa;
          b.group.position.x += nx * push * (1 - wa); b.group.position.z += nz * push * (1 - wa);
        }
      }
    }
  }

  /* ── радар ── */
  drawRadar() {
    const cv = this.radar; if (this.phase === 'menu') return;
    const ctx = cv.getContext('2d'), W = cv.width, c = W / 2, range = 40, sc = c / range;
    ctx.clearRect(0, 0, W, W); ctx.save(); ctx.beginPath(); ctx.arc(c, c, c - 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(6,40,44,0.66)'; ctx.fillRect(0, 0, W, W);
    ctx.strokeStyle = 'rgba(120,230,230,0.18)'; ctx.lineWidth = 1;
    for (const r of [range / 3, (2 * range) / 3]) { ctx.beginPath(); ctx.arc(c, c, r * sc, 0, Math.PI * 2); ctx.stroke(); }
    const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw);
    const toScreen = (wx, wz) => { const rx = wx - this.p.x, rz = wz - this.p.z, fx = rx * -sn + rz * -cs, sx = rx * cs + rz * -sn; return [c + sx * sc, c - fx * sc]; };
    for (const r of this.world.radar) {
      ctx.fillStyle = r.f; ctx.beginPath();
      [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]].forEach(([x, z], i) => { const [sx, sy] = toScreen(x, z); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
      ctx.closePath(); ctx.fill();
    }
    for (const e of this.enemies) {
      if (e.state === 'dying') continue;
      let [sx, sy] = toScreen(e.group.position.x, e.group.position.z); const dx = sx - c, dy = sy - c, d = Math.hypot(dx, dy); let a = 1;
      if (d > c - 5) { sx = c + (dx / d) * (c - 5); sy = c + (dy / d) * (c - 5); a = 0.55; }
      ctx.globalAlpha = a; ctx.fillStyle = e.def.radar; ctx.beginPath(); ctx.arc(sx, sy, e.kind === 'boss' ? 6 : e.kind === 'golem' ? 4.5 : e.kind === 'elemental' ? 3.5 : 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const pk of this.pickups) { const [sx, sy] = toScreen(pk.mesh.position.x, pk.mesh.position.z); ctx.fillStyle = pk.kind === 'health' ? '#3cffb0' : '#ffd84a'; ctx.fillRect(sx - 2, sy - 2, 4, 4); }
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, c, -Math.PI / 2 - 0.65, -Math.PI / 2 + 0.65); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(c, c - 6); ctx.lineTo(c - 4.5, c + 4); ctx.lineTo(c + 4.5, c + 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

let started = false;
export function startGame() { if (started) return; started = true; const g = new Game(); (window as any).__game = g; return g; }
