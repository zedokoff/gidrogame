import { Snow } from "./snow";
import { ballSpeed, bigBallInReach, canGrab, bigContact, gripUpdate, handoffToBig, healByRolling, isBig, packGain, packOf, shoveBall, updateBigBalls } from "./bigball";
import { fallOff, isRidden, syncRider, updateClimb, updateRide } from "./ride";
import {
  BX,
  BZ,
  EYE,
  GATE_HP,
  GameState,
  BallS,
  GateS,
  Input,
  LARGE_D,
  MAX_D,
  MEDIUM_D,
  PR,
  PlayerS,
  STUN_TIME,
  SnowmanS,
  gateBox,
  gateScale,
  hpOf,
  newInput,
  snowmanSpheres,
  KIND_BOTTLE,
  KIND_SHOVEL,
  SNOW_RATIO,
  RMB_BLOCK,
  BLOCK_DMG,
  BLOCK_CONE,
  BLOCK_SPEED,
  PARRY_WIN,
  PARRY_LOCK,
} from "./types";
import {
  blockAtPoint,
  blockBoxes,
  damageBlock,
  doSwing,
  drink,
  dropItem,
  findRollTarget,
  iceMul,
  itemOf,
  newItem,
  onUseHold,
  onUsePress,
  placeBlock,
  pour,
  scoop,
  slipFall,
  strike,
  tryFreeze,
  tryRollOnto,
  tryTowerPlace,
  updateItems,
  updateTowers,
} from "./features";

type Ev = unknown[];
const TEAM = ["Зелёные", "Оранжевые"];

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// ---------- кватернионы [x,y,z,w] ----------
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
function qRot(q: number[], v: number[]): number[] {
  const tx = 2 * (q[1] * v[2] - q[2] * v[1]);
  const ty = 2 * (q[2] * v[0] - q[0] * v[2]);
  const tz = 2 * (q[0] * v[1] - q[1] * v[0]);
  return [
    v[0] + q[3] * tx + (q[1] * tz - q[2] * ty),
    v[1] + q[3] * ty + (q[2] * tx - q[0] * tz),
    v[2] + q[3] * tz + (q[0] * ty - q[1] * tx),
  ];
}
const qConj = (q: number[]) => [-q[0], -q[1], -q[2], q[3]];

function pushOutBox(pt: { x: number; z: number }, r: number, bx: { x0: number; x1: number; z0: number; z1: number }) {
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
    if (l < rr) pt.x = bx.x0 - r;
    else pt.x = bx.x1 + r;
  }
  return true;
}

export class Sim {
  snow: Snow;
  s: GameState;
  inputs: Input[];
  events: Ev[] = [];
  nid = 1;
  seed: number;
  water: boolean;
  shovel: boolean;
  waterT = 6;
  hcd = [0, 0];

  constructor(seed: number, water = false, shovel = true) {
    this.seed = seed;
    this.water = water;
    this.shovel = shovel;
    this.snow = new Snow(seed);
    this.s = this.fresh();
    this.initItems();
    this.inputs = [newInput(-Math.PI / 2), newInput(Math.PI / 2)];
  }

  reset() {
    this.snow.reset(this.seed);
    this.nid = 1;
    this.waterT = 6;
    this.s = this.fresh();
    this.initItems();
    this.inputs = [newInput(-Math.PI / 2), newInput(Math.PI / 2)];
    this.events = [];
  }

  initItems() {
    if (this.shovel) newItem(this, KIND_SHOVEL, 0, 0);
  }

  fresh(): GameState {
    const gate = (): GateS => ({ hp: GATE_HP, max: GATE_HP, down: false, rebuildT: 0, cd: 0 });
    return {
      t: 0,
      players: [this.newPlayer(0), this.newPlayer(1)],
      balls: [],
      snowmen: [],
      gates: [gate(), gate()],
      scores: [0, 0],
      items: [],
      blocks: [],
      towers: [],
      water: this.water,
    };
  }

  newPlayer(id: number): PlayerS {
    const x = id === 0 ? -14 : 14;
    return {
      id, x, y: 0.2, z: 0, vx: 0, vy: 0, vz: 0, yaw: id === 0 ? -Math.PI / 2 : Math.PI / 2, pitch: 0,
      hp: 100, stam: 100, st: 0, stT: 0, held: -1, roll: -1, charge: -1,
      pushT: 0, pushCd: 0, pushHit: false, kickT: 0, kickCd: 0, kickDone: true, throwT: 0, stag: 0, inv: 0, hurtT: 0, gripT: 0,
      step: 0, foot: 0, onGround: true, spd: 0, fdx: 0, fdz: 1, attach: -1, ax: 0, ay: 1, az: 0, nx: 0, ny: 1, nz: 0,
      rmbMode: 0, rmbT: 0, lmbDown: false, rmbDown: false, lJ: 0, lL: 0, lR: 0, lK: 0, kills: 0,
      item: 0, itemId: -1, swingT: 0, swingCd: 0, swingDone: true, useT: 0, drinkT: 0, scoopT: 0, scoopAcc: 0, slip: 0,
      bx: 0, by: 1, bz: 0, hx: 0, hy: 1, hz: 0, lU: 0, lD: 0, gl: 0,
      pc: 0, pr: 0, regrab: 0, ride: -1, climb: 0, stun: 0, hop: 0, ox: 0, oy: 0, oz: 0,
      parryT: 0, parryLock: 0, blkFx: 0, catchFx: 0,
    };
  }

  // ---------- вспомогательное ----------
  press(x: number, z: number, r: number, depth: number, rim = 0) {
    this.snow.press(x, z, r, depth, rim);
    this.events.push(["p", +x.toFixed(2), +z.toFixed(2), +r.toFixed(2), +depth.toFixed(3), rim]);
  }
  puff(x: number, y: number, z: number, n: number, spd = 2, up = 1.5) {
    this.events.push(["f", +x.toFixed(2), +y.toFixed(2), +z.toFixed(2), Math.round(n), spd, up]);
  }
  msg(t: string) {
    this.events.push(["m", t]);
  }
  hint(id: number, t: string) {
    this.events.push(["h", id, t]);
  }
  ball(id: number) {
    if (id < 0) return undefined;
    return this.s.balls.find((b) => b.id === id && !b.dead);
  }
  hasChild(b: BallS) {
    return this.s.balls.some((c) => !c.dead && c.below === b.id);
  }
  groundY(x: number, z: number) {
    return this.snow.hAt(x, z);
  }

  newBall(x: number, z: number, d: number): BallS {
    // ограничение количества
    const live = this.s.balls.filter((b) => !b.dead);
    if (live.length > 70) {
      const old = live.find((b) => b.mode === 0 && b.d < MEDIUM_D && !this.s.players.some((p) => p.roll === b.id));
      if (old) old.dead = true;
    }
    const b: BallS = {
      id: this.nid++, x, z, y: this.groundY(x, z) + d / 2, vx: 0, vy: 0, vz: 0, d, hp: hpOf(d), mode: 0, holder: -1, below: -1, owner: -1,
      q: [0, 0, 0, 1], lsx: x, lsz: z, px: x, pz: z, spd: 0, cd: 0, ice: 0,
    };
    this.s.balls.push(b);
    return b;
  }

  // ---------- главный шаг ----------
  step(dt: number) {
    const s = this.s;
    s.t += dt;
    for (const p of s.players) this.updatePlayer(p, this.inputs[p.id], dt);
    this.collidePlayers();
    for (const p of s.players) this.updateRolling(p, dt);
    this.updateBalls(dt);
    for (const p of s.players) {
      if (p.ride < 0) continue;
      const rb = this.ball(p.ride);
      if (rb && p.st === 0) syncRider(p, rb);
    }
    this.updateSnowmen(dt);
    updateItems(this, dt);
    updateTowers(this, dt);
    this.updateGates(dt);
    this.snow.regrow(dt);
    if (s.balls.some((b) => b.dead)) s.balls = s.balls.filter((b) => !b.dead);
  }

  // ---------- игрок ----------
  updatePlayer(p: PlayerS, inp: Input, dt: number) {
    p.yaw = inp.yaw;
    p.pitch = clamp(inp.pitch, -1.5, 1.5);
    p.pushCd = Math.max(0, p.pushCd - dt);
    p.kickCd = Math.max(0, p.kickCd - dt);
    p.inv = Math.max(0, p.inv - dt);
    p.throwT = Math.max(0, p.throwT - dt);
    p.hurtT = Math.max(0, p.hurtT - dt);
    p.stag = Math.max(0, p.stag - dt);
    p.stun = Math.max(0, p.stun - dt);
    p.hop = Math.max(0, p.hop - dt);
    p.parryT = Math.max(0, p.parryT - dt);
    p.parryLock = Math.max(0, p.parryLock - dt);
    p.blkFx = Math.max(0, p.blkFx - dt);
    p.catchFx = Math.max(0, p.catchFx - dt);
    p.pc = Math.max(0, p.pc - dt);
    if (p.pc <= 0) p.pr = Math.max(0, p.pr - dt * 0.8);
    if (p.st !== 0 && p.ride >= 0) p.ride = -1;
    if (p.st === 2 || p.st === 3) p.stun = 0;
    if (p.pushT > 0) p.pushT = Math.max(0, p.pushT - dt);
    if (p.kickT > 0) {
      p.kickT = Math.max(0, p.kickT - dt);
      if (!p.kickDone && p.kickT < 0.22) {
        p.kickDone = true;
        this.doKick(p);
      }
    }

    p.swingCd = Math.max(0, p.swingCd - dt);
    p.drinkT = Math.max(0, p.drinkT - dt);
    if (!p.rmbDown) p.scoopT = Math.max(0, p.scoopT - dt);
    if (p.swingT > 0) {
      p.swingT = Math.max(0, p.swingT - dt);
      if (!p.swingDone && p.swingT < 0.18) {
        p.swingDone = true;
        doSwing(this, p);
      }
    }
    const useP = inp.useC !== p.lU;
    const drinkP = inp.drinkC !== p.lD;
    p.lU = inp.useC;
    p.lD = inp.drinkC;
    const jumpP = inp.jumpC !== p.lJ;
    const lmbP = inp.lmbC !== p.lL;
    const rmbP = inp.rmbC !== p.lR;
    const kickP = inp.kickC !== p.lK;
    p.lJ = inp.jumpC;
    p.lL = inp.lmbC;
    p.lR = inp.rmbC;
    p.lK = inp.kickC;

    if (p.st === 1) {
      p.stT -= dt;
      if (p.stT <= 0) p.st = 0;
    } else if (p.st === 2) {
      p.stT -= dt;
      if (p.stT <= 0) this.respawn(p);
    } else if (p.st === 3) {
      p.stT -= dt;
      this.updateAttached(p);
      if (p.stT <= 0) this.respawn(p);
    }

    const alive = p.st === 0;
    // оглушённый или стоящий на коме игрок обычными действиями не пользуется
    const acting = alive && p.stun <= 0 && p.ride < 0;
    if (acting) {
      if (useP) onUsePress(this, p);
      onUseHold(this, p, inp.use, dt);
      if (drinkP) drink(this, p);
      if (lmbP) {
        p.lmbDown = true;
        this.lmbPress(p);
      }
      if (p.lmbDown && !inp.lmb) {
        p.lmbDown = false;
        this.lmbRelease(p);
      } else if (p.lmbDown && p.charge >= 0) {
        p.charge = Math.min(1.2, p.charge + dt);
      }
      if (rmbP) {
        p.rmbDown = true;
        this.rmbPress(p);
      }
      if (p.rmbDown && !inp.rmb) {
        p.rmbDown = false;
        this.rmbRelease(p);
      } else if (p.rmbDown) {
        p.rmbT += dt;
        if (p.rmbMode === 1 && p.rmbT > 0.28) this.rmbLongWithHeld(p);
        else if (p.rmbMode === 4 || p.rmbMode === 5) {
          const it = itemOf(this, p);
          if (!it) p.rmbMode = 0;
          else if (p.rmbMode === 4) scoop(this, p, it, dt);
          else pour(this, p, it, dt);
        }
      }
      if (kickP && p.kickCd <= 0 && p.roll < 0 && p.kickT <= 0 && p.rmbMode !== RMB_BLOCK) {
        p.kickT = 0.4;
        p.kickCd = 0.7;
        p.kickDone = false;
      }
      // взбирание на большой ком: ПКМ (хват) + пробел
      updateClimb(this, p, inp, dt);
      // ПКМ зажат, а рядом большой ком, который можно ухватить (медленный или катящийся от нас) — хватаем и толкаем;
      // то же, если ком вырвался при толчке: хват возвращается, когда догонишь ком
      p.regrab = Math.max(0, p.regrab - dt);
      if (p.rmbDown && inp.rmb && p.roll < 0 && p.rmbMode === 0 && p.held < 0 && p.item === 0 && p.kickT <= 0 && (p.regrab > 0 || p.rmbT > 0.12)) {
        const gb = bigBallInReach(this, p, 1.0);
        if (gb && canGrab(p, gb) && !isRidden(this, gb) && !this.s.players.some((o) => o.id !== p.id && o.roll === gb.id)) {
          p.roll = gb.id;
          p.rmbMode = 2;
          p.gl = 0;
          p.regrab = 0;
          if (ballSpeed(gb) > 0.2) this.hint(p.id, "Ухватил ком на лету — толкай по ходу, чтобы разогнать, или против хода, чтобы остановить");
        }
      }
    } else {
      p.climb = Math.max(0, p.climb - dt * 2);
      p.lmbDown = false;
      p.rmbDown = false;
      p.rmbMode = 0;
      p.charge = -1;
      p.useT = 0;
    }

    // стоим на коме: управляем комом ногами
    if (alive && p.ride >= 0) {
      updateRide(this, p, inp, dt, jumpP);
      if (p.ride >= 0) return;
    }

    // движение
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    const fx = -sy;
    const fz = -cy;
    const rx = cy;
    const rz = -sy;
    let mx = clamp(inp.mx, -1, 1);
    let mz = clamp(inp.mz, -1, 1);
    const ml = Math.hypot(mx, mz);
    if (ml > 1) {
      mx /= ml;
      mz /= ml;
    }
    const hh = this.snow.hAt(p.x, p.z);
    let sp = 3.0;
    const gripBall = p.roll >= 0 ? this.ball(p.roll) : undefined;
    const gripBig = !!gripBall && isBig(gripBall);
    const sprint = alive && p.stun <= 0 && inp.sprint && p.stam > 8 && (p.roll < 0 || gripBig) && p.held < 0 && mz > 0.3 && p.charge < 0 && p.climb <= 0 && p.rmbMode !== RMB_BLOCK;
    if (sprint) {
      sp *= 1.55;
      p.stam = Math.max(0, p.stam - 22 * dt);
    } else if (p.gripT === 0 && !(p.roll >= 0 && this.contestedNow(p))) {
      p.stam = Math.min(100, p.stam + 12 * dt);
    }
    sp *= 1 - 0.4 * Math.min(1, hh / 0.9);
    if (p.held >= 0) {
      const hb = this.ball(p.held);
      if (hb) sp /= 1 + hb.d * 0.8;
    }
    if (gripBall) {
      // большой ком можно толкать почти на полной скорости; тянуть на себя — тяжело
      if (gripBig) sp /= 1 + gripBall.d * (mz > 0.1 ? 0.25 : 1.1);
      else sp /= 1 + gripBall.d * 1.1;
    }
    if (p.climb > 0) sp *= 0.4;
    if (p.stun > 0) sp *= 0.35;
    if (p.pushT > 0) sp *= 0.6;
    if (p.kickT > 0) sp *= 0.5;
    if (p.charge >= 0) sp *= 0.8;
    if (p.rmbMode === RMB_BLOCK) sp *= BLOCK_SPEED;
    if (p.scoopT > 0 && p.rmbMode === 4) sp *= 0.8;
    const wet = this.snow.wetAt(p.x, p.z);
    const ice = wet > 0.2 && p.onGround && p.st !== 3 ? Math.min(1, (wet - 0.1) / 0.45) : 0;
    if (!alive || p.stag > 0) {
      const k = Math.exp(-(alive ? 6 : 4) * dt * (1 - 0.9 * ice));
      p.vx *= k;
      p.vz *= k;
    } else {
      const wx = (fx * mz + rx * mx) * sp;
      const wz = (fz * mz + rz * mx) * sp;
      const k = Math.min(1, dt * (p.onGround ? 12 * (1 - 0.94 * ice) : 2));
      p.vx += (wx - p.vx) * k;
      p.vz += (wz - p.vz) * k;
    }
    if (jumpP && alive && p.onGround && p.roll < 0 && p.stag <= 0 && p.stun <= 0 && p.rmbMode !== RMB_BLOCK) {
      p.vy = 3.8;
      p.onGround = false;
    }
    if (p.st !== 3) {
      p.x += p.vx * dt;
      p.z += p.vz * dt;
    }
    p.spd = Math.hypot(p.vx, p.vz);
    if (alive && ice > 0 && p.spd > 2.0) {
      p.slip += dt * (p.spd / 3) * (0.6 + ice);
      if (p.slip > 0.55) {
        p.slip = 0;
        slipFall(this, p);
      }
    } else p.slip = Math.max(0, p.slip - dt * 1.5);

    if (p.st !== 3) {
      const gy = Math.max(0, this.snow.hAt(p.x, p.z) - 0.1);
      if (p.onGround) {
        p.vy = 0;
        p.y += (gy - p.y) * Math.min(1, dt * 14);
        if (p.y > gy + 0.4) p.onGround = false;
      }
      if (!p.onGround) {
        p.vy -= 9.8 * dt;
        p.y += p.vy * dt;
        if (p.y <= gy) {
          if (p.vy < -2.5) {
            this.press(p.x, p.z, 0.55, 0.12, 0.03);
            this.puff(p.x, gy + 0.1, p.z, 14, 2.2, 2);
          }
          p.y = gy;
          p.vy = 0;
          p.onGround = true;
        }
      }
      // следы
      if (alive && p.onGround && p.spd > 0.4) {
        p.step += p.spd * dt;
        if (p.step > 0.62) {
          p.step = 0;
          p.foot ^= 1;
          const ox = (p.foot ? 1 : -1) * 0.13;
          const px = p.x + rx * ox;
          const pz = p.z + rz * ox;
          const dep = 0.04 + 0.08 * Math.min(1, hh / 0.6) + (sprint ? 0.03 : 0);
          this.press(px, pz, 0.16, dep, 0.015);
          this.puff(px, this.snow.hAt(px, pz) + 0.05, pz, sprint ? 5 : 3, 0.9, 0.9);
        }
      }
    }
  }

  contestedNow(p: PlayerS) {
    const o = this.s.players[1 - p.id];
    return o.roll === p.roll && p.roll >= 0;
  }

  // ---------- кнопки ----------
  lmbPress(p: PlayerS) {
    if (p.rmbMode === RMB_BLOCK) return; // в блоке ни толкать, ни бить нельзя
    if (p.item === KIND_SHOVEL) {
      if (p.swingCd <= 0 && p.kickT <= 0) {
        p.swingT = 0.36;
        p.swingCd = 0.6;
        p.swingDone = false;
      }
      return;
    }
    if (p.held >= 0) {
      p.charge = 0;
      return;
    }
    if (p.roll >= 0) {
      // за большой ком держатся ПКМ, а ЛКМ — ударом разгоняет его (хват при этом отпускается)
      const rb = this.ball(p.roll);
      if (!rb || !isBig(rb)) return;
    }
    if (p.pushCd <= 0 && p.kickT <= 0) {
      p.pushT = 0.4;
      p.pushCd = 1.0;
      p.pushHit = false;
    }
  }

  lmbRelease(p: PlayerS) {
    if (p.charge >= 0 && p.held >= 0) {
      this.throwHeld(p, clamp(p.charge / 1.0, 0, 1));
    }
    p.charge = -1;
  }

  rmbPress(p: PlayerS) {
    p.rmbT = 0;
    p.rmbMode = 0;
    if (p.item > 0) {
      const it = itemOf(this, p);
      if (it && it.kind === KIND_SHOVEL) p.rmbMode = 4;
      else if (it && it.kind === KIND_BOTTLE) {
        if (tryFreeze(this, p, it)) p.rmbMode = 0;
        else p.rmbMode = 5;
      }
      return;
    }
    if (p.held >= 0) {
      p.rmbMode = 1;
      return;
    }
    if (p.kickT > 0) return;
    const b = this.pickBall(p, 3.0, false);
    if (b) {
      if (b.mode === 3) {
        if (b.d < LARGE_D) this.takeBall(p, b);
        else this.hint(p.id, "Этот ком слишком тяжёлый, чтобы поднять");
        return;
      }
      const enemyRolls = this.s.players.some((o) => o.id !== p.id && o.roll === b.id);
      if (enemyRolls && b.d < LARGE_D) return;
      if (isBig(b)) {
        if (Math.hypot(b.x - p.x, b.z - p.z) - b.d / 2 - PR > 1.0) {
          this.hint(p.id, "Подойди вплотную к кому, чтобы ухватиться");
          return;
        }
        if (!canGrab(p, b)) {
          this.hint(p.id, `Ком катится слишком быстро (${ballSpeed(b).toFixed(1)} м/с) — ухватить можно медленный ком или тот, что катится от тебя`);
          return;
        }
        this.hint(p.id, "Держи ПКМ и толкай: по ходу кома — разгоняешь, против — останавливаешь. Иди вперёд (Shift — быстрее): ком разгоняется и давит · назад — тянешь · ЛКМ — удар · Пробел 5 сек (с ПКМ) — взобраться на ком");
      }
      p.gl = 0;
      p.roll = b.id;
      p.rmbMode = 2;
      return;
    }
    if (p.pitch < -0.22) {
      const fx = -Math.sin(p.yaw);
      const fz = -Math.cos(p.yaw);
      const nb = this.newBall(clamp(p.x + fx * 0.55, -BX, BX), clamp(p.z + fz * 0.55, -BZ, BZ), 0.08);
      p.gl = 0;
      p.roll = nb.id;
      p.rmbMode = 2;
    } else {
      // руки свободны, брать нечего и взгляд не в снег — стойка блока
      this.startBlock(p);
    }
  }

  startBlock(p: PlayerS) {
    p.rmbMode = RMB_BLOCK;
    p.pushT = 0;
    p.charge = -1;
    // идеальное парирование — только если ПКМ не «спамят»
    if (p.parryLock <= 0) p.parryT = PARRY_WIN;
    p.parryLock = PARRY_LOCK;
  }

  // Блок / парирование снежка. true — снежок полностью обработан (урона и опрокидывания нет).
  tryBlock(q: PlayerS, b: BallS, dmg: number): boolean {
    if (q.rmbMode !== RMB_BLOCK || !q.rmbDown || q.st !== 0 || q.ride >= 0) return false;
    const dx = b.x - q.x;
    const dz = b.z - q.z;
    const l = Math.hypot(dx, dz) || 1;
    const fx = -Math.sin(q.yaw);
    const fz = -Math.cos(q.yaw);
    if ((fx * dx + fz * dz) / l < BLOCK_CONE) return false; // снежок летит не с той стороны
    if (q.parryT > 0 && q.held < 0 && q.item === 0) {
      // идеальный тайминг — ловим снежок
      b.mode = 1;
      b.holder = q.id;
      b.below = -1;
      b.vx = b.vy = b.vz = 0;
      q.held = b.id;
      q.parryT = 0;
      q.parryLock = 0;
      q.rmbMode = 0;
      q.rmbDown = false;
      q.catchFx = 0.6;
      this.puff(b.x, b.y, b.z, 14, 2.2, 1.5);
      this.hint(q.id, "ПАРИРОВАНИЕ! Снежок пойман — бросай обратно (ЛКМ)");
      this.hint(1 - q.id, "Соперник поймал твой снежок!");
      return true;
    }
    const hit = dmg * BLOCK_DMG;
    this.hurt(q, hit, b.owner);
    q.blkFx = 0.3;
    const bl = Math.hypot(b.vx, b.vz) || 1;
    q.vx += (b.vx / bl) * 0.8; // лёгкая отдача, но без падения
    q.vz += (b.vz / bl) * 0.8;
    this.puff(b.x, b.y, b.z, 10 + Math.round(b.d * 20), 2.5, 1.8);
    this.hint(q.id, "Блок! Урон снижен на 50%");
    return true;
  }

  rmbLongWithHeld(p: PlayerS) {
    const b = this.ball(p.held);
    if (!b) {
      p.rmbMode = 0;
      return;
    }
    this.placeOnGround(p, b);
    p.roll = b.id;
    p.rmbMode = 2;
  }

  rmbRelease(p: PlayerS) {
    if (p.rmbMode === 1) {
      this.placeHeld(p);
    } else if (p.rmbMode === 2) {
      const b = this.ball(p.roll);
      p.roll = -1;
      p.gl = 0;
      if (b && b.mode === 0) {
        if (!tryRollOnto(this, p, b) && b.d < LARGE_D && p.held < 0) this.takeBall(p, b);
      }
    } else if (p.rmbMode === 4) {
      const it = itemOf(this, p);
      if (it && p.rmbT < 0.3) placeBlock(this, p, it);
    }
    p.rmbMode = 0;
  }

  takeBall(p: PlayerS, b: BallS) {
    b.mode = 1;
    b.holder = p.id;
    b.below = -1;
    p.held = b.id;
    b.vx = b.vy = b.vz = 0;
  }

  placeOnGround(p: PlayerS, b: BallS) {
    const r = b.d / 2;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const pt = { x: clamp(p.x + fx * (r + 0.55), -(19.9 - r), 19.9 - r), z: clamp(p.z + fz * (r + 0.55), -(11.9 - r), 11.9 - r) };
    for (let t = 0; t < 2; t++) {
      if (!this.s.gates[t].down) pushOutBox(pt, r, gateBox(t));
    }
    b.x = pt.x;
    b.z = pt.z;
    b.y = this.groundY(b.x, b.z) + r;
    b.mode = 0;
    b.holder = -1;
    b.lsx = b.x;
    b.lsz = b.z;
    p.held = -1;
  }

  placeHeld(p: PlayerS) {
    const b = this.ball(p.held);
    if (!b) {
      p.held = -1;
      return;
    }
    if (tryTowerPlace(this, p, b)) return;
    const target = this.pickBall(p, 3.6, true, b.id);
    if (target) {
      // берём вершину стопки
      let root = target;
      while (root.below >= 0) {
        const nr = this.ball(root.below);
        if (!nr) break;
        root = nr;
      }
      const chain: BallS[] = [root];
      for (;;) {
        const last = chain[chain.length - 1];
        const child = this.s.balls.find((c) => !c.dead && c.below === last.id);
        if (!child) break;
        chain.push(child);
      }
      const top = chain[chain.length - 1];
      if (chain.length < 3 && b.d <= top.d * SNOW_RATIO + 1e-6 && top.mode !== 2) {
        b.mode = 3;
        b.below = top.id;
        b.holder = -1;
        p.held = -1;
        chain.push(b);
        this.puff(top.x, top.y + top.d / 2, top.z, 6, 0.8, 0.8);
        if (chain.length === 3) this.makeSnowman(chain, p.id);
        return;
      }
      this.hint(p.id, chain.length >= 3 ? "Снеговик уже собран" : "Верхний шар должен быть минимум на 15% меньше нижнего");
    }
    this.placeOnGround(p, b);
  }

  makeSnowman(chain: BallS[], team: number) {
    const base = chain[0];
    const d = chain.map((c) => c.d);
    const ice = chain.map((c) => c.ice);
    const hp = chain.reduce((a, c) => a + hpOf(c.d) * iceMul(c), 0) * 2;
    const dmg = chain.reduce((a, c) => a + c.d * 50 * iceMul(c), 0);
    for (const c of chain) c.dead = true;
    const sm: SnowmanS = {
      id: this.nid++, team, x: base.x, z: base.z, yaw: team === 0 ? -Math.PI / 2 : Math.PI / 2, hp, maxHp: hp, d, ice, dmg,
      atk: 1, wt: 0, lsx: base.x, lsz: base.z,
    };
    this.s.snowmen.push(sm);
    this.puff(base.x, base.y + 0.5, base.z, 30, 2.5, 2.5);
    this.msg(`${TEAM[team]}: снеговик (${Math.round(hp)} HP, атака ${Math.round(dmg)}) идёт на ворота врага!`);
  }

  pickBall(p: PlayerS, reach: number, forStack: boolean, ignore = -1) {
    const ex = p.x;
    const ey = p.y + EYE;
    const ez = p.z;
    const cp = Math.cos(p.pitch);
    const dx = -Math.sin(p.yaw) * cp;
    const dy = Math.sin(p.pitch);
    const dz = -Math.cos(p.yaw) * cp;
    let best: BallS | undefined;
    let bt = 1e9;
    for (const b of this.s.balls) {
      if (b.dead || b.id === ignore || b.mode === 1 || b.mode === 2) continue;
      if (isRidden(this, b)) continue;
      if (!forStack && b.mode === 3 && this.hasChild(b)) continue;
      if (!forStack && b.mode === 0 && this.hasChild(b)) continue;
      const ox = b.x - ex;
      const oy = b.y - ey;
      const oz = b.z - ez;
      const t = ox * dx + oy * dy + oz * dz;
      if (t < 0 || t > reach + b.d / 2) continue;
      const c2 = ox * ox + oy * oy + oz * oz - t * t;
      const tol = (b.d / 2) * 1.15 + 0.14;
      if (c2 < tol * tol && t < bt) {
        bt = t;
        best = b;
      }
    }
    return best;
  }

  throwHeld(p: PlayerS, power: number) {
    const b = this.ball(p.held);
    p.held = -1;
    if (!b) return;
    const small = b.d < MEDIUM_D;
    const speed = small ? 7 + 17 * power : 5 + 8 * power;
    const ang = p.pitch + 0.08;
    const cp = Math.cos(ang);
    b.mode = 2;
    b.holder = -1;
    b.owner = p.id;
    b.vx = -Math.sin(p.yaw) * cp * speed;
    b.vy = Math.sin(ang) * speed;
    b.vz = -Math.cos(p.yaw) * cp * speed;
    b.x = p.x + b.vx / speed * 0.5;
    b.y = p.y + EYE - 0.1 + b.vy / speed * 0.5;
    b.z = p.z + b.vz / speed * 0.5;
    p.throwT = 0.3;
    p.pushCd = Math.max(p.pushCd, 0.3);
  }

  // ---------- пинок ----------
  doKick(p: PlayerS) {
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    strike(this, p, p.x + fx * 0.85, p.z + fz * 0.85, 6, 0.55, 6, 0.6, "пинок");
  }

  // ---------- толчок ----------
  pushCheck(p: PlayerS) {
    const q = this.s.players[1 - p.id];
    if (q.st !== 0 || q.inv > 0 || q.ride >= 0) return;
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1.3 || dist < 1e-4) return;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const ux = dx / dist;
    const uz = dz / dist;
    if (fx * ux + fz * uz < 0.4) return;
    const qfx = -Math.sin(q.yaw);
    const qfz = -Math.cos(q.yaw);
    if (q.pushT > 0 && qfx * -ux + qfz * -uz > 0) {
      // оба толкнули одновременно — отскок
      p.vx = -ux * 4;
      p.vz = -uz * 4;
      q.vx = ux * 4;
      q.vz = uz * 4;
      p.stag = 0.25;
      q.stag = 0.25;
      p.pushT = 0;
      q.pushT = 0;
      p.pushCd = Math.max(p.pushCd, 0.6);
      q.pushCd = Math.max(q.pushCd, 0.6);
      p.pushHit = true;
      q.pushHit = true;
      this.puff((p.x + q.x) / 2, p.y + 0.8, (p.z + q.z) / 2, 14, 2, 1);
      this.hint(p.id, "Столкнулись! Никто не упал");
      this.hint(q.id, "Столкнулись! Никто не упал");
      return;
    }
    p.pushHit = true;
    p.vx += ux * 1.5;
    p.vz += uz * 1.5;
    this.knockdown(q, ux, uz, 3.5);
  }

  knockdown(q: PlayerS, dx: number, dz: number, speed: number) {
    if (q.st !== 0) return;
    if (q.ride >= 0) {
      // падение с кома оглушает
      q.ride = -1;
      q.stun = STUN_TIME;
      q.climb = 0;
      q.hop = 0;
      q.onGround = false;
      q.vy = 1.5;
      this.hint(q.id, `Ты упал с кома и оглушён на ${STUN_TIME} секунд!`);
      this.msg(`${TEAM[q.id]}: игрок свалился с кома и оглушён на ${STUN_TIME} с!`);
    }
    q.climb = 0;
    q.st = 1;
    q.stT = 1.7;
    q.vx = dx * speed;
    q.vz = dz * speed;
    q.fdx = dx;
    q.fdz = dz;
    q.pushT = 0;
    q.charge = -1;
    q.roll = -1;
    q.rmbMode = 0;
    if (q.item > 0) dropItem(this, q);
    if (q.held >= 0) {
      const b = this.ball(q.held);
      q.held = -1;
      if (b) {
        this.hurt(q, b.d * 25 * iceMul(b), 1 - q.id);
        this.puff(q.x, q.y + 0.8, q.z, 20, 2.5, 2);
        b.dead = true;
      }
    }
    this.press(q.x + dx * 0.25, q.z + dz * 0.25, 0.5, 0.12, 0.04);
    this.press(q.x + dx * 0.85, q.z + dz * 0.85, 0.5, 0.12, 0.04);
    this.puff(q.x + dx * 0.5, this.snow.hAt(q.x, q.z) + 0.2, q.z + dz * 0.5, 26, 2.5, 2.2);
  }

  hurt(q: PlayerS, dmg: number, by: number) {
    if (q.st === 2 || q.st === 3) return;
    q.hp -= dmg;
    q.hurtT = 0.4;
    if (q.hp <= 0) {
      q.hp = 0;
      this.dropAll(q);
      q.st = 2;
      q.stT = 3;
      q.fdx = Math.sin(q.yaw);
      q.fdz = Math.cos(q.yaw);
      this.s.players[by].kills++;
      this.msg(`${TEAM[q.id]}: игрок выбит!`);
      this.press(q.x, q.z, 0.8, 0.15, 0.05);
      this.puff(q.x, q.y + 0.5, q.z, 30, 3, 2.5);
    }
  }

  dropAll(q: PlayerS) {
    if (q.item > 0) dropItem(this, q);
    if (q.held >= 0) {
      const b = this.ball(q.held);
      if (b) b.dead = true;
      q.held = -1;
    }
    q.roll = -1;
    q.ride = -1;
    q.climb = 0;
    q.hop = 0;
    q.charge = -1;
    q.pushT = 0;
  }

  crush(q: PlayerS, ball: BallS, byId: number) {
    this.dropAll(q);
    q.st = 3;
    q.stT = 5;
    q.attach = ball.id;
    q.hp = 0;
    let dx = q.x - ball.x;
    let dz = q.z - ball.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const dy = 0.15;
    const dl = Math.hypot(dx, dy, dz);
    const loc = qRot(qConj(ball.q), [dx / dl, dy / dl, dz / dl]);
    q.ax = loc[0];
    q.ay = loc[1];
    q.az = loc[2];
    // голова тянется вверх вдоль поверхности кома — тело лежит плашмя
    const n0 = dx / dl;
    const n1 = dy / dl;
    const n2 = dz / dl;
    let hv = [-n0 * n1, 1 - n1 * n1, -n2 * n1];
    if (Math.hypot(hv[0], hv[1], hv[2]) < 0.2) hv = [1 - n0 * n0, -n0 * n1, -n0 * n2];
    const hl = Math.hypot(hv[0], hv[1], hv[2]) || 1;
    const hloc = qRot(qConj(ball.q), [hv[0] / hl, hv[1] / hl, hv[2] / hl]);
    q.bx = hloc[0];
    q.by = hloc[1];
    q.bz = hloc[2];
    this.s.players[byId].kills++;
    this.msg(`${TEAM[q.id]}: игрока раздавили комом! Он намотан на снежный ком на 5 секунд`);
    this.puff(q.x, q.y + 0.6, q.z, 40, 3, 2.5);
  }

  updateAttached(p: PlayerS) {
    const b = this.ball(p.attach);
    if (!b) {
      // ком разрушился — игрока отпустило, но он сильно помят
      p.st = 1;
      p.stT = 1.2;
      p.hp = 25;
      p.attach = -1;
      return;
    }
    const o = qRot(b.q, [p.ax, p.ay, p.az]);
    const r = b.d / 2 + 0.02;
    p.x = b.x + o[0] * r;
    p.y = b.y + o[1] * r;
    p.z = b.z + o[2] * r;
    p.nx = o[0];
    p.ny = o[1];
    p.nz = o[2];
    const hh = qRot(b.q, [p.bx, p.by, p.bz]);
    p.hx = hh[0];
    p.hy = hh[1];
    p.hz = hh[2];
    p.vx = p.vz = p.vy = 0;
  }

  respawn(p: PlayerS) {
    const sx = p.id === 0 ? -14 : 14;
    p.x = sx + (Math.random() - 0.5) * 2;
    p.z = (Math.random() - 0.5) * 6;
    p.vx = p.vz = p.vy = 0;
    p.hp = 100;
    p.stam = 100;
    p.st = 0;
    p.attach = -1;
    p.inv = 2;
    p.y = Math.max(0, this.snow.hAt(p.x, p.z) - 0.1);
    p.onGround = true;
    p.held = -1;
    p.roll = -1;
    p.ride = -1;
    p.climb = 0;
    p.stun = 0;
    p.hop = 0;
    this.puff(p.x, p.y + 0.5, p.z, 16, 2, 2);
  }

  // ---------- коллизии игроков ----------
  collidePlayers() {
    const s = this.s;
    for (const p of s.players) {
      if (p.st === 3 || p.ride >= 0) continue;
      p.x = clamp(p.x, -BX, BX);
      p.z = clamp(p.z, -BZ, BZ);
      if (p.st !== 0) continue;
      const pt = { x: p.x, z: p.z };
      for (let t = 0; t < 2; t++) {
        if (!s.gates[t].down) pushOutBox(pt, PR, gateBox(t));
      }
      for (const bx of blockBoxes(this)) pushOutBox(pt, PR, bx);
      for (const b of s.balls) {
        if (p.hop > 0) break; // прыжок с кома — комы не мешают
        if (b.dead || b.mode !== 0 || b.d < 0.25) continue;
        if (isBig(b) && !this.hasChild(b)) {
          // большие комы — физические объекты: игрок их подталкивает
          bigContact(this, p, b, pt);
          continue;
        }
        const rr = b.d / 2 + PR;
        const dx = pt.x - b.x;
        const dz = pt.z - b.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-8) {
          const d = Math.sqrt(d2);
          pt.x = b.x + (dx / d) * rr;
          pt.z = b.z + (dz / d) * rr;
        }
      }
      for (const sm of s.snowmen) {
        const rr = sm.d[0] / 2 + PR;
        const dx = pt.x - sm.x;
        const dz = pt.z - sm.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-8) {
          const d = Math.sqrt(d2);
          pt.x = sm.x + (dx / d) * rr;
          pt.z = sm.z + (dz / d) * rr;
        }
      }
      p.x = pt.x;
      p.z = pt.z;
    }
    const a = s.players[0];
    const b = s.players[1];
    if (a.st === 0 && b.st === 0 && a.ride < 0 && b.ride < 0) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.6 && d > 1e-6) {
        const k = (0.6 - d) / 2;
        a.x -= (dx / d) * k;
        a.z -= (dz / d) * k;
        b.x += (dx / d) * k;
        b.z += (dz / d) * k;
      }
    }
    // толчок
    for (const p of s.players) {
      if (p.pushT > 0 && !p.pushHit && p.st === 0) {
        const age = 0.4 - p.pushT;
        if (age >= 0.08 && age <= 0.32) {
          this.pushCheck(p);
          if (!p.pushHit) shoveBall(this, p);
        }
      }
    }
  }

  // ---------- катание / хват кома ----------
  // Малые комы (< LARGE_D) катятся перед игроком (и растут). Большие — физические объекты:
  // ПКМ = хват на «верёвке» (тянуть/толкать), ком не вращается за камерой.
  updateRolling(p: PlayerS, dt: number) {
    if (p.roll < 0) return;
    const b = this.ball(p.roll);
    if (!b || b.mode !== 0 || p.st !== 0) {
      p.roll = -1;
      p.gl = 0;
      return;
    }
    if (isBig(b)) {
      gripUpdate(this, p, b, dt);
      if (p.roll >= 0 && b.d >= LARGE_D) {
        this.hcd[p.id] -= dt;
        if (this.hcd[p.id] <= 0) {
          const f = findRollTarget(this, b);
          if (f && f.ok) {
            this.hint(p.id, "Отпусти ПКМ — ком закатится наверх снеговика");
            this.hcd[p.id] = 2.5;
          } else this.hcd[p.id] = 0.4;
        }
      }
      return;
    }
    const r = b.d / 2;
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    b.spd = 0;
    p.gripT = 0;
    let tx = p.x + fx * (r + 0.42);
    let tz = p.z + fz * (r + 0.42);
    tx = clamp(tx, -(19.9 - r), 19.9 - r);
    tz = clamp(tz, -(11.9 - r), 11.9 - r);
    const dx = tx - b.x;
    const dz = tz - b.z;
    const dist = Math.hypot(dx, dz);
    const maxStep = 8 * dt;
    const px0 = b.x;
    const pz0 = b.z;
    const pt = { x: b.x, z: b.z };
    if (dist > maxStep) {
      pt.x += (dx / dist) * maxStep;
      pt.z += (dz / dist) * maxStep;
    } else {
      pt.x = tx;
      pt.z = tz;
    }
    for (let t = 0; t < 2; t++) {
      if (!this.s.gates[t].down) pushOutBox(pt, r, gateBox(t));
    }
    for (const bx of blockBoxes(this)) pushOutBox(pt, r, bx);
    const mdx = pt.x - b.x;
    const mdz = pt.z - b.z;
    const moved = Math.hypot(mdx, mdz);
    b.x = pt.x;
    b.z = pt.z;
    b.px = b.x;
    b.pz = b.z;
    b.vx = b.vz = 0;
    b.owner = p.id;
    b.spd = moved / dt;
    if (moved > 0.0005) {
      const ux = mdx / moved;
      const uz = mdz / moved;
      // вращение
      b.q = qNorm(qMul(qAxis(uz, 0, -ux, moved / r), b.q));
      // рост за счёт свежего снега впереди
      const ahead = this.snow.hAt(b.x + ux * r * 1.1, b.z + uz * r * 1.1);
      const fac = clamp(ahead / 0.3, 0.12, 1.6);
      const pk = packOf(ahead);
      healByRolling(b, moved, fac, pk); // катание лечит (на укатанном — слабее)
      const gain = Math.min(moved, 0.15) * 0.11 * fac * packGain(pk);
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
        this.press(b.x, b.z, Math.max(0.12, Math.min(0.95, nr * 0.85)), 0.3, 0.025);
        if (fac > 0.4) this.puff(b.x + ux * nr, ahead + 0.05, b.z + uz * nr, 2 + Math.round(nr * 3), 1.2, 1.2);
      }
    }
    if (b.d >= LARGE_D) {
      // ком стал тяжёлым — дальше он обычный физический объект, держим его там, где он есть
      p.gl = 0;
      // не терять инерцию: ком появляется уже со скоростью движения, и его можно толкать дальше без паузы
      const mvx = b.x - px0;
      const mvz = b.z - pz0;
      const ml = Math.hypot(mvx, mvz);
      if (ml > 0.0005) handoffToBig(p, b, mvx / ml, mvz / ml, ml / dt);
      this.hint(p.id, "Ком стал тяжёлым: держи ПКМ, чтобы тянуть и толкать; ЛКМ — удар. Для урона нужен разгон!");
    }
  }

  // ---------- шары ----------
  updateBalls(dt: number) {
    const s = this.s;
    for (const b of s.balls) {
      if (b.dead) continue;
      b.cd = Math.max(0, b.cd - dt);
      if (b.mode === 1) {
        const p = s.players[b.holder];
        if (!p || p.held !== b.id) {
          b.dead = true;
          continue;
        }
        const r = b.d / 2;
        b.x = p.x - Math.sin(p.yaw) * (0.3 + r * 0.7);
        b.z = p.z - Math.cos(p.yaw) * (0.3 + r * 0.7);
        b.y = p.y + 0.62 + r * 0.4;
      } else if (b.mode === 2) {
        this.updateFlying(b, dt);
      } else if (b.mode === 0) {
        const r = b.d / 2;
        const rolled = s.players.some((p) => p.roll === b.id);
        if (!rolled && !isBig(b)) {
          const pt = { x: clamp(b.x, -(19.9 - r), 19.9 - r), z: clamp(b.z, -(11.9 - r), 11.9 - r) };
          for (let t = 0; t < 2; t++) if (!s.gates[t].down) pushOutBox(pt, r, gateBox(t));
          for (const bx of blockBoxes(this)) pushOutBox(pt, r, bx);
          b.x = pt.x;
          b.z = pt.z;
        }
        const ty = this.groundY(b.x, b.z) + r - 0.03;
        b.y += (ty - b.y) * Math.min(1, dt * 12);
      }
    }
    // большие комы: инерция, трение, удары; столкновения шаров
    updateBigBalls(this, dt);
    // стопки
    for (let pass = 0; pass < 3; pass++) {
      for (const b of s.balls) {
        if (b.dead || b.mode !== 3) continue;
        const bl = this.ball(b.below);
        if (!bl) {
          b.mode = 0;
          b.below = -1;
          continue;
        }
        b.x = bl.x;
        b.z = bl.z;
        b.y = bl.y + (bl.d / 2 + b.d / 2) * 0.9;
      }
    }
  }

  updateFlying(b: BallS, dt: number) {
    const spd = Math.hypot(b.vx, b.vy, b.vz);
    const n = Math.max(1, Math.ceil((spd * dt) / 0.2));
    const sdt = dt / n;
    const r = b.d / 2;
    for (let k = 0; k < n; k++) {
      b.vy -= 9.8 * sdt;
      b.x += b.vx * sdt;
      b.y += b.vy * sdt;
      b.z += b.vz * sdt;
      const dmg = b.d * 50 * iceMul(b);
      // забор
      if (Math.abs(b.x) > 19.9 || Math.abs(b.z) > 11.9) {
        this.impact(b, false);
        return;
      }
      // земля
      const gy = this.groundY(b.x, b.z);
      if (b.y - r < gy) {
        this.impact(b, true);
        return;
      }
      // блоки
      const hb = blockAtPoint(this, b.x, b.y, b.z);
      if (hb && hb.team !== b.owner) {
        damageBlock(this, hb, dmg);
        this.impact(b, false);
        return;
      }
      // ворота
      for (let t = 0; t < 2; t++) {
        const g = this.s.gates[t];
        if (g.down) continue;
        const bx = gateBox(t);
        if (b.x > bx.x0 - r && b.x < bx.x1 + r && b.z > bx.z0 - r && b.z < bx.z1 + r && b.y - r < 3 * gateScale(g)) {
          if (t !== b.owner) this.damageGate(t, dmg, b.x, b.z);
          this.impact(b, false);
          return;
        }
      }
      // игрок
      const q = this.s.players[1 - b.owner];
      if (q && !b.tw && q.st === 0 && q.inv <= 0) {
        const dx = q.x - b.x;
        const dz = q.z - b.z;
        if (Math.hypot(dx, dz) < 0.33 + r && b.y > q.y - 0.05 && b.y < q.y + 1.25) {
          if (this.tryBlock(q, b, dmg)) {
            if (b.mode !== 1) b.dead = true;
            return;
          }
          this.hurt(q, dmg, b.owner);
          this.puff(b.x, b.y, b.z, 12 + Math.round(b.d * 30), 3, 2);
          if (q.ride >= 0 && q.st === 0) {
            // любой снежок сбивает с кома
            const l = Math.hypot(b.vx, b.vz) || 1;
            this.knockdown(q, b.vx / l, b.vz / l, 3.5);
          } else if (b.d >= MEDIUM_D && q.st === 0) {
            const l = Math.hypot(b.vx, b.vz) || 1;
            this.knockdown(q, b.vx / l, b.vz / l, 4);
          } else if (q.st === 0) {
            q.stag = 0.12;
          }
          b.dead = true;
          return;
        }
      }
      // другие шары
      for (const o of this.s.balls) {
        if (o.dead || b.tw || o.id === b.id || o.mode === 1 || o.mode === 2) continue;
        const dd = Math.hypot(o.x - b.x, o.y - b.y, o.z - b.z);
        if (dd < o.d / 2 + r) {
          o.hp -= dmg;
          this.puff(b.x, b.y, b.z, 10, 2.5, 2);
          if (o.hp <= 0) this.killBall(o);
          b.dead = true;
          return;
        }
      }
      // снеговики
      for (const sm of [...this.s.snowmen]) {
        if (sm.team === b.owner) continue;
        const sp = snowmanSpheres(sm.d, this.groundY(sm.x, sm.z));
        for (const sph of sp) {
          if (Math.hypot(sm.x - b.x, sph.y - b.y, sm.z - b.z) < sph.r + r) {
            this.damageSnowman(sm, dmg);
            this.puff(b.x, b.y, b.z, 12, 2.5, 2);
            b.dead = true;
            return;
          }
        }
      }
    }
  }

  impact(b: BallS, ground: boolean) {
    const r = b.d / 2;
    if (ground) {
      this.press(b.x, b.z, r * 1.3 + 0.1, 0.03 + b.d * 0.3, 0.02);
      this.puff(b.x, this.groundY(b.x, b.z) + 0.1, b.z, 8 + Math.round(b.d * 40), 2.5, 2);
    } else {
      this.puff(b.x, b.y, b.z, 8 + Math.round(b.d * 30), 2.5, 2);
    }
    b.dead = true;
  }

  killBall(b: BallS) {
    if (b.dead) return;
    b.dead = true;
    for (const p of this.s.players) {
      if (p.held === b.id) p.held = -1;
      if (p.roll === b.id) p.roll = -1;
      if (p.ride === b.id) fallOff(this, p); // ком под ногами разрушился
    }
    for (const c of this.s.balls) {
      if (c.below === b.id && !c.dead) {
        c.below = -1;
        c.mode = 0;
        c.vx = c.vz = 0;
        c.px = c.x;
        c.pz = c.z;
      }
    }
    const r = b.d / 2;
    this.puff(b.x, b.y, b.z, 10 + Math.round(b.d * 25), 3, 2.5);
    this.press(b.x, b.z, Math.max(0.15, r * 0.9), -Math.min(0.1, b.d * 0.12));
  }

  // ---------- снеговики ----------
  damageSnowman(sm: SnowmanS, amt: number) {
    sm.hp -= amt;
    if (sm.hp <= 0) {
      const gy = this.groundY(sm.x, sm.z);
      this.puff(sm.x, gy + 0.8, sm.z, 45, 3.5, 3);
      this.press(sm.x, sm.z, sm.d[0] * 0.5, -0.08);
      this.s.snowmen = this.s.snowmen.filter((x) => x.id !== sm.id);
      this.msg(`Снеговик команды «${TEAM[sm.team]}» разрушен`);
    }
  }

  updateSnowmen(dt: number) {
    for (const sm of this.s.snowmen) {
      const et = 1 - sm.team;
      const gate = this.s.gates[et];
      if (gate.down) continue;
      const box = gateBox(et);
      const cx = clamp(sm.x, box.x0, box.x1);
      const cz = clamp(sm.z, box.z0, box.z1);
      const dx = cx - sm.x;
      const dz = cz - sm.z;
      const dist = Math.hypot(dx, dz);
      const rr = sm.d[0] / 2;
      if (dist > 1e-4) sm.yaw = Math.atan2(-dx, -dz);
      if (dist < rr + 0.2) {
        sm.atk -= dt;
        sm.wt += dt * 6;
        if (sm.atk <= 0) {
          sm.atk = 1.0;
          const gy = this.groundY(sm.x, sm.z);
          this.damageGate(et, 8 + sm.dmg * 0.24, cx, cz);
          this.puff(cx, gy + 1.2, cz, 14, 3, 2);
        }
      } else {
        const gy = this.groundY(sm.x, sm.z);
        const sp = 1.0 * (1 - 0.5 * Math.min(1, gy / 0.9));
        sm.x += (dx / dist) * sp * dt;
        sm.z += (dz / dist) * sp * dt;
        sm.wt += dt * sp * 5;
        for (const bx of blockBoxes(this)) {
          if (bx.b.team === sm.team) continue;
          const pt = { x: sm.x, z: sm.z };
          if (pushOutBox(pt, rr + 0.05, bx)) {
            sm.x = pt.x;
            sm.z = pt.z;
            sm.atk -= dt;
            sm.wt += dt * 6;
            if (sm.atk <= 0) {
              sm.atk = 1;
              damageBlock(this, bx.b, sm.dmg * 0.5 + 10);
            }
          }
        }
        if (Math.hypot(sm.x - sm.lsx, sm.z - sm.lsz) > 0.45) {
          sm.lsx = sm.x;
          sm.lsz = sm.z;
          this.press(sm.x, sm.z, rr * 0.75, 0.15, 0.02);
          this.puff(sm.x, gy + 0.1, sm.z, 5, 1.2, 1);
        }
      }
    }
  }

  // ---------- ворота ----------
  damageGate(t: number, amt: number, x: number, z: number) {
    const g = this.s.gates[t];
    if (g.down) return;
    g.hp -= amt;
    this.puff(x, 1.2, z, 12, 3, 2.5);
    if (g.hp <= 0) {
      g.hp = 0;
      g.down = true;
      g.rebuildT = 12;
      this.s.scores[1 - t]++;
      this.msg(`Крепость «${TEAM[t]}» разрушена! Очко: ${TEAM[1 - t]}`);
      for (let i = 0; i < 5; i++) this.puff(gateBox(t).x0 + Math.random() * 2.7, 1 + Math.random() * 2, (Math.random() - 0.5) * 8, 20, 4, 3);
      this.s.snowmen = this.s.snowmen.filter((sm) => sm.team === t);
    }
  }

  updateGates(dt: number) {
    for (let t = 0; t < 2; t++) {
      const g = this.s.gates[t];
      g.cd = Math.max(0, g.cd - dt);
      if (g.down) {
        g.rebuildT -= dt;
        if (g.rebuildT <= 0) {
          g.down = false;
          g.hp = g.max;
          this.msg(`Крепость «${TEAM[t]}» отстроена заново`);
        }
      }
    }
  }
}
