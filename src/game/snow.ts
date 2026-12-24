// Карта высот снега: продавливается шагами/падениями/шарами и очень медленно восстанавливается.

export const FIELD_X = 21; // половина размера поля по X
export const FIELD_Z = 13;
export const CELL = 0.2;
export const NX = Math.round((FIELD_X * 2) / CELL) + 1;
export const NZ = Math.round((FIELD_Z * 2) / CELL) + 1;
export const MIN_H = 0.03;
export const REGROW_PER_SEC = 0.0007; // ~1 см за 14 секунд

function hash(i: number, j: number, seed: number) {
  let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 100000) / 100000;
}

function vnoise(x: number, z: number, seed: number) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi, seed);
  const b = hash(xi + 1, zi, seed);
  const c = hash(xi, zi + 1, seed);
  const d = hash(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Snow {
  h = new Float32Array(NX * NZ);
  base = new Float32Array(NX * NZ);
  wet = new Float32Array(NX * NZ); // 0..1 — залито водой (скользко)
  wetN = 0;
  dirty = true;
  regrowAcc = 0;

  constructor(seed: number) {
    this.reset(seed);
  }

  reset(seed: number) {
    const rnd = mulberry(seed);
    // сугробы
    const mounds: { x: number; z: number; r: number; a: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const x = (rnd() * 2 - 1) * 17;
      const z = (rnd() * 2 - 1) * 10;
      if (Math.abs(Math.abs(x) - 12) < 3.5 && Math.abs(z) < 3.5) continue; // не на спавнах
      mounds.push({ x, z, r: 1.2 + rnd() * 2.2, a: 0.25 + rnd() * 0.45 });
    }
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const x = -FIELD_X + i * CELL;
        const z = -FIELD_Z + j * CELL;
        let b = 0.2 + 0.1 * vnoise(x * 0.22, z * 0.22, seed) + 0.05 * vnoise(x * 0.9, z * 0.9, seed + 7);
        // у забора наметено
        const edge = Math.min(20 - Math.abs(x), 12 - Math.abs(z));
        if (edge < 2.5) b += 0.28 * (1 - Math.max(0, edge) / 2.5);
        for (const m of mounds) {
          const dx = x - m.x;
          const dz = z - m.z;
          const dd = (dx * dx + dz * dz) / (m.r * m.r);
          if (dd < 4) b += m.a * Math.exp(-dd * 1.2);
        }
        b = Math.min(b, 0.95);
        const k = j * NX + i;
        this.base[k] = b;
        this.h[k] = b;
      }
    }
    this.wet.fill(0);
    this.wetN = 0;
    this.dirty = true;
  }

  hAt(x: number, z: number) {
    const fx = (x + FIELD_X) / CELL;
    const fz = (z + FIELD_Z) / CELL;
    let i = Math.floor(fx);
    let j = Math.floor(fz);
    if (i < 0) i = 0;
    if (j < 0) j = 0;
    if (i > NX - 2) i = NX - 2;
    if (j > NZ - 2) j = NZ - 2;
    const tx = Math.min(1, Math.max(0, fx - i));
    const tz = Math.min(1, Math.max(0, fz - j));
    const k = j * NX + i;
    const a = this.h[k];
    const b = this.h[k + 1];
    const c = this.h[k + NX];
    const d = this.h[k + NX + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }

  wetAt(x: number, z: number) {
    if (this.wetN <= 0) return 0;
    const i = Math.max(0, Math.min(NX - 1, Math.round((x + FIELD_X) / CELL)));
    const j = Math.max(0, Math.min(NZ - 1, Math.round((z + FIELD_Z) / CELL)));
    return this.wet[j * NX + i];
  }

  wetStamp(x: number, z: number, r: number, amt: number) {
    const i0 = Math.max(0, Math.floor((x - r + FIELD_X) / CELL));
    const i1 = Math.min(NX - 1, Math.ceil((x + r + FIELD_X) / CELL));
    const j0 = Math.max(0, Math.floor((z - r + FIELD_Z) / CELL));
    const j1 = Math.min(NZ - 1, Math.ceil((z + r + FIELD_Z) / CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = -FIELD_X + i * CELL - x;
        const dz = -FIELD_Z + j * CELL - z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d >= r) continue;
        const f = Math.min(1, (1 - d / r) * 2.2);
        const k = j * NX + i;
        this.wet[k] = Math.min(1, this.wet[k] + amt * f);
      }
    }
    this.wetN = 1;
    this.dirty = true;
  }

  baseAt(x: number, z: number) {
    const i = Math.max(0, Math.min(NX - 1, Math.round((x + FIELD_X) / CELL)));
    const j = Math.max(0, Math.min(NZ - 1, Math.round((z + FIELD_Z) / CELL)));
    return this.base[j * NX + i];
  }

  // продавить снег (depth > 0) или насыпать (depth < 0); rim — валик по краям
  press(x: number, z: number, r: number, depth: number, rim = 0) {
    const outer = rim > 0 ? r * 1.6 : r;
    const i0 = Math.max(0, Math.floor((x - outer + FIELD_X) / CELL));
    const i1 = Math.min(NX - 1, Math.ceil((x + outer + FIELD_X) / CELL));
    const j0 = Math.max(0, Math.floor((z - outer + FIELD_Z) / CELL));
    const j1 = Math.min(NZ - 1, Math.ceil((z + outer + FIELD_Z) / CELL));
    const r2 = r * r;
    for (let j = j0; j <= j1; j++) {
      const wz = -FIELD_Z + j * CELL;
      for (let i = i0; i <= i1; i++) {
        const wx = -FIELD_X + i * CELL;
        const dx = wx - x;
        const dz = wz - z;
        const d2 = dx * dx + dz * dz;
        const k = j * NX + i;
        if (d2 < r2) {
          const f = 1 - d2 / r2;
          const nh = this.h[k] - depth * f;
          this.h[k] = depth >= 0 ? Math.max(MIN_H, nh) : Math.min(this.base[k] + 0.35, nh);
        } else if (rim > 0) {
          const d = Math.sqrt(d2);
          if (d < outer) {
            const f = 1 - (d - r) / (outer - r);
            this.h[k] = Math.min(this.base[k] + 0.3, this.h[k] + rim * f);
          }
        }
      }
    }
    this.dirty = true;
  }

  // очень медленное восстановление
  regrow(dt: number) {
    this.regrowAcc += dt;
    if (this.regrowAcc < 0.5) return;
    const step = REGROW_PER_SEC * this.regrowAcc;
    this.regrowAcc = 0;
    const h = this.h;
    const b = this.base;
    let changed = false;
    if (this.wetN > 0) {
      const w = this.wet;
      const ws = 0.028 * (step / (REGROW_PER_SEC * 0.5)) * 0.5;
      let any = false;
      for (let k = 0; k < w.length; k++) {
        if (w[k] > 0) {
          w[k] = Math.max(0, w[k] - ws);
          if (w[k] > 0) any = true;
        }
      }
      if (!any) this.wetN = 0;
      changed = true;
    }
    for (let k = 0; k < h.length; k++) {
      const hk = h[k];
      const bk = b[k];
      if (hk < bk) {
        h[k] = Math.min(bk, hk + step);
        changed = true;
      } else if (hk > bk) {
        h[k] = Math.max(bk, hk - step * 0.5);
        changed = true;
      }
    }
    if (changed) this.dirty = true;
  }
}
