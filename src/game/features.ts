// Новые механики: предметы (лопата, бутылка), блоки и стены, башни (нужен ледяной снежок), вода и лёд,
// закатывание тяжёлых комов на снеговика.
import type { Sim } from "./sim";
import { isBig, launch } from "./bigball";
import {
  BallS,
  BLOCK_HP,
  BLOCK_Y0,
  BlockS,
  EYE,
  ItemS,
  KIND_BOTTLE,
  KIND_SHOVEL,
  LARGE_D,
  MAX_STACK,
  MEDIUM_D,
  PlayerS,
  PR,
  SHOVEL_MAX,
  SNOW_RATIO,
  gateBox,
  snowmanSpheres,
} from "./types";

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export function pushOutBox(pt: { x: number; z: number }, r: number, bx: Box) {
  const cx = clamp(pt.x, bx.x0, bx.x1);
  const cz = clamp(pt.z, bx.z0, bx.z1);
  const dx = pt.x - cx;
  const dz = pt.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    pt.x = cx + (dx / d) * r;
    pt.z = cz + (dz / d) * r;
  } else {
    // центр внутри — выталкиваем к ближайшей грани
    const l = pt.x - bx.x0;
    const rr = bx.x1 - pt.x;
    const u = pt.z - bx.z0;
    const dd = bx.z1 - pt.z;
    const m = Math.min(l, rr, u, dd);
    if (m === l) pt.x = bx.x0 - r;
    else if (m === rr) pt.x = bx.x1 + r;
    else if (m === u) pt.z = bx.z0 - r;
    else pt.z = bx.z1 + r;
  }
  return true;
}

export const iceMul = (b: { ice: number }) => (b.ice ? 2 : 1);
export const ballDmg = (b: BallS) => b.d * 50 * iceMul(b);

// ---------- блоки ----------
export function stackCount(sim: Sim, ix: number, iz: number) {
  let n = 0;
  for (const b of sim.s.blocks) if (b.ix === ix && b.iz === iz) n++;
  return n;
}

export function blockBoxes(sim: Sim) {
  const out: (Box & { b: BlockS })[] = [];
  for (const b of sim.s.blocks) if (b.lv === 0) out.push({ b, x0: b.ix, x1: b.ix + 1, z0: b.iz, z1: b.iz + 1 });
  return out;
}

export function blockAtPoint(sim: Sim, x: number, y: number, z: number) {
  const lv = Math.floor(y - BLOCK_Y0);
  if (lv < 0 || lv >= MAX_STACK) return undefined;
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  return sim.s.blocks.find((b) => b.ix === ix && b.iz === iz && b.lv === lv);
}

export function damageBlock(sim: Sim, b: BlockS, amt: number) {
  if (!sim.s.blocks.includes(b)) return;
  b.hp -= amt;
  sim.puff(b.ix + 0.5, BLOCK_Y0 + b.lv + 0.5, b.iz + 0.5, 6, 2, 1.5);
  if (b.hp > 0) return;
  sim.s.blocks = sim.s.blocks.filter((o) => o !== b);
  for (const o of sim.s.blocks) if (o.ix === b.ix && o.iz === b.iz && o.lv > b.lv) o.lv--;
  sim.puff(b.ix + 0.5, BLOCK_Y0 + b.lv + 0.5, b.iz + 0.5, 22, 3, 2.5);
  sim.press(b.ix + 0.5, b.iz + 0.5, 0.8, -0.04);
}

export function towerAt(sim: Sim, ix: number, iz: number) {
  return sim.s.towers.find((t) => t.ix === ix && t.iz === iz);
}

// луч взгляда: что и где мы видим
export function rayTarget(sim: Sim, p: PlayerS, reach: number) {
  const ex = p.x;
  const ey = p.y + EYE;
  const ez = p.z;
  const cp = Math.cos(p.pitch);
  const dx = -Math.sin(p.yaw) * cp;
  const dy = Math.sin(p.pitch);
  const dz = -Math.cos(p.yaw) * cp;
  let last = { x: ex, y: ey, z: ez };
  for (let t = 0.3; t <= reach; t += 0.07) {
    const x = ex + dx * t;
    const y = ey + dy * t;
    const z = ez + dz * t;
    const bk = blockAtPoint(sim, x, y, z);
    if (bk) return { kind: "block" as const, blk: bk, last, hit: { x, y, z } };
    if (Math.abs(x) > 19.95 || Math.abs(z) > 11.95) return { kind: "none" as const, blk: undefined, last, hit: last };
    if (y < sim.snow.hAt(x, z)) return { kind: "ground" as const, blk: undefined, last, hit: { x, y, z } };
    last = { x, y, z };
  }
  return { kind: "none" as const, blk: undefined, last, hit: last };
}

function cellBox(ix: number, iz: number): Box {
  return { x0: ix, x1: ix + 1, z0: iz, z1: iz + 1 };
}

export function placeBlock(sim: Sim, p: PlayerS, it: ItemS) {
  if (it.v < 1) {
    sim.hint(p.id, "Мало снега на лопате: держи ПКМ и иди по снегу, глядя вниз");
    return;
  }
  const r = rayTarget(sim, p, 5.5);
  if (r.kind === "none") {
    sim.hint(p.id, "Посмотри на землю или блок, куда ставить");
    return;
  }
  const ix = Math.floor(r.last.x);
  const iz = Math.floor(r.last.z);
  if (ix < -20 || ix > 19 || iz < -12 || iz > 11) return;
  const box = cellBox(ix, iz);
  for (let t = 0; t < 2; t++) {
    const g = gateBox(t);
    if (box.x1 > g.x0 - 0.2 && box.x0 < g.x1 + 0.2 && box.z1 > g.z0 - 0.2 && box.z0 < g.z1 + 0.2) {
      sim.hint(p.id, "Рядом с крепостью строить нельзя");
      return;
    }
  }
  const n = stackCount(sim, ix, iz);
  if (n >= MAX_STACK) {
    sim.hint(p.id, "Максимальная высота — 3 блока");
    return;
  }
  if (towerAt(sim, ix, iz)) {
    sim.hint(p.id, "На башню блоки не ставят");
    return;
  }
  if (sim.s.blocks.length >= 90) {
    sim.hint(p.id, "На поле слишком много блоков");
    return;
  }
  if (n === 0) {
    for (const q of sim.s.players) {
      if (q.st === 3) continue;
      if (pushOutBox({ x: q.x, z: q.z }, PR + 0.02, box)) {
        sim.hint(p.id, "Там кто-то стоит");
        return;
      }
    }
  }
  for (const sm of sim.s.snowmen) {
    if (Math.hypot(sm.x - (ix + 0.5), sm.z - (iz + 0.5)) < sm.d[0] / 2 + 0.75) {
      sim.hint(p.id, "Мешает снеговик");
      return;
    }
  }
  it.v -= 1;
  sim.s.blocks.push({ id: sim.nid++, ix, iz, lv: n, team: p.id, hp: BLOCK_HP });
  if (n === 0) sim.press(ix + 0.5, iz + 0.5, 0.75, 0.07, 0.02);
  sim.puff(ix + 0.5, BLOCK_Y0 + n + 0.5, iz + 0.5, 14, 2, 1.8);
}

// ---------- башни ----------
export function tryTowerPlace(sim: Sim, p: PlayerS, b: BallS) {
  if (b.d >= MEDIUM_D) return false;
  const r = rayTarget(sim, p, 3.6);
  if (r.kind !== "block" || !r.blk) return false;
  const { ix, iz } = r.blk;
  if (stackCount(sim, ix, iz) !== 2) return false;
  if (towerAt(sim, ix, iz)) {
    sim.hint(p.id, "Башня уже заряжена");
    return true;
  }
  if (!b.ice) {
    sim.hint(p.id, sim.s.water ? "Для башни нужен именно ЛЕДЯНОЙ снежок: заморозь его водой (ПКМ с бутылкой). Обычный не подходит" : "Для башни нужен ледяной снежок, а воды в этой игре нет — обычный не подходит");
    return true;
  }
  sim.s.towers.push({ id: sim.nid++, ix, iz, team: p.id, ice: b.ice, d: Math.max(0.2, b.d), cd: 1.2, yaw: p.yaw, aim: 0 });
  b.dead = true;
  p.held = -1;
  sim.puff(ix + 0.5, BLOCK_Y0 + 2.2, iz + 0.5, 16, 2, 2);
  sim.msg(`${p.id === 0 ? "Зелёные" : "Оранжевые"}: построена башня — она обстреливает вражеских снеговиков`);
  return true;
}

function aimBallistic(dx: number, dy: number, dz: number, v: number) {
  const g = 9.8;
  const h = Math.hypot(dx, dz) || 0.01;
  const v2 = v * v;
  const disc = v2 * v2 - g * (g * h * h + 2 * dy * v2);
  const ang = disc < 0 ? 0.8 : Math.atan2(v2 - Math.sqrt(disc), g * h);
  return { vx: (dx / h) * Math.cos(ang) * v, vy: Math.sin(ang) * v, vz: (dz / h) * Math.cos(ang) * v, ang };
}

export function updateTowers(sim: Sim, dt: number) {
  const s = sim.s;
  for (const t of [...s.towers]) {
    if (stackCount(sim, t.ix, t.iz) < 2) {
      s.towers = s.towers.filter((o) => o !== t);
      sim.puff(t.ix + 0.5, BLOCK_Y0 + 1.8, t.iz + 0.5, 20, 3, 2.5);
      sim.msg("Башня разрушена");
      continue;
    }
    t.cd = Math.max(0, t.cd - dt);
    const tx = t.ix + 0.5;
    const tz = t.iz + 0.5;
    const ty = BLOCK_Y0 + 2 + t.d / 2;
    let best: (typeof s.snowmen)[number] | undefined;
    let bd = 14;
    for (const sm of s.snowmen) {
      if (sm.team === t.team) continue;
      const d = Math.hypot(sm.x - tx, sm.z - tz);
      if (d < bd) {
        bd = d;
        best = sm;
      }
    }
    if (!best) continue;
    const sp = snowmanSpheres(best.d, sim.groundY(best.x, best.z));
    const tgt = sp[Math.min(1, sp.length - 1)];
    const dx = best.x - tx;
    const dz = best.z - tz;
    const dy = tgt.y - ty;
    t.yaw = Math.atan2(-dx, -dz);
    if (t.cd > 0) continue;
    t.cd = t.ice ? 1.0 : 1.3;
    const a = aimBallistic(dx, dy, dz, 15);
    t.aim = a.ang;
    const b = sim.newBall(tx, tz, t.d);
    b.mode = 2;
    b.owner = t.team;
    b.tw = 1;
    b.ice = t.ice;
    b.x = tx - Math.sin(t.yaw) * 0.3;
    b.z = tz - Math.cos(t.yaw) * 0.3;
    b.y = ty;
    b.vx = a.vx + (Math.random() - 0.5) * 0.5;
    b.vy = a.vy;
    b.vz = a.vz + (Math.random() - 0.5) * 0.5;
    sim.puff(b.x, b.y, b.z, 5, 1.5, 1);
  }
}

// ---------- предметы ----------
export function newItem(sim: Sim, kind: number, x: number, z: number, y = 0, mode = 0): ItemS {
  const it: ItemS = { id: sim.nid++, kind, x, y: y || sim.groundY(x, z) + 0.05, z, vy: 0, mode, holder: -1, v: kind === KIND_BOTTLE ? 1 : 0 };
  sim.s.items.push(it);
  return it;
}

export function itemOf(sim: Sim, p: PlayerS) {
  if (p.item <= 0) return undefined;
  return sim.s.items.find((i) => i.id === p.itemId && !i.dead);
}

export function updateItems(sim: Sim, dt: number) {
  const s = sim.s;
  for (const it of s.items) {
    if (it.dead) continue;
    if (it.mode === 1) {
      const p = s.players[it.holder];
      if (!p || p.itemId !== it.id || p.item !== it.kind) {
        it.mode = 0;
        it.holder = -1;
        continue;
      }
      it.x = p.x;
      it.y = p.y + 0.8;
      it.z = p.z;
    } else if (it.mode === 2) {
      it.vy -= 9.8 * dt;
      it.y += it.vy * dt;
      const gy = sim.groundY(it.x, it.z) + 0.05;
      if (it.y <= gy) {
        it.y = gy;
        it.vy = 0;
        it.mode = 0;
        sim.puff(it.x, gy + 0.1, it.z, 16, 2.2, 2.2);
        sim.press(it.x, it.z, 0.45, 0.06, 0.02);
      }
    } else {
      const gy = sim.groundY(it.x, it.z) + 0.05;
      it.y += (gy - it.y) * Math.min(1, dt * 10);
    }
  }
  if (s.items.some((i) => i.dead)) s.items = s.items.filter((i) => !i.dead);
  if (s.water) {
    sim.waterT -= dt;
    if (sim.waterT <= 0) {
      sim.waterT = 22 + Math.random() * 12;
      if (s.items.filter((i) => i.kind === KIND_BOTTLE).length < 2) {
        const x = (Math.random() * 2 - 1) * 11;
        const z = (Math.random() * 2 - 1) * 8;
        newItem(sim, KIND_BOTTLE, x, z, 18, 2);
        sim.msg("Сверху падает бутылка с водой!");
      }
    }
  }
}

function takeItem(sim: Sim, p: PlayerS, it: ItemS) {
  it.mode = 1;
  it.holder = p.id;
  p.item = it.kind;
  p.itemId = it.id;
  p.rmbMode = 0;
  p.swingT = 0;
  sim.puff(p.x, p.y + 0.8, p.z, 6, 1, 1);
  if (it.kind === KIND_SHOVEL) sim.hint(p.id, "Лопата: ПКМ держать и идти — набрать снег · ПКМ клик — блок · ЛКМ — удар · E — бросить");
  else sim.hint(p.id, "Вода: ПКМ по шару — заморозить · ПКМ держать на снег — полить · F — выпить · E — бросить");
}

export function dropItem(sim: Sim, p: PlayerS) {
  const it = itemOf(sim, p);
  p.item = 0;
  p.itemId = -1;
  if (p.rmbMode >= 4) p.rmbMode = 0;
  p.swingT = 0;
  if (!it) return;
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const pt = { x: clamp(p.x + fx * 0.9, -19, 19), z: clamp(p.z + fz * 0.9, -11, 11) };
  for (const bx of blockBoxes(sim)) pushOutBox(pt, 0.3, bx);
  for (let t = 0; t < 2; t++) if (!sim.s.gates[t].down) pushOutBox(pt, 0.3, gateBox(t));
  it.x = pt.x;
  it.z = pt.z;
  it.y = p.y + 1.0;
  it.vy = 1.0;
  it.mode = 2;
  it.holder = -1;
}

export function onUsePress(sim: Sim, p: PlayerS) {
  if (p.item > 0) {
    dropItem(sim, p);
    return;
  }
  if (p.held >= 0 || p.roll >= 0) {
    sim.hint(p.id, "Руки заняты шаром — сначала положи его");
    return;
  }
  let best: ItemS | undefined;
  let bd = 2.8;
  for (const it of sim.s.items) {
    if (it.dead || it.mode === 1) continue;
    const d = Math.hypot(it.x - p.x, it.z - p.z);
    if (d < bd) {
      bd = d;
      best = it;
    }
  }
  if (best) {
    takeItem(sim, p, best);
    return;
  }
  const o = sim.s.players[1 - p.id];
  if (o.item > 0 && o.st === 0 && Math.hypot(o.x - p.x, o.z - p.z) < 2.3) sim.hint(p.id, "Держи E рядом с соперником, чтобы отнять предмет");
}

export function onUseHold(sim: Sim, p: PlayerS, use: boolean, dt: number) {
  const o = sim.s.players[1 - p.id];
  const can = use && p.st === 0 && p.item === 0 && p.held < 0 && p.roll < 0 && o.st === 0 && o.item > 0 && Math.hypot(o.x - p.x, o.z - p.z) < 2.3;
  if (can) {
    p.useT += dt;
    if (p.useT >= 0.9) {
      p.useT = 0;
      const it = itemOf(sim, o);
      o.item = 0;
      o.itemId = -1;
      if (o.rmbMode >= 4) o.rmbMode = 0;
      o.stag = 0.35;
      o.swingT = 0;
      if (it) takeItem(sim, p, it);
      sim.hint(o.id, "У тебя отняли предмет!");
    }
  } else p.useT = Math.max(0, p.useT - dt * 3);
}

// ---------- удары ----------
export function strike(sim: Sim, p: PlayerS, kx: number, kz: number, dmg: number, rad: number, J = 0, runK = 0, what = "удар") {
  const gy = sim.snow.hAt(kx, kz);
  sim.press(kx, kz, 0.3, 0.06, 0.02);
  sim.puff(kx, gy + 0.1, kz, 10, 2.5, 1.5);
  for (const b of sim.s.balls) {
    if (b.dead || b.mode === 1 || b.mode === 2) continue;
    const d = Math.hypot(b.x - kx, b.z - kz);
    if (d < b.d / 2 + rad && b.y - b.d / 2 < p.y + 0.9) {
      b.hp -= dmg;
      sim.puff(b.x, b.y, b.z, 8, 2.5, 1.8);
      if (b.hp <= 0) {
        sim.killBall(b);
        continue;
      }
      // большой ком: удар разгоняет его (скорость зависит от силы удара и разбега)
      if (J > 0 && b.mode === 0 && isBig(b) && !sim.hasChild(b)) launch(sim, p, b, J, runK, what);
    }
  }
  for (const sm of [...sim.s.snowmen]) {
    if (Math.hypot(sm.x - kx, sm.z - kz) < sm.d[0] / 2 + rad) sim.damageSnowman(sm, dmg);
  }
  for (const bx of blockBoxes(sim)) {
    const cx = clamp(kx, bx.x0, bx.x1);
    const cz = clamp(kz, bx.z0, bx.z1);
    if (Math.hypot(kx - cx, kz - cz) < rad * 0.9) damageBlock(sim, bx.b, dmg);
  }
}

export function doSwing(sim: Sim, p: PlayerS) {
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  strike(sim, p, p.x + fx * 1.0, p.z + fz * 1.0, 18, 0.7, 12, 0.9, "удар лопатой");
}

// ---------- лопата: набор снега ----------
export function scoop(sim: Sim, p: PlayerS, it: ItemS, dt: number) {
  p.scoopT = Math.max(0, p.scoopT - dt);
  if (p.pitch > -0.2 || p.spd < 0.35 || !p.onGround) return;
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const px = p.x + fx * 0.7;
  const pz = p.z + fz * 0.7;
  const hh = sim.snow.hAt(px, pz);
  const fac = clamp(hh / 0.3, 0.08, 1.5);
  it.v = Math.min(SHOVEL_MAX, it.v + p.spd * dt * 0.6 * fac);
  p.scoopT = 0.2;
  p.scoopAcc += p.spd * dt;
  if (p.scoopAcc > 0.4) {
    p.scoopAcc = 0;
    sim.press(px, pz, 0.45, 0.045, 0.01);
    sim.puff(px, hh + 0.05, pz, 4, 1.4, 1.4);
  }
}

// ---------- бутылка ----------
function checkEmpty(sim: Sim, p: PlayerS, it: ItemS) {
  if (it.v >= 0.02) return;
  it.dead = true;
  p.item = 0;
  p.itemId = -1;
  p.rmbMode = 0;
  sim.puff(p.x, p.y + 0.9, p.z, 10, 1.5, 1.5);
  sim.hint(p.id, "Вода закончилась");
}

export function drink(sim: Sim, p: PlayerS) {
  const it = itemOf(sim, p);
  if (!it || it.kind !== KIND_BOTTLE) return;
  if (p.hp >= 99.5) {
    sim.hint(p.id, "Здоровье и так полное");
    return;
  }
  const use = Math.min(it.v, (100 - p.hp) / 70);
  p.hp = Math.min(100, p.hp + use * 70);
  it.v -= use;
  p.drinkT = 0.7;
  sim.hint(p.id, `+${Math.round(use * 70)} HP`);
  sim.puff(p.x, p.y + 1, p.z, 8, 1, 1.5);
  checkEmpty(sim, p, it);
}

export function freezeCost(d: number) {
  return Math.min(1, 0.12 + d * 0.55);
}

// true — ПКМ ушёл на заморозку шара
export function tryFreeze(sim: Sim, p: PlayerS, it: ItemS) {
  const b = sim.pickBall(p, 3.0, false);
  if (!b) return false;
  if (b.ice) {
    sim.hint(p.id, "Этот шар уже ледяной");
    return true;
  }
  const cost = freezeCost(b.d);
  if (it.v < cost - 1e-6) {
    sim.hint(p.id, `Не хватает воды: нужно ${Math.round(cost * 100)}%, есть ${Math.round(it.v * 100)}%`);
    return true;
  }
  it.v -= cost;
  b.ice = 1;
  b.hp *= 2;
  sim.puff(b.x, b.y, b.z, 18 + Math.round(b.d * 20), 2.5, 2);
  sim.hint(p.id, "Шар заморожен: ×2 урон и ×2 прочность");
  checkEmpty(sim, p, it);
  return true;
}

export function pour(sim: Sim, p: PlayerS, it: ItemS, dt: number) {
  p.scoopT = Math.max(0, p.scoopT - dt);
  if (p.pitch > -0.1) return;
  const r = rayTarget(sim, p, 4.8);
  if (r.kind === "none") return;
  const pt = r.kind === "ground" ? r.hit : r.last;
  p.scoopT = 0.2;
  p.scoopAcc += dt;
  if (p.scoopAcc < 0.1) return;
  p.scoopAcc = 0;
  it.v -= 0.011;
  sim.snow.wetStamp(pt.x, pt.z, 0.75, 0.5);
  sim.events.push(["w", +pt.x.toFixed(2), +pt.z.toFixed(2), 0.75, 0.5]);
  sim.puff(pt.x, sim.snow.hAt(pt.x, pt.z) + 0.05, pt.z, 2, 0.8, 0.6);
  checkEmpty(sim, p, it);
}

// ---------- скольжение ----------
export function slipFall(sim: Sim, p: PlayerS) {
  const l = Math.hypot(p.vx, p.vz) || 1;
  const sp = Math.min(4.2, p.spd);
  sim.knockdown(p, p.vx / l, p.vz / l, sp);
  p.hp = Math.max(1, p.hp - 6);
  p.hurtT = 0.3;
  sim.hint(p.id, "Поскользнулся на льду!");
}

// ---------- шары ----------
export function crushBalls(sim: Sim, a: BallS, c: BallS, ar: boolean, cr: boolean) {
  let cru: BallS | undefined;
  let oth: BallS | undefined;
  if (ar && !cr) {
    cru = a;
    oth = c;
  } else if (cr && !ar) {
    cru = c;
    oth = a;
  } else if (ar && cr) {
    if (a.d >= c.d * 1.15) {
      cru = a;
      oth = c;
    } else if (c.d >= a.d * 1.15) {
      cru = c;
      oth = a;
    }
  }
  if (!cru || !oth) return;
  if (cru.spd < 0.5 || cru.d < MEDIUM_D || cru.d < oth.d * 1.1 || oth.cd > 0) return;
  oth.cd = 0.25;
  oth.hp -= cru.d * 90 * iceMul(cru);
  cru.hp -= oth.d * 8 * iceMul(oth);
  sim.puff(oth.x, oth.y, oth.z, 10 + Math.round(oth.d * 20), 3, 2);
  if (oth.hp <= 0) sim.killBall(oth);
  if (cru.hp <= 0) sim.killBall(cru);
}

export function findRollTarget(sim: Sim, b: BallS) {
  let best: BallS | undefined;
  let bd = 1e9;
  for (const o of sim.s.balls) {
    if (o.dead || o.id === b.id || (o.mode !== 0 && o.mode !== 3)) continue;
    if (sim.s.balls.some((c) => !c.dead && c.below === o.id)) continue;
    if (sim.s.players.some((q) => q.ride === o.id)) continue;
    const d = Math.hypot(o.x - b.x, o.z - b.z);
    if (d < o.d / 2 + b.d / 2 + 0.5 && d < bd) {
      bd = d;
      best = o;
    }
  }
  if (!best) return undefined;
  let root = best;
  while (root.below >= 0) {
    const nr = sim.ball(root.below);
    if (!nr) break;
    root = nr;
  }
  const chain: BallS[] = [root];
  for (;;) {
    const last = chain[chain.length - 1];
    const child = sim.s.balls.find((c) => !c.dead && c.below === last.id);
    if (!child) break;
    chain.push(child);
  }
  let reason = "";
  if (chain.length >= 3) reason = "Снеговик уже собран";
  else if (b.d > best.d * SNOW_RATIO + 1e-6) reason = "Верхний шар должен быть минимум на 15% меньше нижнего";
  return { target: best, chain, ok: reason === "", reason };
}

export function tryRollOnto(sim: Sim, p: PlayerS, b: BallS) {
  if (b.d < LARGE_D) return false;
  const f = findRollTarget(sim, b);
  if (!f) return false;
  if (!f.ok) {
    sim.hint(p.id, f.reason);
    return false;
  }
  const top = f.chain[f.chain.length - 1];
  b.mode = 3;
  b.below = top.id;
  b.holder = -1;
  f.chain.push(b);
  sim.puff(top.x, top.y + top.d / 2, top.z, 10, 1.2, 1.2);
  if (f.chain.length === 3) sim.makeSnowman(f.chain, p.id);
  return true;
}
