// Большие шары (комы ≥ LARGE_D): физические объекты на земле с инерцией и здоровьем (HP).
//  • ТЯНУТЬ (ПКМ — «хват» на верёвке) и ТОЛКАТЬ: с хватом + ходьба вперёд ком постепенно разгоняется до PUSH_MAX;
//    без хвата ком не сдвинуть (он как стена); ЛКМ-толчок, пинок и лопата дают резкий импульс;
//  • разогнанный ком (≥ CRUSH_V) ДАВИТ игрока (sim.crush) — при любом способе разгона, ком остаётся целым;
//  • ком давит шары, которые ≥30% меньше (хоть он катится ногами сверху, хоть толкают руками/пинком) — это урон по HP;
//  • урон между шарами = разница размеров (крепость, коэф. 3) и скорости (коэф. 1.5): кто больше и быстрее — тот бьёт сильнее;
//  • шар разрушается, только когда HP кончились; катание лечит;
//  • ТОЛКАНИЕ — единая механика: ком, который катится от игрока, можно ухватить и продолжить разгонять;
//    давление против движения кома гасит его (в 2.5 раза сильнее), давление по ходу — разгоняет;
//  • на скорости ≥ MIN_HIT ком ломает крепость, блоки, снеговиков (и теряет HP от удара).
import type { Sim } from "./sim";
import { blockBoxes, damageBlock, iceMul } from "./features";
import {
  BALL_MAX_V, BallS, CRUSH_MUL, CRUSH_RATIO, CRUSH_V, DRAG_MAX, HAND_STOP_V, HEAL_PER_M, HIT_K, MAX_D, MEDIUM_D, MIN_HIT,
  PACK_ACC, PACK_GAIN, PACK_H, PACK_HEAL, PUSH_ACC, PUSH_MAX, PlayerS, PR, SIZE_K, SPEED_K, TOUGH_K, ballMaxHp, gateBox, isBigD,
} from "./types";

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const TEAM = ["Зелёные", "Оранжевые"];

// ---------- кватернионы (вращение кома при качении) ----------
function qMul(a: number[], b: number[]): number[] {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
function qAxis(ax: number, ay: number, az: number, ang: number): number[] {
  const s = Math.sin(ang / 2);
  return [ax * s, ay * s, az * s, Math.cos(ang / 2)];
}
function qNorm(q: number[]) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

export const isBig = (b: BallS) => isBigD(b.d);
export const ballSpeed = (b: BallS) => Math.hypot(b.vx, b.vz);
// урон от разогнанного кома
export const hitDmg = (b: BallS, v: number) => b.d * 25 * v * iceMul(b);

function capSpeed(b: BallS, max: number) {
  const s = ballSpeed(b);
  if (s > max) {
    b.vx *= max / s;
    b.vz *= max / s;
  }
}

/** Урон, который шар a наносит шару c: разница размеров и скоростей (ua, uc — скорости навстречу, vr — сближение). */
export function ballHitDmg(a: BallS, c: BallS, ua: number, uc: number, vr: number) {
  const adv = SIZE_K * (a.d - c.d) + SPEED_K * (ua - uc);
  const power = Math.max(0.5, 0.5 + adv);
  return ((HIT_K * vr * power) / (1 + TOUGH_K * c.d)) * iceMul(a);
}

/** Катание лечит шар: чем больше проехал по свежему снегу, тем больше HP возвращается. */
export function healByRolling(b: BallS, moved: number, fac: number, pk = 0) {
  const mx = ballMaxHp(b);
  if (b.hp < mx && moved > 0) b.hp = Math.min(mx, b.hp + moved * HEAL_PER_M * clamp(fac, 0.3, 1) * (1 - PACK_HEAL * pk));
}

/** Насколько снег укатан (0 — свежий глубокий, 1 — утоптанный до земли). */
export const packOf = (h: number) => clamp(1 - h / PACK_H, 0, 1);
/** Множитель разгона на укатанном снегу. */
export const packAcc = (pk: number) => 1 + PACK_ACC * pk;
/** Множитель набора массы на укатанном снегу. */
export const packGain = (pk: number) => 1 - PACK_GAIN * pk;

/** Ком теряет HP от удара о препятствие; возвращает true, если разрушился. */
function selfHit(sim: Sim, b: BallS, vn: number, px: number, pz: number) {
  b.hp -= 4 + 4 * vn;
  if (b.hp <= 0) {
    shatter(sim, b, px, pz);
    return true;
  }
  sim.puff(px, Math.max(b.y, 0.3), pz, 8 + Math.round(b.d * 8), 3, 2);
  return false;
}

function bounce(b: BallS, nx: number, nz: number, rest: number) {
  const vn = b.vx * nx + b.vz * nz;
  if (vn < 0) {
    b.vx -= (1 + rest) * vn * nx;
    b.vz -= (1 + rest) * vn * nz;
  }
}

/** Придать кому импульс J: чем больше ком, тем меньше прирост скорости. */
export function impulse(sim: Sim, b: BallS, dx: number, dz: number, J: number, owner: number) {
  const l = Math.hypot(dx, dz) || 1;
  const dv = J / (0.6 + b.d);
  b.vx += (dx / l) * dv;
  b.vz += (dz / l) * dv;
  capSpeed(b, BALL_MAX_V);
  b.owner = owner;
  sim.puff(b.x - (dx / l) * b.d * 0.5, sim.groundY(b.x, b.z) + 0.15, b.z - (dz / l) * b.d * 0.5, 10 + Math.round(b.d * 6), 2.4, 1.4);
}

// ---------- столкновение круга с коробкой ----------
interface Hit {
  nx: number;
  nz: number;
  pen: number;
}
function circleBox(pt: { x: number; z: number }, r: number, bx: { x0: number; x1: number; z0: number; z1: number }): Hit | null {
  const cx = clamp(pt.x, bx.x0, bx.x1);
  const cz = clamp(pt.z, bx.z0, bx.z1);
  const dx = pt.x - cx;
  const dz = pt.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, nz: dz / d, pen: r - d };
  }
  const l = pt.x - bx.x0;
  const rr = bx.x1 - pt.x;
  const u = pt.z - bx.z0;
  const dd = bx.z1 - pt.z;
  const m = Math.min(l, rr, u, dd);
  if (m === l) return { nx: -1, nz: 0, pen: l + r };
  if (m === rr) return { nx: 1, nz: 0, pen: rr + r };
  if (m === u) return { nx: 0, nz: -1, pen: u + r };
  return { nx: 0, nz: 1, pen: dd + r };
}

/** Ком разбивается о цель: эффект и удаление. */
function shatter(sim: Sim, b: BallS, px: number, pz: number) {
  sim.puff(px, Math.max(b.y, 0.3), pz, 24 + Math.round(b.d * 24), 4.5, 3);
  sim.killBall(b);
}

/**
 * Ком против окружения: забор, крепости, блоки, снеговики.
 * Если скорость удара ≥ MIN_HIT и цель вражеская — урон цели, а ком теряет HP (разрушается, только если HP кончились — тогда true).
 * Иначе — просто упор (небольшой отскок).
 */
export function collideEnv(sim: Sim, b: BallS): boolean {
  const s = sim.s;
  const r = b.d / 2;
  const mx = 19.9 - r;
  const mz = 11.9 - r;
  if (b.x > mx) {
    b.x = mx;
    bounce(b, -1, 0, 0.35);
  } else if (b.x < -mx) {
    b.x = -mx;
    bounce(b, 1, 0, 0.35);
  }
  if (b.z > mz) {
    b.z = mz;
    bounce(b, 0, -1, 0.35);
  } else if (b.z < -mz) {
    b.z = -mz;
    bounce(b, 0, 1, 0.35);
  }

  for (let t = 0; t < 2; t++) {
    const g = s.gates[t];
    if (g.down) continue;
    const h = circleBox(b, r, gateBox(t));
    if (!h) continue;
    b.x += h.nx * h.pen;
    b.z += h.nz * h.pen;
    const vn = -(b.vx * h.nx + b.vz * h.nz);
    if (vn >= MIN_HIT && b.owner >= 0 && b.owner !== t) {
      const dmg = hitDmg(b, vn);
      sim.msg(`${TEAM[b.owner]}: разогнанный ком врезался в крепость! −${Math.round(dmg)}`);
      sim.damageGate(t, dmg, b.x - h.nx * r, b.z - h.nz * r);
      // любой ком разбивается при ударе о крепость
      shatter(sim, b, b.x - h.nx * r, b.z - h.nz * r);
      return true;
    }
    bounce(b, h.nx, h.nz, 0.2);
  }

  for (const bx of blockBoxes(sim)) {
    const h = circleBox(b, r, bx);
    if (!h) continue;
    b.x += h.nx * h.pen;
    b.z += h.nz * h.pen;
    const vn = -(b.vx * h.nx + b.vz * h.nz);
    if (vn >= MIN_HIT && b.owner >= 0 && b.owner !== bx.b.team) {
      damageBlock(sim, bx.b, hitDmg(b, vn));
      if (selfHit(sim, b, vn, b.x - h.nx * r, b.z - h.nz * r)) return true;
      bounce(b, h.nx, h.nz, 0.3);
      continue;
    }
    bounce(b, h.nx, h.nz, 0.2);
  }

  for (const sm of [...s.snowmen]) {
    const rr = sm.d[0] / 2 + r;
    let dx = b.x - sm.x;
    let dz = b.z - sm.z;
    let d = Math.hypot(dx, dz);
    if (d >= rr) continue;
    if (d < 1e-6) {
      dx = 1;
      dz = 0;
      d = 1;
    }
    const nx = dx / d;
    const nz = dz / d;
    b.x = sm.x + nx * rr;
    b.z = sm.z + nz * rr;
    const vn = -(b.vx * nx + b.vz * nz);
    if (vn >= MIN_HIT && b.owner >= 0 && b.owner !== sm.team) {
      sim.damageSnowman(sm, hitDmg(b, vn));
      if (selfHit(sim, b, vn, b.x - nx * r, b.z - nz * r)) return true;
      bounce(b, nx, nz, 0.3);
      continue;
    }
    bounce(b, nx, nz, 0.2);
  }
  return b.dead === true;
}

/**
 * Разогнанный ком давит игрока: тот не получает «урон», а наматывается на ком (sim.crush).
 * Давит того, кто НЕ является последним толкавшим ком (в т.ч. если ком перетолкал на тебя соперник).
 * Работает при любом способе разгона: хват + ходьба, ЛКМ-толчок, пинок, езда на коме.
 * Ком при этом остаётся целым и катится дальше.
 */
export function ballHitsPlayer(sim: Sim, b: BallS, q: PlayerS, margin = 0.04): boolean {
  if (b.dead || !isBig(b) || b.mode !== 0) return false;
  if (q.st !== 0 || q.inv > 0 || q.ride >= 0 || q.hop > 0 || b.owner < 0 || b.owner === q.id) return false;
  const v = ballSpeed(b);
  if (v < CRUSH_V) return false;
  const dx = q.x - b.x;
  const dz = q.z - b.z;
  const d = Math.hypot(dx, dz);
  if (d > b.d / 2 + PR + margin) return false;
  // ком должен двигаться в сторону игрока (или хотя бы не от него)
  if (d > 1e-4 && (b.vx * dx + b.vz * dz) / (d * v) < -0.2) return false;
  sim.crush(q, b, b.owner);
  b.hp -= 4;
  b.vx *= 0.93;
  b.vz *= 0.93;
  if (b.hp <= 0) sim.killBall(b);
  return true;
}

const DT = 1 / 60;

/**
 * Можно ли ухватить ком на лету. Медленный (≤ HAND_STOP_V) — всегда; ком, который катится ОТ игрока (или вбок),
 * — до скорости толкания: его можно догнать и продолжить толкать, а не «останавливать».
 */
export function canGrab(p: PlayerS, b: BallS) {
  const spd = ballSpeed(b);
  if (spd <= HAND_STOP_V) return true;
  const dx = b.x - p.x;
  const dz = b.z - p.z;
  const d = Math.hypot(dx, dz) || 1e-6;
  const vr = (b.vx * dx + b.vz * dz) / d;
  return spd <= PUSH_MAX + 0.6 && vr > -0.2;
}
const massK = (d: number) => 1 / (0.75 + 0.25 * d);
/** Сила нажима игрока: идёшь быстрее (Shift) — давишь сильнее (в перетягивании выигрывает тот, кто давит сильнее). */
const pushForce = (pvn: number) => {
  const f = clamp((pvn - 0.5) / 1.5, 0.4, 2.2);
  return f * f;
};

/**
 * Нагрузка на толкаемый ком: если впереди (по направлению толчка) вплотную стоят другие большие комы,
 * то толкаешь всю цепочку — ускорение падает пропорционально массе (d²) соседей, а основание стопки — как стена.
 */
function pushLoad(sim: Sim, b: BallS, ux: number, uz: number, seen: Set<number> = new Set()): number {
  seen.add(b.id);
  let extra = 0;
  for (const o of sim.s.balls) {
    if (o.dead || o.mode !== 0 || !isBig(o) || seen.has(o.id)) continue;
    const dx = o.x - b.x;
    const dz = o.z - b.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    if (d > (b.d + o.d) / 2 + 0.1) continue;
    if ((dx * ux + dz * uz) / d < 0.5) continue;
    const w = (o.d * o.d) / (b.d * b.d);
    extra += (sim.hasChild(o) ? 4 : 1) * w + pushLoad(sim, o, ux, uz, seen) * w * 0.7;
  }
  return extra;
}

/**
 * Игрок и большой ком.
 *  • без зажатого ПКМ ком не двигается (стена);
 *  • ПКМ-хват + идти вперёд — тяжёлый ком медленно и плавно набирает скорость до PUSH_MAX;
 *  • ком, летящий на игрока, — как стена (а если ком разогнан и не твой — давит).
 */
export function bigContact(sim: Sim, p: PlayerS, b: BallS, pt: { x: number; z: number }) {
  const r = b.d / 2;
  const rr = r + PR;
  let dx = b.x - pt.x;
  let dz = b.z - pt.z;
  let d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr) return;
  if (ballHitsPlayer(sim, b, p, 0)) return;
  if (d2 < 1e-8) {
    dx = -Math.sin(p.yaw);
    dz = -Math.cos(p.yaw);
    d2 = 1;
  }
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const nz = dz / d;
  const spd = ballSpeed(b);
  const bvn = b.vx * nx + b.vz * nz; // скорость кома «от игрока»
  const gripping = p.roll === b.id && p.st === 0;
  // ком, который держат руками и который не быстрее HAND_STOP_V, можно остановить — для него он не «стена»
  const handStop = gripping && spd <= HAND_STOP_V + 0.3;
  if (!handStop && (bvn < -1.0 || (spd > 4.5 && bvn < 1.0))) {
    // ком мчится на игрока / мимо него — как стена: игрока отодвигает
    pt.x = b.x - nx * rr;
    pt.z = b.z - nz * rr;
    return;
  }
  // ком — твёрдое тело: игрок никогда не заходит внутрь, а сдвинуть ком можно только скоростью (импульсом)
  pt.x = b.x - nx * rr;
  pt.z = b.z - nz * rr;
  if (!gripping) return; // без зажатого ПКМ большой ком не толкается — для игрока это тяжёлая стена
  const pvn = p.vx * nx + p.vz * nz;
  // единое толкание: давим на ком — разгоняем по ходу давления; ком едет навстречу — гасим (хват держит, даже если стоим)
  const pushing = pvn > 0.15;
  const opposing = bvn < -0.05;
  if (pushing || opposing) {
    // (если впереди упираются другие комы — толкаем всю цепочку, ускорение делится на массу)
    const load = 1 + 0.7 * pushLoad(sim, b, nx, nz);
    const pkA = packAcc(packOf(sim.snow.hAt(b.x, b.z)));
    const mk = (massK(b.d) / load) * pkA;
    if (pushing) {
      p.pc = 0.5;
      p.pr = Math.min(1, p.pr + DT * 0.5);
    }
    const cap = PUSH_MAX * (0.7 + 0.3 * massK(b.d)) * Math.max(0.55, 1 / (1 + 0.2 * (load - 1)));
    // чем сильнее (быстрее, с Shift) давит игрок — тем больше сила толчка; встречный ком гасится в 2.5 раза сильнее
    const acc = PUSH_ACC * mk * (0.45 + 0.55 * p.pr) * pushForce(pushing ? pvn : 2) * (bvn < 0 ? 2.5 : 1) * DT;
    let nv = Math.min(cap, bvn + acc);
    if (!pushing) nv = Math.min(nv, 0); // просто держим: ком можно остановить, но не разогнать
    if (bvn < nv) {
      b.vx += (nv - bvn) * nx;
      b.vz += (nv - bvn) * nz;
    }
    if (pushing) {
      // боковое движение кома тоже гасится давлением — ком идёт туда, куда его толкают
      const k = Math.max(0, 1 - 3 * mk * DT);
      const lx = b.vx - (b.vx * nx + b.vz * nz) * nx;
      const lz = b.vz - (b.vx * nx + b.vz * nz) * nz;
      b.vx -= lx * (1 - k);
      b.vz -= lz * (1 - k);
    }
    b.owner = p.id;
  }
  collideEnv(sim, b);
  // если ком упёрся — игрока выталкивает назад
  dx = b.x - pt.x;
  dz = b.z - pt.z;
  const d3 = Math.hypot(dx, dz);
  if (d3 < rr && d3 > 1e-6) {
    pt.x = b.x - (dx / d3) * rr;
    pt.z = b.z - (dz / d3) * rr;
  }
}

/**
 * Передача кома из «катящегося перед игроком» в физический большой: ком сразу получает текущую скорость
 * (не больше допустимой при толкании) и направление движения, а разгон толчка сохраняется —
 * игрок продолжает идти вперёд и толкать ком без остановки и «застревания».
 */
export function handoffToBig(p: PlayerS, b: BallS, ux: number, uz: number, speed: number) {
  const mk = massK(b.d);
  const cap = PUSH_MAX * (0.7 + 0.3 * mk);
  const v = Math.min(cap, Math.max(0, speed));
  b.vx = ux * v;
  b.vz = uz * v;
  b.owner = p.id;
  if (v > 0.3) {
    p.pc = Math.max(p.pc, 0.5); // толчок продолжается: верёвка не тормозит ком
    p.pr = Math.max(p.pr, 0.8); // разгон толкания уже набран
  }
}

/** Хват за большой ком (ПКМ): ком на «верёвке». Если его толкают вперёд — верёвка слабнет и не тормозит. */
export function gripUpdate(sim: Sim, p: PlayerS, b: BallS, dt: number) {
  const r = b.d / 2;
  const dx = b.x - p.x;
  const dz = b.z - p.z;
  const d = Math.hypot(dx, dz) || 1e-6;
  const minL = r + PR + 0.03;
  if (sim.s.players.some((q) => q.ride === b.id)) {
    // на коме стоит игрок — удержать его нельзя
    p.roll = -1;
    p.rmbMode = 0;
    p.gl = 0;
    return;
  }
  if (p.gl <= 0) p.gl = clamp(d, minL, r + PR + 0.8);
  if (p.gl < minL) p.gl = minL;
  const vr = (b.vx * dx + b.vz * dz) / d; // скорость кома от игрока
  // игрок идёт на ком вплотную — это толкание, даже если хват только что взят заново (pc ещё не набран)
  const pvn0 = (p.vx * dx + p.vz * dz) / d;
  const pressing = pvn0 > 0.5 && d < minL + 1.4;
  if (pressing) p.pc = Math.max(p.pc, 0.25);
  const pushed = vr > 0.8 || p.pc > 0;
  if (pushed) {
    // ком толкают от себя: верёвка травится, пока он не убежит слишком далеко
    p.gl = Math.max(p.gl, Math.min(d, minL + 1.9));
    if (d > minL + 2.2) {
      p.roll = -1;
      p.rmbMode = 0;
      p.gl = 0;
      p.regrab = 3; // если ПКМ всё ещё зажат — хват вернётся, когда догонишь ком
      return;
    }
    // пока игрок идёт на ком и продолжает давить, ком набирает скорость (толчок не заканчивается мгновенно)
    const pvn = (p.vx * dx + p.vz * dz) / d;
    const walking = Math.hypot(p.vx, p.vz) > 1.0;
    if ((pvn > 1.0 && d < minL + 1.4) || (p.pc > 0 && walking)) {
      p.pc = Math.max(p.pc, 0.25);
      p.pr = Math.min(1, p.pr + dt * 0.7);
      const load = 1 + 0.7 * pushLoad(sim, b, dx / d, dz / d);
      const pkA = packAcc(packOf(sim.snow.hAt(b.x, b.z)));
      const mk = (massK(b.d) / load) * pkA;
      const cap = PUSH_MAX * (0.7 + 0.3 * massK(b.d)) * Math.max(0.55, 1 / (1 + 0.2 * (load - 1)));
      if (vr < cap) {
        // против хода кома давление гасит его в 2.5 раза сильнее — то же толкание, только в другую сторону
        const k = (PUSH_ACC * 0.5 * mk * (0.45 + 0.55 * p.pr) * pushForce(pvn) * (vr < 0 ? 2.5 : 1) * dt) / d;
        b.vx += dx * k;
        b.vz += dz * k;
      }
    }
    b.owner = p.id;
    return;
  }
  // медленный ком уходит от игрока — не дёргаем верёвкой, пусть катится (догнать и толкнуть можно в любой момент)
  if (vr > 0.05 && ballSpeed(b) <= HAND_STOP_V && d < minL + 1.3) p.gl = Math.max(p.gl, d);
  if (d > p.gl + 1.3) {
    // ком вырвало (его ударили или он упёрся) — хват потерян
    p.roll = -1;
    p.rmbMode = 0;
    p.gl = 0;
    return;
  }
  if (d > p.gl + 0.015) {
    const vp = Math.min(DRAG_MAX, ((d - p.gl) / dt) * 0.6);
    b.vx = (-dx / d) * vp;
    b.vz = (-dz / d) * vp;
  }
  b.owner = p.id;
}

/** Ближайший большой ком перед игроком в пределах досягаемости удара. */
export function bigBallInReach(sim: Sim, p: PlayerS, reach = 0.8) {
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  let best: BallS | undefined;
  let bd = 1e9;
  for (const b of sim.s.balls) {
    if (b.dead || b.mode !== 0 || !isBig(b) || sim.hasChild(b)) continue;
    const dx = b.x - p.x;
    const dz = b.z - p.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    if (d - b.d / 2 - PR > reach) continue;
    if ((fx * dx + fz * dz) / d < 0.45) continue;
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}

/** ЛКМ-толчок по большому кому перед игроком: разгон. Возвращает true, если ком получил импульс. */
export function shoveBall(sim: Sim, p: PlayerS): boolean {
  const b = bigBallInReach(sim, p);
  if (!b) return false;
  launch(sim, p, b, 4, 0.5, "толчок");
  p.pushHit = true;
  return true;
}

/** Общий запуск кома ударом: направление — смесь взгляда и линии «игрок→ком». */
export function launch(sim: Sim, p: PlayerS, b: BallS, base: number, runK: number, what: string) {
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  let tx = b.x - p.x;
  let tz = b.z - p.z;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl;
  tz /= tl;
  let dx = fx * 0.5 + tx * 0.5;
  let dz = fz * 0.5 + tz * 0.5;
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl;
  dz /= dl;
  const run = Math.max(0, p.vx * dx + p.vz * dz);
  // новый удар прибавляется к текущему движению
  impulse(sim, b, dx, dz, base + runK * run, p.id);
  if (p.roll === b.id) {
    p.roll = -1;
    p.rmbMode = 0;
    p.gl = 0;
  }
  const v = ballSpeed(b);
  if (v >= MIN_HIT) sim.hint(p.id, `Ком разогнан (${what}): ${v.toFixed(1)} м/с — урон при ударе ≈ ${Math.round(hitDmg(b, v))}`);
  else sim.hint(p.id, `Слишком медленно (${v.toFixed(1)} м/с): для урона нужен разгон ≥ ${MIN_HIT} м/с — бей с разбега или ударь ещё раз`);
}

// ---------- движение больших комов ----------
export function updateBigBalls(sim: Sim, dt: number) {
  const s = sim.s;
  // комы, которые сейчас толкают (хват + толчок) и вся цепочка комов, упирающихся в них, — трение на них слабее (тянут «всей силой»)
  const driven = new Set<number>();
  for (const p of s.players) {
    if (p.st !== 0 || p.roll < 0 || p.pc <= 0) continue;
    const hb = sim.ball(p.roll);
    if (!hb || hb.mode !== 0 || !isBig(hb)) continue;
    let ux = hb.x - p.x;
    let uz = hb.z - p.z;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    const queue = [hb];
    driven.add(hb.id);
    while (queue.length) {
      const cur = queue.pop() as BallS;
      for (const o of s.balls) {
        if (o.dead || o.mode !== 0 || !isBig(o) || driven.has(o.id)) continue;
        const dx = o.x - cur.x;
        const dz = o.z - cur.z;
        const d = Math.hypot(dx, dz) || 1e-6;
        if (d > (cur.d + o.d) / 2 + 0.1 || (dx * ux + dz * uz) / d < 0.5) continue;
        driven.add(o.id);
        queue.push(o);
      }
    }
  }
  for (const b of s.balls) {
    if (b.dead || b.mode !== 0 || !isBig(b)) continue;
    if (sim.hasChild(b)) {
      // основание стопки неподвижно
      b.vx = b.vz = 0;
      b.spd = 0;
      b.px = b.x;
      b.pz = b.z;
      continue;
    }
    const r = b.d / 2;
    const holder = s.players.find((p) => p.roll === b.id && p.st === 0);
    const rider = s.players.some((p) => p.ride === b.id);
    let spd = ballSpeed(b);
    if (spd > 1e-4) {
      // трение о снег: глубокий снег тормозит, утоптанный и мокрый — почти нет
      const h = sim.groundY(b.x, b.z);
      const wet = sim.snow.wetAt(b.x, b.z);
      let dec = (0.45 + 2.6 * clamp(h / 0.7, 0, 1)) * (1 - 0.8 * wet) * (1 - 0.3 * packOf(h));
      if (holder) {
        // если ком не толкают, быстрый тормозит верёвка (остановка руками — это обычное толкание против хода)
        const hx = b.x - holder.x;
        const hz = b.z - holder.z;
        const hl = Math.hypot(hx, hz) || 1;
        const away = (b.vx * hx + b.vz * hz) / hl;
        if (holder.pc <= 0) {
          if (spd > HAND_STOP_V + 0.3 && away < 0.8) dec += 6;
        }
      }
      if (rider) dec *= 0.45;
      const pushedNow = driven.has(b.id);
      if (pushedNow) dec *= 0.4;
      const ns = Math.max(0, spd - dec * dt);
      if (ns < 0.04 && !pushedNow && !rider) {
        b.vx = 0;
        b.vz = 0;
      } else {
        b.vx *= ns / spd;
        b.vz *= ns / spd;
      }
      spd = ballSpeed(b);
    }
    if (spd > 0) {
      const n = Math.max(1, Math.ceil((spd * dt) / 0.12));
      const sdt = dt / n;
      for (let k = 0; k < n; k++) {
        b.x += b.vx * sdt;
        b.z += b.vz * sdt;
        if (collideEnv(sim, b)) break;
        for (const q of s.players) ballHitsPlayer(sim, b, q);
        if (b.dead) break;
      }
    } else {
      collideEnv(sim, b);
    }
    if (b.dead) continue;

    // фактическое перемещение: вращение, рост, след
    const mdx = b.x - b.px;
    const mdz = b.z - b.pz;
    const moved = Math.hypot(mdx, mdz);
    b.px = b.x;
    b.pz = b.z;
    b.spd = moved / dt;
    if (moved > 0.0005) {
      const ux = mdx / moved;
      const uz = mdz / moved;
      b.q = qNorm(qMul(qAxis(uz, 0, -ux, moved / r), b.q));
      const ahead = sim.snow.hAt(b.x + ux * r * 1.1, b.z + uz * r * 1.1);
      const fac = clamp(ahead / 0.3, 0.12, 1.6);
      const slow = ballSpeed(b) < MIN_HIT;
      const pk = packOf(ahead);
      healByRolling(b, moved, fac, pk); // катание лечит (на укатанном — слабее)
      const gain = Math.min(moved, 0.15) * 0.11 * fac * packGain(pk) * (slow ? 1 : 0.3);
      if (!b.ice && b.d < MAX_D && gain > 0) {
        const nd = Math.min(MAX_D, b.d + gain);
        b.hp += (nd - b.d) * 50;
        b.d = nd;
      }
      const lm = Math.hypot(b.x - b.lsx, b.z - b.lsz);
      if (lm > 0.09) {
        b.lsx = b.x;
        b.lsz = b.z;
        const nr = b.d / 2;
        sim.press(b.x, b.z, Math.max(0.12, Math.min(0.95, nr * 0.85)), 0.3, 0.025);
        if (fac > 0.4) sim.puff(b.x + ux * nr, ahead + 0.05, b.z + uz * nr, 2 + Math.round(nr * 3), 1.2, 1.2);
        // разогнанный ком «дымит» снегом — видно, что он опасен
        if (ballSpeed(b) >= MIN_HIT) sim.puff(b.x - ux * nr * 0.6, sim.groundY(b.x, b.z) + 0.2, b.z - uz * nr * 0.6, 6, 2.6, 1.8);
      }
    }
  }
  ballPairs(sim);
}

// ---------- ком против комов ----------
// • шар, который ≥30% меньше катящегося (любым способом: ногами сверху, хватом, пинком), раздавливается — это урон по HP;
// • остальные сталкиваются: урон каждому считается по разнице размеров и скоростей (кто больше и быстрее — тот бьёт сильнее),
//   оба шара расталкиваются по массе; если шары толкают друг на друга — выигрывает тот, кого толкают сильнее/массивнее.
function rollerOf(s: Sim["s"], b: BallS) {
  return s.players.find((p) => p.roll === b.id && p.st === 0);
}

function ballPairs(sim: Sim) {
  const s = sim.s;
  const g = s.balls.filter((b) => !b.dead && b.mode === 0 && b.d >= 0.25);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) pairCollide(sim, g[i], g[j], pass);
    }
  }
  // после расталкивания шары не должны остаться внутри забора / крепостей / блоков
  for (const b of g) if (!b.dead && isBig(b)) collideEnv(sim, b);
}

function pairCollide(sim: Sim, a: BallS, c: BallS, pass: number) {
  const s = sim.s;
  if (a.dead || c.dead) return;
  const dx = c.x - a.x;
  const dz = c.z - a.z;
  const rr = a.d / 2 + c.d / 2;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr || d2 < 1e-8) return;
  const d = Math.sqrt(d2);
  const nx = dx / d; // от a к c
  const nz = dz / d;
  const ov = rr - d;
  const aBig = isBig(a);
  const cBig = isBig(c);
  const ap = rollerOf(s, a);
  const cp = rollerOf(s, c);
  // скорость шара (малые катятся перед игроком — берём скорость игрока)
  const av = aBig ? { x: a.vx, z: a.vz } : ap ? { x: ap.vx, z: ap.vz } : { x: 0, z: 0 };
  const cv = cBig ? { x: c.vx, z: c.vz } : cp ? { x: cp.vx, z: cp.vz } : { x: 0, z: 0 };
  const ua = Math.max(0, av.x * nx + av.z * nz); // скорость a навстречу c
  const uc = Math.max(0, -(cv.x * nx + cv.z * nz)); // скорость c навстречу a
  const vrel = (av.x - cv.x) * nx + (av.z - cv.z) * nz; // сближение шаров вдоль нормали (>0 — сходятся)
  const sa = Math.hypot(av.x, av.z); // полные скорости шаров
  const sc = Math.hypot(cv.x, cv.z);

  // ---- давка: заметно меньший шар раздавливается ----
  const bg = a.d >= c.d ? a : c;
  const sm = bg === a ? c : a;
  if (bg.d >= MEDIUM_D && sm.d <= bg.d * CRUSH_RATIO + 1e-6 && !sim.hasChild(sm)) {
    const sgn = bg === a ? 1 : -1; // направление bg → sm
    const ub = bg === a ? ua : uc;
    const us = bg === a ? uc : ua;
    const spd = Math.max(ballSpeed(bg), bg.spd);
    const bgRoller = bg === a ? ap : cp;
    // ком должен ехать (сверху, хватом, после пинка — не важно) и хотя бы немного давить на шар
    // шары должны сходиться (если ком уезжает прочь или шары едут вместе — не давит)
    if (vrel >= 0.25 && ub >= 0.1 && (spd >= 0.3 || bgRoller)) {
      if (sm.cd <= 0) {
        sm.cd = 0.1;
        const sb = Math.max(spd, ub);
        const ss = bg === a ? sc : sa;
        const vr = Math.max(1.5, ub + us);
        const dmg = CRUSH_MUL * ballHitDmg(bg, sm, sb, ss, vr);
        const back = ballHitDmg(sm, bg, ss, sb, vr) * 0.5;
        sm.hp -= dmg;
        bg.hp -= back;
        if (bg.owner >= 0) sm.owner = bg.owner;
        sim.puff(sm.x, sm.y, sm.z, 10 + Math.round(sm.d * 24), 3, 2);
        bg.vx *= 0.98;
        bg.vz *= 0.98;
        if (sm.hp <= 0) sim.killBall(sm);
        if (bg.hp <= 0) sim.killBall(bg);
        if (sm.dead || bg.dead) return;
      }
      // выжившего отбрасываем с дороги (стопку — не сдвинуть: тогда ком упирается)
      const smRoller = sm === a ? ap : cp;
      if (isBig(sm) || smRoller) {
        const mv = sim.hasChild(sm) ? 0 : 1;
        sm.x += nx * sgn * ov * mv;
        sm.z += nz * sgn * ov * mv;
        if (!mv) {
          bg.x -= nx * sgn * ov;
          bg.z -= nz * sgn * ov;
        }
        if (smRoller && !isBig(sm)) {
          smRoller.x += nx * sgn * ov;
          smRoller.z += nz * sgn * ov;
        }
      } else {
        sm.x += nx * sgn * ov;
        sm.z += nz * sgn * ov;
      }
      return;
    }
  }

  // ---- обычное столкновение: расталкивание по массе ----
  // свободно двигаются большие комы и не катимые малые; катимый малый шар привязан к игроку (двигается игрок),
  // основание стопки неподвижно
  const free = (b: BallS, big: boolean, roller: PlayerS | undefined) => (sim.hasChild(b) ? 0 : big ? 1 / (b.d * b.d) : roller ? 0 : 1 / (b.d * b.d));
  let ia = free(a, aBig, ap);
  let ic = free(c, cBig, cp);
  if (ia + ic === 0) {
    // оба «закреплены» (катимые малые / стопки): расходятся поровну, основание стопки остаётся на месте
    ia = sim.hasChild(a) ? 0 : 1;
    ic = sim.hasChild(c) ? 0 : 1;
    if (ia + ic === 0) return;
  }
  const sum = ia + ic;
  const wa = ia / sum;
  const wc = ic / sum;
  a.x -= nx * ov * wa;
  a.z -= nz * ov * wa;
  c.x += nx * ov * wc;
  c.z += nz * ov * wc;
  // катимый малый шар привязан к игроку: игрок смещается вместе с шаром
  if (ap && !aBig) {
    ap.x -= nx * ov * wa;
    ap.z -= nz * ov * wa;
  }
  if (cp && !cBig) {
    cp.x += nx * ov * wc;
    cp.z += nz * ov * wc;
  }

  // импульс: только для больших комов (малые не имеют собственной скорости)
  if (aBig && cBig && vrel > 0 && pass === 0) {
    // медленное упирание (шары толкают друг на друга) — неупругое: идут вместе; быстрый удар — немного отскакивают
    const e = vrel < 1.0 ? 0 : 0.2;
    const jj = ((1 + e) * vrel) / (ia + ic);
    a.vx -= jj * ia * nx;
    a.vz -= jj * ia * nz;
    c.vx += jj * ic * nx;
    c.vz += jj * ic * nz;
    if (vrel >= 0.4) {
      // владелец «победившего» (того, кто быстрее/сильнее давит) становится владельцем соседа
      if (ua >= uc) {
        if (a.owner >= 0) c.owner = a.owner;
      } else if (c.owner >= 0) a.owner = c.owner;
    }
  } else if (aBig !== cBig && vrel > 0 && pass === 0) {
    // большой ком упирается в средний шар: немного гасится
    const big = aBig ? a : c;
    big.vx *= 0.9;
    big.vz *= 0.9;
  }

  // ---- урон: по разнице размеров и скоростей (учитывается, чем и как разогнан шар: хватом, пинком, ногами сверху) ----
  const vr = Math.max(0, vrel);
  if (vr >= 1.0 && a.cd <= 0 && c.cd <= 0) {
    a.cd = c.cd = 0.25;
    const toC = ballHitDmg(a, c, sa, sc, vr);
    const toA = ballHitDmg(c, a, sc, sa, vr);
    c.hp -= toC;
    a.hp -= toA;
    if (sa >= sc) {
      if (a.owner >= 0) c.owner = a.owner;
    } else if (c.owner >= 0) a.owner = c.owner;
    sim.puff((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 12 + Math.round(vr * 3), 3, 2.5);
    if (a.hp <= 0) sim.killBall(a);
    if (c.hp <= 0) sim.killBall(c);
  }
}
