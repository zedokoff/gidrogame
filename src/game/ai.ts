// Простой ИИ-соперник для режима тренировки: катает снежки, бросает их, иногда катит ком на крепость.
import { GameState, Input, LARGE_D, newInput } from "./types";

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const angDiff = (a: number, b: number) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export class Bot {
  inp: Input;
  phase = 0; // 0 — собираем снежок, 2 — катим ком к крепости
  t = 0;
  phaseT = 0;
  wander = 0;
  wanderT = 0;
  noise = 0;
  pushCd = 1;
  pushing = false;
  hadBall = false;
  bigId = -1;

  constructor(public id: number) {
    this.inp = newInput(id === 0 ? -Math.PI / 2 : Math.PI / 2);
  }

  step(s: GameState, dt: number): Input {
    const inp = this.inp;
    const me = s.players[this.id];
    const foe = s.players[1 - this.id];
    this.t += dt;
    this.phaseT += dt;
    this.pushCd -= dt;
    if (this.pushing) {
      inp.lmb = false;
      this.pushing = false;
    }
    inp.mx = 0;
    inp.mz = 0;
    inp.sprint = false;
    if (me.st !== 0) {
      inp.lmb = false;
      inp.rmb = false;
      return inp;
    }
    const dx = foe.x - me.x;
    const dz = foe.z - me.z;
    const dist = Math.hypot(dx, dz);
    const toFoe = Math.atan2(-dx, -dz);
    const turn = (target: number, rate: number) => {
      inp.yaw += clamp(angDiff(inp.yaw, target), -rate * dt, rate * dt);
    };
    const pitchTo = (target: number, rate: number) => {
      inp.pitch += clamp(target - inp.pitch, -rate * dt, rate * dt);
    };

    if (me.held >= 0) {
      this.hadBall = true;
      inp.rmb = false;
      const ball = s.balls.find((b) => b.id === me.held);
      const small = !ball || ball.d < 0.3;
      const v = small ? 24 : 13;
      const maxRange = small ? 15 : 8;
      const aimYaw = toFoe + this.noise;
      turn(aimYaw, 5);
      const theta = 0.5 * Math.asin(Math.min(1, (9.8 * dist) / (v * v)));
      pitchTo(clamp(theta - 0.08, -0.2, 0.9), 3);
      if (dist > maxRange) inp.mz = 1;
      else inp.mx = Math.sin(this.t * 1.4) * 0.7;
      const aimed = Math.abs(angDiff(inp.yaw, aimYaw)) < 0.12;
      if (me.charge < 0) {
        if (aimed && dist < maxRange + 2 && !inp.lmb) {
          inp.lmb = true;
          inp.lmbC++;
        }
      } else if (me.charge >= 0.95) {
        inp.lmb = false;
      }
      return inp;
    }

    if (this.hadBall) {
      this.hadBall = false;
      this.noise = (Math.random() - 0.5) * 0.08;
      this.phase = Math.random() < 0.3 ? 2 : 0;
      this.bigId = -1;
      this.phaseT = 0;
    }
    inp.lmb = false;

    // толчок, если игрок рядом
    if (dist < 1.4 && foe.st === 0 && this.pushCd <= 0) {
      turn(toFoe, 8);
      inp.lmb = true;
      inp.lmbC++;
      this.pushing = true;
      this.pushCd = 2.2;
      return inp;
    }

    const roll = me.roll >= 0 ? s.balls.find((b) => b.id === me.roll) : undefined;
    if (this.phase === 2) {
      // большой ком: накатываем, затем заходим сзади и разгоняем ударом к вражеской крепости
      const gx = 1 - this.id === 0 ? -17.2 : 17.2;
      const big = this.bigId >= 0 ? s.balls.find((b) => b.id === this.bigId && b.mode === 0 && !b.dead) : undefined;
      if (this.bigId >= 0 && !big) {
        this.bigId = -1;
        this.phase = 0;
        this.phaseT = 0;
        inp.rmb = false;
        return inp;
      }
      if (!big) {
        // катим снег, пока ком не вырастет
        if (roll && (roll.d >= 1.0 || (roll.d >= LARGE_D && this.phaseT > 9))) {
          this.bigId = roll.id;
          inp.rmb = false;
          return inp;
        }
        turn(Math.atan2(-(gx - me.x), -(0 - me.z)), 2.5);
        pitchTo(-0.45, 3);
        if (!inp.rmb && inp.pitch < -0.3) {
          inp.rmb = true;
          inp.rmbC++;
        }
        inp.mz = 1;
        if (this.phaseT > 16 || (me.roll < 0 && this.phaseT > 1)) {
          this.phase = 0;
          inp.rmb = false;
          this.phaseT = 0;
        }
        return inp;
      }
      inp.rmb = false;
      pitchTo(0, 3);
      if (this.phaseT > 40) {
        this.phase = 0;
        this.bigId = -1;
        this.phaseT = 0;
        return inp;
      }
      const r = big.d / 2;
      let ux = gx - big.x;
      let uz = 0 - big.z;
      const ul = Math.hypot(ux, uz) || 1;
      ux /= ul;
      uz /= ul;
      const bSpeed = Math.hypot(big.vx, big.vz);
      if (bSpeed >= 3.5) return inp; // ком уже разогнан — ждём удара
      const bx = big.x - me.x;
      const bz = big.z - me.z;
      const dBall = Math.hypot(bx, bz) || 1;
      const gap = dBall - r - 0.3;
      const aligned = (bx * ux + bz * uz) / dBall > 0.8;
      if (gap < 0.7 && aligned) {
        const aim = Math.atan2(-ux, -uz);
        turn(aim, 9);
        inp.mz = 1;
        inp.sprint = true;
        if (Math.abs(angDiff(inp.yaw, aim)) < 0.25 && me.pushCd <= 0 && me.kickT <= 0) {
          inp.lmb = true;
          inp.lmbC++;
          this.pushing = true;
        }
        return inp;
      }
      // идём в точку за комом (на линии «ком → крепость»), с разбегом
      const sx = big.x - ux * (r + 0.3 + 0.5);
      const sz = big.z - uz * (r + 0.3 + 0.5);
      const dSpot = Math.hypot(sx - me.x, sz - me.z);
      turn(Math.atan2(-(sx - me.x), -(sz - me.z)), 5);
      inp.mz = 1;
      inp.sprint = dSpot > 3;
      // не толкаем ком по пути: огибаем
      if (aligned && gap < 2.2) inp.mx = Math.sin(this.t * 2) > 0 ? 1 : -1;
      return inp;
    }

    // собираем снежок
    this.wanderT -= dt;
    const edge = Math.abs(me.x) > 15.5 || Math.abs(me.z) > 8.5;
    if (this.wanderT <= 0 || edge) {
      this.wanderT = 1.5 + Math.random() * 2;
      this.wander = edge ? Math.atan2(-(0 - me.x), -(0 - me.z)) + (Math.random() - 0.5) : Math.random() * Math.PI * 2;
    }
    pitchTo(-0.55, 3);
    turn(this.wander, 2.2);
    if (roll && roll.d >= 0.22 && roll.d < LARGE_D) {
      inp.rmb = false; // отпускаем — снежок окажется в руках
      return inp;
    }
    if (!inp.rmb && inp.pitch < -0.3) {
      inp.rmb = true;
      inp.rmbC++;
    }
    inp.mz = 1;
    return inp;
  }
}
