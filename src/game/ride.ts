// Езда на больших комах: взобраться (ПКМ-хват + удерживать пробел CLIMB_TIME секунд), катить ногами (WASD),
// перепрыгивать на соседний ком (пробел), спрыгнуть (пробел, если рядом нет другого кома).
// Падение с кома (сбили, ком разрушился) оглушает на STUN_TIME секунд.
import type { Sim } from "./sim";
import { ballSpeed, isBig } from "./bigball";
import { BallS, CLIMB_TIME, HOP_TIME, Input, PlayerS, RIDE_V } from "./types";

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export const isRidden = (sim: Sim, b: BallS) => sim.s.players.some((q) => q.ride === b.id);

export function canClimb(sim: Sim, b: BallS) {
  return !b.dead && b.mode === 0 && isBig(b) && !sim.hasChild(b) && !isRidden(sim, b);
}

/** Прогресс взбирания: ПКМ (хват) + пробел. Вызывается, пока игрок «действует». */
export function updateClimb(sim: Sim, p: PlayerS, inp: Input, dt: number) {
  const b = p.roll >= 0 ? sim.ball(p.roll) : undefined;
  const ok = !!b && p.rmbDown && inp.rmb && inp.jump && p.rmbMode === 2 && canClimb(sim, b) && p.held < 0 && p.item === 0;
  if (ok && b) {
    if (p.climb <= 0) sim.hint(p.id, `Взбираешься на ком… держи ПКМ и пробел ${CLIMB_TIME} секунд`);
    p.climb += dt;
    if (Math.random() < dt * 8) sim.puff(b.x, b.y + b.d * 0.2, b.z, 2, 1.2, 1.2);
    if (p.climb >= CLIMB_TIME) mount(sim, p, b);
  } else p.climb = Math.max(0, p.climb - dt * 2);
}

export function mount(sim: Sim, p: PlayerS, b: BallS) {
  for (const o of sim.s.players) {
    if (o.roll === b.id) {
      o.roll = -1;
      o.rmbMode = 0;
      o.gl = 0;
      o.climb = 0;
    }
  }
  p.ride = b.id;
  p.roll = -1;
  p.rmbMode = 0;
  p.gl = 0;
  p.climb = 0;
  p.hop = 0;
  p.charge = -1;
  p.pushT = 0;
  p.regrab = 0;
  b.owner = p.id;
  sim.puff(b.x, b.y + b.d / 2, b.z, 22, 2.5, 2);
  sim.hint(p.id, "Ты на коме! WASD — катить ногами (Shift — быстрее) · Пробел — спрыгнуть или перепрыгнуть на соседний ком");
  syncRider(p, b);
}

/** Игрок стоит на вершине кома (или летит к нему при прыжке). */
export function syncRider(p: PlayerS, b: BallS) {
  const top = b.y + b.d / 2 - 0.02;
  if (p.hop > 0) {
    const t = clamp(1 - p.hop / HOP_TIME, 0, 1);
    p.x = p.ox + (b.x - p.ox) * t;
    p.z = p.oz + (b.z - p.oz) * t;
    p.y = p.oy + (top - p.oy) * t + Math.sin(Math.PI * t) * 0.65;
  } else {
    p.x = b.x;
    p.z = b.z;
    p.y = top;
  }
  p.vx = b.vx;
  p.vz = b.vz;
  p.vy = 0;
  p.onGround = false;
  p.spd = ballSpeed(b);
}

export function updateRide(sim: Sim, p: PlayerS, inp: Input, dt: number, jumpP: boolean) {
  const b = sim.ball(p.ride);
  if (!b || b.mode !== 0 || p.st !== 0) {
    fallOff(sim, p);
    return;
  }
  b.owner = p.id;
  p.yaw = inp.yaw;
  if (p.hop > 0) {
    syncRider(p, b);
    return;
  }
  if (jumpP) {
    jumpFrom(sim, p, b, inp);
    return;
  }
  const sy = Math.sin(p.yaw);
  const cy = Math.cos(p.yaw);
  let mx = clamp(inp.mx, -1, 1);
  let mz = clamp(inp.mz, -1, 1);
  const ml = Math.hypot(mx, mz);
  if (ml > 1) {
    mx /= ml;
    mz /= ml;
  }
  const len = Math.min(1, ml);
  const sprint = inp.sprint && p.stam > 8 && mz > 0.3;
  if (sprint) p.stam = Math.max(0, p.stam - 16 * dt);
  else p.stam = Math.min(100, p.stam + 12 * dt);
  const vmax = RIDE_V * (sprint ? 1.3 : 1);
  if (len > 0.05) {
    const wx = -sy * mz + cy * mx;
    const wz = -cy * mz - sy * mx;
    const wl = Math.hypot(wx, wz) || 1;
    const tx = (wx / wl) * vmax * len;
    const tz = (wz / wl) * vmax * len;
    const acc = (5.8 / (0.5 + 0.5 * b.d)) * dt;
    let dx = tx - b.vx;
    let dz = tz - b.vz;
    const dl = Math.hypot(dx, dz);
    if (dl > acc) {
      dx = (dx / dl) * acc;
      dz = (dz / dl) * acc;
    }
    b.vx += dx;
    b.vz += dz;
  } else {
    // стоит и балансирует — слегка притормаживает ком
    const sp = ballSpeed(b);
    if (sp > 1e-3) {
      const ns = Math.max(0, sp - 1.8 * dt);
      b.vx *= ns / sp;
      b.vz *= ns / sp;
    }
  }
  syncRider(p, b);
}

/** Пробел на коме: перепрыгнуть на соседний большой ком или спрыгнуть на землю. */
function jumpFrom(sim: Sim, p: PlayerS, b: BallS, inp: Input) {
  const lx = -Math.sin(p.yaw);
  const lz = -Math.cos(p.yaw);
  let best: BallS | undefined;
  let bs = 1e9;
  for (const o of sim.s.balls) {
    if (o.dead || o.id === b.id || o.mode !== 0 || !isBig(o) || sim.hasChild(o) || isRidden(sim, o)) continue;
    const dx = o.x - b.x;
    const dz = o.z - b.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    const gap = d - b.d / 2 - o.d / 2;
    if (gap > 1.7) continue;
    const cs = (lx * dx + lz * dz) / d;
    if (cs < -0.35) continue;
    const score = gap - 1.0 * cs;
    if (score < bs) {
      bs = score;
      best = o;
    }
  }
  if (best) {
    p.ride = best.id;
    p.hop = HOP_TIME;
    p.ox = p.x;
    p.oy = p.y;
    p.oz = p.z;
    best.owner = p.id;
    sim.puff(p.x, p.y, p.z, 10, 2, 1.5);
    sim.hint(p.id, "Прыжок на соседний ком!");
    syncRider(p, best);
    return;
  }
  // спрыгиваем: в сторону ввода, иначе — вбок от направления движения кома
  const sy = Math.sin(p.yaw);
  const cy = Math.cos(p.yaw);
  const mx = clamp(inp.mx, -1, 1);
  const mz = clamp(inp.mz, -1, 1);
  let dx: number;
  let dz: number;
  const ml = Math.hypot(mx, mz);
  const sp = ballSpeed(b);
  if (ml > 0.1) {
    dx = (-sy * mz + cy * mx) / ml;
    dz = (-cy * mz - sy * mx) / ml;
  } else if (sp > 1) {
    dx = b.vz / sp;
    dz = -b.vx / sp;
  } else {
    dx = sy;
    dz = cy;
  }
  p.ride = -1;
  p.hop = 0.8; // в прыжке игрок не цепляется за комы
  p.climb = 0;
  p.vx = dx * 3.0 + b.vx * 0.6;
  p.vz = dz * 3.0 + b.vz * 0.6;
  p.vy = 3.4;
  p.onGround = false;
  sim.puff(p.x, p.y - 0.1, p.z, 10, 2, 1.5);
  sim.hint(p.id, "Спрыгнул с кома");
}

/** Игрок слетел с кома (сбили или ком разрушился): падение и оглушение. */
export function fallOff(sim: Sim, p: PlayerS) {
  if (p.ride < 0) return;
  const sp = Math.hypot(p.vx, p.vz);
  let dx = sp > 0.3 ? p.vx / sp : -Math.sin(p.yaw);
  let dz = sp > 0.3 ? p.vz / sp : -Math.cos(p.yaw);
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  if (p.st === 0) sim.knockdown(p, dx, dz, Math.min(5, 1.5 + sp * 0.6));
  else p.ride = -1;
  p.climb = 0;
  p.hop = 0;
}
