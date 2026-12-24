export const BX = 19.7; // границы площадки для центров объектов
export const BZ = 11.7;
export const GATE_X0 = 17.6;
export const GATE_X1 = 20.3;
export const GATE_HZ = 4;
export const GATE_HP = 600;
export const EYE = 1.0;
export const PR = 0.3; // радиус ребёнка
export const KID_H = 1.1;
export const MAX_D = 2.2;
export const MEDIUM_D = 0.3;
export const LARGE_D = 0.75;
export const BLOCK_HP = 160;
export const BLOCK_Y0 = 0.1; // низ нижнего блока
export const MAX_STACK = 3;
export const SHOVEL_MAX = 6; // сколько блоков помещается на лопату
export const KIND_SHOVEL = 1;
export const SNOW_RATIO = 0.85; // каждый следующий шар снеговика должен быть минимум на 15% меньше нижнего
// --- большие шары (физика с инерцией) ---
export const MIN_HIT = 3.5; // минимальная скорость кома, при которой удар наносит урон
export const PUSH_MAX = 3.0; // макс. скорость кома, когда его толкают с хватом (ПКМ) и идут вперёд
export const PUSH_ACC = 2.4; // ускорение кома (м/с²) при толкании с хватом
export const DRAG_MAX = 2.4; // макс. скорость кома на верёвке (при перетаскивании)
export const CRUSH_V = 1.5; // с какой скорости ком давит игрока (медленный ком ≤1.5 м/с можно остановить руками)
export const CRUSH_RATIO = 0.7; // ком давит шары, которые не больше 70% его диаметра (на 30% меньше)
export const CLIMB_TIME = 5; // сколько секунд держать пробел + ПКМ, чтобы забраться на ком
export const STUN_TIME = 10; // оглушение после падения с кома
export const RIDE_V = 6.2; // скорость кома под ногами
export const HOP_TIME = 0.4; // прыжок с кома на ком
export const BALL_MAX_V = 13; // предел скорости кома после разгона
export const HAND_STOP_V = 1.5; // ком медленнее этой скорости можно ухватить (ПКМ) и постепенно остановить руками
export const SPEED_K = 1.5; // вклад скорости в урон между шарами (чем быстрее шар, тем больше урона он наносит)
export const SIZE_K = 3.0; // вклад разницы размеров (крепость) — коэффициенты по крепости больше скоростного
export const TOUGH_K = 2.5; // сопротивление урону: чем крупнее шар, тем он крепче
export const HIT_K = 10; // (+25%) // базовый урон при столкновении шаров
export const CRUSH_MUL = 3; // множитель урона, когда ком давит заметно меньший шар
export const PACK_H = 0.25; // высота снега, ниже которой он считается укатанным
export const PACK_ACC = 0.7; // насколько быстрее разгоняется ком по укатанному снегу (+70% при полностью утоптанном)
export const PACK_GAIN = 0.65; // насколько меньше массы набирает ком на укатанном снегу
export const PACK_HEAL = 0.7; // насколько меньше лечится ком на укатанном снегу
export const HEAL_PER_M = 5; // сколько HP кома восстанавливается за метр катания
export const isBigD = (d: number) => d >= LARGE_D;
export const KIND_BOTTLE = 2;
export const RMB_BLOCK = 6; // rmbMode: стойка блока
export const BLOCK_DMG = 0.5; // блок режет урон снежка вдвое
export const BLOCK_CONE = 0.5; // cos угла защиты (±60° от направления взгляда)
export const PARRY_WIN = 0.22; // окно идеального парирования после нажатия ПКМ, сек
export const PARRY_LOCK = 0.9; // перезарядка окна парирования, сек
export const BLOCK_SPEED = 0.5; // множитель скорости ходьбы в блоке

export interface Input {
  mx: number;
  mz: number;
  yaw: number;
  pitch: number;
  sprint: boolean;
  jump: boolean; // пробел удерживается
  lmb: boolean;
  rmb: boolean;
  jumpC: number;
  lmbC: number;
  rmbC: number;
  kickC: number;
  use: boolean;
  useC: number;
  drinkC: number;
}

export function newInput(yaw = 0): Input {
  return { mx: 0, mz: 0, yaw, pitch: 0, sprint: false, jump: false, lmb: false, rmb: false, jumpC: 0, lmbC: 0, rmbC: 0, kickC: 0, use: false, useC: 0, drinkC: 0 };
}

// st: 0 — на ногах, 1 — упал, 2 — выбит, 3 — размотан комом
export interface PlayerS {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  stam: number;
  st: number;
  stT: number;
  held: number;
  roll: number;
  charge: number; // -1 если не заряжает бросок
  pushT: number;
  pushCd: number;
  pushHit: boolean;
  kickT: number;
  kickCd: number;
  kickDone: boolean;
  throwT: number;
  stag: number;
  inv: number;
  hurtT: number;
  gripT: number;
  step: number;
  foot: number;
  onGround: boolean;
  spd: number;
  fdx: number;
  fdz: number;
  attach: number;
  ax: number;
  ay: number;
  az: number;
  nx: number;
  ny: number;
  nz: number;
  rmbMode: number;
  rmbT: number;
  lmbDown: boolean;
  rmbDown: boolean;
  lJ: number;
  lL: number;
  lR: number;
  lK: number;
  kills: number;
  item: number; // 0 — пусто, 1 — лопата, 2 — бутылка
  itemId: number;
  swingT: number;
  swingCd: number;
  swingDone: boolean;
  useT: number;
  drinkT: number;
  scoopT: number;
  scoopAcc: number;
  slip: number;
  bx: number; // направление головы в системе кома (когда намотало)
  by: number;
  bz: number;
  hx: number;
  hy: number;
  hz: number;
  lU: number;
  lD: number;
  gl: number; // длина «хвата» за большой ком (0 — ещё не задана)
  pc: number; // таймер: недавно толкал большой ком с хватом
  pr: number; // разгон толкания 0..1
  regrab: number; // время, в течение которого хват восстанавливается сам (если ПКМ всё ещё зажат)
  ride: number; // id кома, на котором стоит игрок (-1 — нет)
  climb: number; // секунд прогресса взбирания на ком
  stun: number; // оставшееся оглушение, сек
  hop: number; // таймер прыжка с кома на ком
  ox: number; // старт прыжка
  oy: number;
  oz: number;
  parryT: number; // окно парирования (сек) после нажатия ПКМ в стойке блока
  parryLock: number; // защита от спама: пока > 0, новое нажатие ПКМ окна парирования не даёт
  blkFx: number; // вспышка при блоке (для эффекта)
  catchFx: number; // вспышка при поимке снежка
}

export interface BallS {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  d: number;
  hp: number;
  mode: number; // 0 земля, 1 в руках, 2 летит, 3 в стопке
  holder: number;
  below: number;
  owner: number;
  q: number[];
  lsx: number;
  lsz: number;
  px: number; // позиция на прошлом шаге (для вращения/роста)
  pz: number;
  spd: number;
  cd: number;
  ice: number;
  tw?: number;
  dead?: boolean;
}

export interface SnowmanS {
  id: number;
  team: number;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  d: number[];
  ice: number[];
  dmg: number;
  atk: number;
  wt: number;
  lsx: number;
  lsz: number;
}

export interface ItemS {
  id: number;
  kind: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  mode: number; // 0 на земле, 1 в руках, 2 падает
  holder: number;
  v: number; // лопата: блоков набрано; бутылка: воды (0..1)
  dead?: boolean;
}

export interface BlockS {
  id: number;
  ix: number;
  iz: number;
  lv: number;
  team: number;
  hp: number;
}

export interface TowerS {
  id: number;
  ix: number;
  iz: number;
  team: number;
  ice: number;
  d: number;
  cd: number;
  yaw: number;
  aim: number;
}

export interface GateS {
  hp: number;
  max: number;
  down: boolean;
  rebuildT: number;
  cd: number;
}

export interface GameState {
  t: number;
  players: PlayerS[];
  balls: BallS[];
  snowmen: SnowmanS[];
  gates: GateS[];
  scores: number[];
  items: ItemS[];
  blocks: BlockS[];
  towers: TowerS[];
  water: boolean;
}

export function hpOf(d: number) {
  return Math.max(5, d * 50);
}

export const ballMaxHp = (b: { d: number; ice: number }) => hpOf(b.d) * (b.ice ? 2 : 1);

export function gateBox(t: number) {
  return t === 0
    ? { x0: -GATE_X1, x1: -GATE_X0, z0: -GATE_HZ, z1: GATE_HZ }
    : { x0: GATE_X0, x1: GATE_X1, z0: -GATE_HZ, z1: GATE_HZ };
}

export function gateScale(g: GateS) {
  return g.down ? 0.12 : 0.3 + 0.7 * (g.hp / g.max);
}

// центры шаров снеговика
export function snowmanSpheres(d: number[], gy: number) {
  const out: { y: number; r: number }[] = [];
  let y = gy;
  for (let i = 0; i < d.length; i++) {
    const r = d[i] / 2;
    if (i === 0) y = gy + r - 0.02;
    else y += (d[i - 1] / 2 + r) * 0.88;
    out.push({ y, r });
  }
  return out;
}
