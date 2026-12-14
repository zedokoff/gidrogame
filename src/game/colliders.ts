export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export interface Mover {
  x: number;
  y: number;
  z: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Набор осево-выровненных коробок для коллизий мира. */
export class Colliders {
  boxes: Box[] = [];

  add(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    this.boxes.push({ x0, x1, y0, y1, z0, z1 });
  }

  /** Как в модели: центр + размеры. */
  addCenter(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) {
    this.add(cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, cz - sz / 2, cz + sz / 2);
  }

  /** Самая высокая поверхность под точкой, не выше maxY. */
  groundAt(x: number, z: number, maxY: number, pad = 0.15): number {
    let g = -0.4;
    for (const b of this.boxes) {
      if (b.y1 > g && b.y1 <= maxY && x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) {
        g = b.y1;
      }
    }
    return g;
  }

  /** Сдвиг по горизонтали с выталкиванием из препятствий (круг против коробок). */
  moveCircle(p: Mover, dx: number, dz: number, r: number, height: number, limitY: number) {
    p.x += dx;
    p.z += dz;
    for (let iter = 0; iter < 3; iter++) {
      for (const b of this.boxes) {
        if (b.y1 <= limitY || b.y0 >= p.y + height) continue;
        const cx = clamp(p.x, b.x0, b.x1);
        const cz = clamp(p.z, b.z0, b.z1);
        const ddx = p.x - cx;
        const ddz = p.z - cz;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          const push = r - d;
          p.x += (ddx / d) * push;
          p.z += (ddz / d) * push;
        } else {
          const pxn = p.x - b.x0 + r;
          const pxp = b.x1 - p.x + r;
          const pzn = p.z - b.z0 + r;
          const pzp = b.z1 - p.z + r;
          const m = Math.min(pxn, pxp, pzn, pzp);
          if (m === pxn) p.x -= pxn;
          else if (m === pxp) p.x += pxp;
          else if (m === pzn) p.z -= pzn;
          else p.z += pzp;
        }
      }
    }
  }

  /** Максимальная высота ступеньки, которую нужно преодолеть у стены рядом (для «стекания» по стенам). */
  climbTarget(p: Mover, r: number, limitY: number, maxTop: number): number {
    let t = -Infinity;
    for (const b of this.boxes) {
      if (b.y1 <= limitY || b.y1 > maxTop) continue;
      const cx = clamp(p.x, b.x0, b.x1);
      const cz = clamp(p.z, b.z0, b.z1);
      const d2 = (p.x - cx) ** 2 + (p.z - cz) ** 2;
      if (d2 < (r + 0.25) ** 2 && b.y0 < p.y + 1) t = Math.max(t, b.y1);
    }
    return t;
  }

  /** Попадает ли точка внутрь любой коробки. */
  inside(x: number, y: number, z: number): boolean {
    for (const b of this.boxes) {
      if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && z > b.z0 && z < b.z1) return true;
    }
    return false;
  }

  /** Луч против коробок: расстояние до ближайшего пересечения или Infinity. */
  rayHit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): number {
    let best = Infinity;
    for (const b of this.boxes) {
      let t0 = 0;
      let t1 = maxT;
      const o = [ox, oy, oz];
      const d = [dx, dy, dz];
      const mn = [b.x0, b.y0, b.z0];
      const mx = [b.x1, b.y1, b.z1];
      let ok = true;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-9) {
          if (o[i] < mn[i] || o[i] > mx[i]) {
            ok = false;
            break;
          }
        } else {
          let ta = (mn[i] - o[i]) / d[i];
          let tb = (mx[i] - o[i]) / d[i];
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) {
            ok = false;
            break;
          }
        }
      }
      if (ok && t0 < best) best = t0;
    }
    return best;
  }
}
