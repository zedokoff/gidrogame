// @ts-nocheck
/**
 * Навигация врагов и союзников.
 * Сетка 0.5 м, у каждой клетки несколько «слоёв» высоты (земля, крыши, мост, ступени).
 * Клетки считаются лениво и отдельно для каждого размера существа (радиус / высота).
 * Поиск пути — A* с учётом ступенек, спусков и «запаса» у стен.
 */
const STEP = 0.55;
export const NAV_CLASSES = [
  { r: 0.42, h: 0.9 }, // капля, Петрович
  { r: 0.52, h: 2.0 }, // элементаль
  { r: 0.8, h: 3.4 }, // голем
  { r: 1.45, h: 5.6 }, // босс
];
const CS = 0.5, K = 5, UP = 0.52, DROP = 4.2, BK = 4;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Nav {
  constructor(boxes, minX, maxX, minZ, maxZ) {
    this.minX = minX; this.minZ = minZ;
    this.W = Math.ceil((maxX - minX) / CS); this.H = Math.ceil((maxZ - minZ) / CS);
    this.n = this.W * this.H;
    this.BW = Math.ceil((maxX - minX) / BK) + 1; this.BH = Math.ceil((maxZ - minZ) / BK) + 1;
    this.buckets = Array.from({ length: this.BW * this.BH }, () => []);
    this.boxes = boxes.map((b) => ({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, z0: b.z0, z1: b.z1, s: 0 }));
    for (const b of this.boxes) {
      const bx0 = clamp(Math.floor((b.x0 - minX) / BK), 0, this.BW - 1), bx1 = clamp(Math.floor((b.x1 - minX) / BK), 0, this.BW - 1);
      const bz0 = clamp(Math.floor((b.z0 - minZ) / BK), 0, this.BH - 1), bz1 = clamp(Math.floor((b.z1 - minZ) / BK), 0, this.BH - 1);
      for (let bz = bz0; bz <= bz1; bz++) for (let bx = bx0; bx <= bx1; bx++) this.buckets[bz * this.BW + bx].push(b);
    }
    this.stamp = 0; this.budget = 3;
    this.cls = NAV_CLASSES.map(() => ({
      done: new Uint8Array(this.n), cnt: new Uint8Array(this.n),
      hs: new Float32Array(this.n * K), pen: new Uint8Array(this.n * K),
    }));
    const m = this.n * K;
    this.g = new Float32Array(m); this.f = new Float32Array(m); this.par = new Int32Array(m);
    this.seen = new Uint32Array(m); this.closed = new Uint32Array(m); this.sid = 0;
  }

  gather(x, z, rad) {
    const out = []; this.stamp++;
    const bx0 = clamp(Math.floor((x - rad - this.minX) / BK), 0, this.BW - 1), bx1 = clamp(Math.floor((x + rad - this.minX) / BK), 0, this.BW - 1);
    const bz0 = clamp(Math.floor((z - rad - this.minZ) / BK), 0, this.BH - 1), bz1 = clamp(Math.floor((z + rad - this.minZ) / BK), 0, this.BH - 1);
    for (let bz = bz0; bz <= bz1; bz++) for (let bx = bx0; bx <= bx1; bx++) {
      for (const b of this.buckets[bz * this.BW + bx]) if (b.s !== this.stamp) { b.s = this.stamp; out.push(b); }
    }
    return out;
  }

  computeCell(cls, ci) {
    const C = this.cls[cls]; C.done[ci] = 1;
    const cx = ci % this.W, cz = (ci / this.W) | 0;
    const x = this.minX + (cx + 0.5) * CS, z = this.minZ + (cz + 0.5) * CS;
    const { r, h } = NAV_CLASSES[cls];
    const cand = this.gather(x, z, r + 0.55);
    const ys = [];
    for (const b of cand) {
      if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && Math.min(b.x1 - b.x0, b.z1 - b.z0) >= 0.4) ys.push(b.y1);
    }
    ys.sort((a, b) => a - b);
    let n = 0, last = -1e9;
    for (const y of ys) {
      if (y - last < 0.04) continue;
      last = y;
      let ok = true, pen = 0;
      for (const b of cand) {
        if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y0 < y + 0.03 && b.y1 > y + 0.03) { ok = false; break; }
        if (b.y1 > y + STEP && b.y0 < y + h) {
          const dx = x - clamp(x, b.x0, b.x1), dz = z - clamp(z, b.z0, b.z1), d2 = dx * dx + dz * dz;
          if (d2 < r * r) { ok = false; break; }
          if (d2 < (r + 0.45) * (r + 0.45)) pen = 1;
        }
      }
      if (!ok || n >= K) continue;
      C.hs[ci * K + n] = y; C.pen[ci * K + n] = pen; n++;
    }
    C.cnt[ci] = n;
  }

  cellIndex(cx, cz) { return cx < 0 || cz < 0 || cx >= this.W || cz >= this.H ? -1 : cz * this.W + cx; }
  ensure(cls, ci) { if (!this.cls[cls].done[ci]) this.computeCell(cls, ci); }
  cellAt(cls, x, z) {
    const ci = this.cellIndex(Math.floor((x - this.minX) / CS), Math.floor((z - this.minZ) / CS));
    if (ci >= 0) this.ensure(cls, ci);
    return ci;
  }

  /** Есть ли в точке пригодная для существа поверхность рядом с высотой y. */
  walkable(x, z, y, cls, strict = false) {
    const ci = this.cellAt(cls, x, z); if (ci < 0) return false;
    const C = this.cls[cls];
    for (let k = 0; k < C.cnt[ci]; k++) {
      const yy = C.hs[ci * K + k];
      if (yy <= y + UP && yy >= y - 0.8 && (!strict || !C.pen[ci * K + k])) return true;
    }
    return false;
  }

  /** Проходима ли прямая; возвращает высоту в конце или -Infinity. */
  walkLine(x0, z0, y0, x1, z1, cls, strict = false) {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / (CS * 0.8)));
    const C = this.cls[cls]; let y = y0;
    for (let i = 1; i <= n; i++) {
      const t = i / n, ci = this.cellAt(cls, x0 + dx * t, z0 + dz * t);
      if (ci < 0) return -Infinity;
      let best = -Infinity;
      for (let k = 0; k < C.cnt[ci]; k++) {
        const yy = C.hs[ci * K + k];
        if (yy <= y + UP && yy >= y - 0.7 && yy > best && (!strict || !C.pen[ci * K + k])) best = yy;
      }
      if (best === -Infinity) return -Infinity;
      y = best;
    }
    return y;
  }

  nearest(x, z, y, cls, maxRing, dyTol) {
    const cx0 = Math.floor((x - this.minX) / CS), cz0 = Math.floor((z - this.minZ) / CS), C = this.cls[cls];
    let best = -1, bc = Infinity;
    for (let r = 0; r <= maxRing; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const ci = this.cellIndex(cx0 + dx, cz0 + dz); if (ci < 0) continue;
        this.ensure(cls, ci);
        const px = this.minX + (cx0 + dx + 0.5) * CS - x, pz = this.minZ + (cz0 + dz + 0.5) * CS - z;
        for (let k = 0; k < C.cnt[ci]; k++) {
          const dy = C.hs[ci * K + k] - y; if (Math.abs(dy) > dyTol) continue;
          const c = px * px + pz * pz + dy * dy * 3 + C.pen[ci * K + k] * 0.3;
          if (c < bc) { bc = c; best = ci * K + k; }
        }
      }
      if (best >= 0 && (r * CS) * (r * CS) > bc) break;
    }
    return best;
  }

  findPath(sx, sy, sz, gx, gy, gz, cls) {
    const start = this.nearest(sx, sz, sy, cls, 6, 1.3), goal = this.nearest(gx, gz, gy, cls, 5, 1.6);
    if (start < 0 || goal < 0) return null;
    const C = this.cls[cls], W = this.W;
    const gci = (goal / K) | 0, gcx = gci % W, gcz = (gci / W) | 0, gY = C.hs[goal];
    const sid = ++this.sid, g = this.g, f = this.f, par = this.par, seen = this.seen, closed = this.closed;
    const heur = (ci, y) => {
      const dx = Math.abs((ci % W) - gcx) * CS, dz = Math.abs(((ci / W) | 0) - gcz) * CS;
      return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz) + Math.abs(y - gY) * 0.4) * 1.2;
    };
    const heap = [];
    const push = (id) => {
      heap.push(id); let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[id]) break; heap[i] = heap[p]; i = p; }
      heap[i] = id;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0; const n = heap.length;
        for (;;) {
          let c = 2 * i + 1; if (c >= n) break;
          if (c + 1 < n && f[heap[c + 1]] < f[heap[c]]) c++;
          if (f[heap[c]] >= f[last]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      return top;
    };
    g[start] = 0; par[start] = -1; seen[start] = sid; f[start] = heur((start / K) | 0, C.hs[start]); push(start);
    let best = start, bestH = f[start], exp = 0, found = false;
    while (heap.length) {
      const id = pop();
      if (closed[id] === sid) continue;
      closed[id] = sid;
      if (id === goal) { best = id; found = true; break; }
      if (++exp > 40000) break;
      const ci = (id / K) | 0, k = id - ci * K, cx = ci % W, cz = (ci / W) | 0, y = C.hs[id];
      const hh = f[id] - g[id]; if (hh < bestH) { bestH = hh; best = id; }
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0], dz = DIRS[d][1], nci = this.cellIndex(cx + dx, cz + dz);
        if (nci < 0) continue;
        this.ensure(cls, nci);
        if (d >= 4) { // диагональ: оба соседних по оси должны быть проходимы
          const a = this.cellIndex(cx + dx, cz), b = this.cellIndex(cx, cz + dz);
          if (a < 0 || b < 0) continue;
          this.ensure(cls, a); this.ensure(cls, b);
          if (!this.reach(C, a, y) || !this.reach(C, b, y)) continue;
        }
        const len = d < 4 ? CS : CS * 1.4142;
        for (let j = 0; j < C.cnt[nci]; j++) {
          const y2 = C.hs[nci * K + j], dy = y2 - y;
          if (dy < -DROP) continue;
          if (dy > UP && (dy > 1.0 || !this.profileOK(cx * CS + this.minX + CS / 2, cz * CS + this.minZ + CS / 2, y, (nci % W) * CS + this.minX + CS / 2, ((nci / W) | 0) * CS + this.minZ + CS / 2, y2))) continue;
          const nid = nci * K + j;
          if (closed[nid] === sid) continue;
          const cost = len * (1 + C.pen[nid] * 0.9) + (dy < 0 ? -dy * 0.7 : dy * 0.6);
          const ng = g[id] + cost;
          if (seen[nid] !== sid || ng < g[nid]) {
            seen[nid] = sid; g[nid] = ng; par[nid] = id; f[nid] = ng + heur(nci, y2); push(nid);
          }
        }
      }
      void k;
    }
    // восстановление пути
    const nodes = [];
    for (let id = best; id >= 0; id = par[id]) {
      const ci = (id / K) | 0;
      nodes.push({ x: this.minX + ((ci % W) + 0.5) * CS, z: this.minZ + (((ci / W) | 0) + 0.5) * CS, y: C.hs[id] });
      if (par[id] < 0) break;
    }
    nodes.reverse();
    if (nodes.length < 2) return found ? { pts: [], partial: false } : null;
    // «натяжение» пути: выбрасываем лишние точки
    const out = []; let i = 0;
    while (i < nodes.length - 1) {
      let j = Math.min(nodes.length - 1, i + 16);
      for (; j > i + 1; j--) {
        const yy = this.walkLine(nodes[i].x, nodes[i].z, nodes[i].y, nodes[j].x, nodes[j].z, cls, true);
        if (yy > -Infinity && Math.abs(yy - nodes[j].y) < 0.25 && Math.abs(nodes[j].y - nodes[i].y) < 0.12) break;
      }
      out.push(nodes[j]); i = j;
    }
    return { pts: out, partial: !found };
  }
  /** Проверка подъёма по реальным коллайдерам с мелким шагом (лестницы глубже сетки). */
  profileOK(x0, z0, y0, x1, z1, y1) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.ceil(L / 0.1)); let y = y0;
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      let best = -Infinity;
      for (const b of this.gather(x, z, 0.02)) if (x > b.x0 - 0.02 && x < b.x1 + 0.02 && z > b.z0 - 0.02 && z < b.z1 + 0.02 && b.y1 <= y + STEP && b.y1 > best) best = b.y1;
      if (best < y - 0.3) return false;
      y = best;
    }
    return Math.abs(y - y1) < 0.08;
  }
  reach(C, ci, y) {
    for (let k = 0; k < C.cnt[ci]; k++) { const dy = C.hs[ci * K + k] - y; if (dy <= 1.0 && dy >= -DROP) return true; }
    return false;
  }
}

/** Агент, идущий по пути: хранит путь, сам решает, когда его пересчитать. */
export class PathAgent {
  constructor() { this.pts = null; this.i = 0; this.partial = false; this.gx = NaN; this.gz = NaN; this.timer = Math.random() * 0.4; this.age = 0; this.la = 0; }
  reset() { this.pts = null; this.i = 0; this.partial = false; this.gx = NaN; this.timer = 0; }
  tick(dt) { this.timer -= dt; this.age += dt; }
  needs(gx, gz) {
    if (this.timer > 0) return false;
    return !this.pts || this.i >= this.pts.length || this.age > 4 || Math.hypot(gx - this.gx, gz - this.gz) > 2.2;
  }
  request(nav, pos, gx, gy, gz, cls) {
    if (nav.budget <= 0) return false;
    nav.budget--;
    const res = nav.findPath(pos.x, pos.y, pos.z, gx, gy, gz, cls);
    this.timer = 0.5 + Math.random() * 0.4; this.age = 0; this.gx = gx; this.gz = gz; this.i = 0;
    if (res) { this.pts = res.pts; this.partial = res.partial; } else { this.pts = null; this.partial = true; }
    return true;
  }
  /** Единичное направление к ближайшей точке пути или null, если путь закончился. */
  steer(nav, pos, cls, dt, reach = 0.55) {
    if (!this.pts) return null;
    const pts = this.pts;
    while (this.i < pts.length) {
      const w = pts[this.i];
      if (Math.hypot(w.x - pos.x, w.z - pos.z) < reach && Math.abs(w.y - pos.y) < 1.2) this.i++; else break;
    }
    if (this.i >= pts.length) return null;
    this.la -= dt;
    if (this.la <= 0) {
      this.la = 0.18;
      for (let j = Math.min(pts.length - 1, this.i + 4); j > this.i; j--) {
        const w = pts[j], yy = nav.walkLine(pos.x, pos.z, pos.y, w.x, w.z, cls, true);
        if (yy > -Infinity && Math.abs(yy - w.y) < 0.25 && Math.abs(w.y - pos.y) < 0.2) { this.i = j; break; }
      }
    }
    const w = pts[this.i], dx = w.x - pos.x, dz = w.z - pos.z, d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d, d };
  }
}
