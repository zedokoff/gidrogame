/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import { GameRenderer } from "@/game/render";
import { Sim } from "@/game/sim";
import { Snow } from "@/game/snow";
import { Bot } from "@/game/ai";
import { CLIMB_TIME, CRUSH_V, Input, MIN_HIT, SHOVEL_MAX, newInput } from "@/game/types";
import { HELP, Session } from "./Menu";

interface Hud {
  hp: number;
  stam: number;
  st: number;
  stT: number;
  heldD: number;
  heldIce: boolean;
  rollD: number;
  charge: number;
  g0: number;
  g1: number;
  g0down: boolean;
  g1down: boolean;
  sc: number[];
  kills: number;
  hurt: boolean;
  msgs: string[];
  hint: string;
  blk: boolean;
  parry: boolean;
  caught: boolean;
  item: number;
  itemV: number;
  steal: number;
  ping: number;
  onIce: boolean;
  bigV: number;
  bigDmg: number;
  climb: number;
  ride: boolean;
  rideV: number;
  stun: number;
}

const emptyHud: Hud = {
  hp: 100, stam: 100, st: 0, stT: 0, heldD: 0, heldIce: false, rollD: 0, charge: 0, g0: 1, g1: 1, g0down: false, g1down: false,
  sc: [0, 0], kills: 0, hurt: false, msgs: [], hint: "", blk: false, parry: false, caught: false, item: 0, itemV: 0, steal: 0, ping: -1, onIce: false, bigV: 0, bigDmg: 0, climb: 0, ride: false, rideV: 0, stun: 0,
};

function Bar({ v, color, label }: { v: number; color: string; label: string }) {
  return (
    <div className="mb-1 flex items-center gap-2">
      <span className="w-8 text-right text-xs font-black">{label}</span>
      <div className="h-4 w-48 border-2 border-black bg-[#1a2038]">
        <div className="h-full" style={{ width: `${Math.max(0, Math.min(100, v))}%`, background: color }} />
      </div>
    </div>
  );
}

export default function Game({ session, onExit }: { session: Session; onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hud, setHud] = useState<Hud>(emptyHud);
  const [locked, setLocked] = useState(false);
  const [showHelp, setShowHelp] = useState(true);
  const lockedRef = useRef(false);
  const [waiting, setWaiting] = useState(session.mode === "online");
  const mine = session.mode === "ai" ? 0 : session.id;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const localId = mine;
    const peer = session.mode === "online" ? session.peer : null;
    const sim = session.mode === "ai" ? new Sim(session.seed, session.water, session.shovel) : null;
    const bot = sim ? new Bot(1) : null;
    const snow = sim ? sim.snow : new Snow(session.seed);
    const renderer = new GameRenderer(canvas, snow, localId, !!peer);
    const input: Input = newInput(localId === 0 ? -Math.PI / 2 : Math.PI / 2);
    const keys: Record<string, boolean> = {};
    let networkState = session.mode === "online" ? session.state : null;
    let running = false;
    let alive = true;
    let ping = -1;
    const msgs: { t: number; s: string }[] = [];
    let hint = { t: 0, s: "" };

    const handleEvents = (evs: any[][]) => {
      for (const e of evs) {
        if (e[0] === "m") {
          msgs.push({ t: performance.now(), s: e[1] });
          if (msgs.length > 5) msgs.shift();
        } else if (e[0] === "h" && e[1] === localId) {
          hint = { t: performance.now(), s: e[2] };
        }
      }
    };

    if (peer) {
      peer.onMessage = m => {
        if (m.type === "pong") ping = Math.round(performance.now() - m.time);
        if (m.type !== "frame" || !networkState) return;
        if (!running) {
          running = true;
          setWaiting(false);
        }
        // Восстановление снега зависит от времени симуляции, а не от частоты кадров.
        snow.regrow(m.state.t - networkState.t);
        networkState = m.state;
        renderer.applyEvents(m.events, true);
        handleEvents(m.events);
      };
    }

    // ---------- ввод ----------
    let firstMove = true;
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      // Некоторые браузеры при захвате указателя сообщают скачок от кнопки к началу окна.
      if (firstMove) {
        firstMove = false;
        if (Math.hypot(e.movementX, e.movementY) > 200) return;
      }
      input.yaw -= e.movementX * 0.0022;
      input.pitch = Math.max(-1.5, Math.min(1.5, input.pitch - e.movementY * 0.0022));
    };
    const onMouseDown = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      if (e.button === 0) {
        input.lmb = true;
        input.lmbC++;
      } else if (e.button === 2) {
        input.rmb = true;
        input.rmbC++;
      }
      e.preventDefault();
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) input.lmb = false;
      else if (e.button === 2) input.rmb = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || !lockedRef.current) return;
      keys[e.code] = true;
      if (e.code === "Space") {
        input.jumpC++;
        e.preventDefault();
      }
      if (e.code === "KeyQ") input.kickC++;
      if (e.code === "KeyE") input.useC++;
      if (e.code === "KeyF") input.drinkC++;
      if (e.code === "KeyH") setShowHelp((v) => !v);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };
    const onBlur = () => {
      for (const k of Object.keys(keys)) keys[k] = false;
      input.lmb = false;
      input.rmb = false;
      input.mx = input.mz = 0;
      input.sprint = input.jump = input.use = false;
      if (running) peer?.send({ type: "input", input });
    };
    const onLock = () => {
      const l = document.pointerLockElement === canvas;
      lockedRef.current = l;
      setLocked(l);
      if (!l) {
        firstMove = true;
        onBlur();
      } else if (!running) peer?.send({ type: "ready" });
    };
    const onCtx = (e: Event) => e.preventDefault();
    const onResize = () => renderer.resize();
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("pointerlockchange", onLock);
    document.addEventListener("contextmenu", onCtx);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onResize);

    // ---------- цикл ----------
    let last = performance.now();
    let acc = 0;
    let lastSent = -Infinity;
    let hudT = 0;
    let raf = 0;
    const STEP = 1 / 60;

    const loop = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      input.mx = (keys["KeyD"] ? 1 : 0) - (keys["KeyA"] ? 1 : 0);
      input.mz = (keys["KeyW"] ? 1 : 0) - (keys["KeyS"] ? 1 : 0);
      input.sprint = !!(keys["ShiftLeft"] || keys["ShiftRight"]);
      input.use = !!keys["KeyE"];
      input.jump = !!keys["Space"];

      let state = networkState;
      if (sim) {
        sim.inputs[0] = input;
        const paused = !lockedRef.current; // тренировка встаёт на паузу вместе с меню
        if (bot && !paused) sim.inputs[1] = bot.step(sim.s, dt);
        if (!paused) {
          acc += dt;
          let n = 0;
          while (acc >= STEP && n < 5) {
            sim.step(STEP);
            acc -= STEP;
            n++;
          }
          if (n === 5) acc = 0;
        }
        const evs = sim.events;
        sim.events = [];
        renderer.applyEvents(evs, false);
        handleEvents(evs);
        state = sim.s;
      } else if (peer && running && now - lastSent >= 15) {
        lastSent = now;
        peer.send({ type: "input", input });
      }

      if (state) {
        renderer.render(state, input, dt);
        hudT += dt;
        if (hudT > 0.1) {
          hudT = 0;
          const p = state.players[localId];
          const hb = p.held >= 0 ? state.balls.find((b) => b.id === p.held) : undefined;
          const rb = p.roll >= 0 ? state.balls.find((b) => b.id === p.roll) : undefined;
          const it = p.item > 0 ? state.items.find((i) => i.id === p.itemId) : undefined;
          // самый быстрый большой ком, которого разогнал этот игрок
          let bigV = 0;
          let bigDmg = 0;
          for (const b of state.balls) {
            if (b.mode !== 0 || b.d < 0.75 || b.owner !== localId) continue;
            const v = Math.hypot(b.vx, b.vz);
            if (v > bigV) {
              bigV = v;
              bigDmg = b.d * 25 * v * (b.ice ? 2 : 1);
            }
          }
          const t = performance.now();
          while (msgs.length && t - msgs[0].t > 6000) msgs.shift();
          setHud({
            hp: p.hp,
            stam: p.stam,
            st: p.st,
            stT: p.stT,
            heldD: hb ? hb.d : 0,
            heldIce: !!hb?.ice,
            rollD: rb ? rb.d : 0,
            charge: p.charge > 0 ? Math.min(1, p.charge) : 0,
            g0: state.gates[0].hp / state.gates[0].max,
            g1: state.gates[1].hp / state.gates[1].max,
            g0down: state.gates[0].down,
            g1down: state.gates[1].down,
            sc: state.scores,
            kills: p.kills,
            hurt: p.hurtT > 0.15,
            msgs: msgs.map((m) => m.s),
            hint: t - hint.t < 3500 ? hint.s : "",
            item: p.item,
            itemV: it ? it.v : 0,
            steal: p.useT / 0.9,
            ping,
            onIce: snow.wetAt(p.x, p.z) > 0.2,
            bigV,
            bigDmg,
            climb: p.climb / CLIMB_TIME,
            ride: p.ride >= 0,
            rideV: Math.hypot(p.vx, p.vz),
            stun: p.stun,
            blk: p.rmbMode === 6,
            parry: p.rmbMode === 6 && p.parryT > 0,
            caught: p.catchFx > 0,
          });
        }
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      if (peer) peer.onMessage = () => {};
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("pointerlockchange", onLock);
      document.removeEventListener("contextmenu", onCtx);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onResize);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      renderer.dispose();
    };
  }, [session, mine]);

  const lock = useCallback(() => {
    canvasRef.current?.requestPointerLock();
  }, []);

  const heldLabel = (d: number, ice: boolean) => {
    const cm = Math.round(d * 100);
    const kind = d < 0.3 ? "Снежок" : d < 0.75 ? "Ком" : "Огромный ком";
    return `${ice ? "Ледяной " : ""}${kind} ${cm} см`;
  };
  const stateText =
    hud.st === 1 ? "Вы упали!" : hud.st === 2 ? "Вас выбили… возрождение" : hud.st === 3 ? `Вас впечатало в ком! Возрождение через ${Math.ceil(hud.stT)}` : "";
  const title = session.mode === "ai" ? "Тренировка: ты — зелёный, соперник — ИИ" : mine === 0 ? "Ты — зелёный" : "Ты — оранжевый";

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black font-mono text-white select-none">
      <canvas ref={canvasRef} onClick={lock} className="block h-full w-full" style={{ imageRendering: "pixelated" }} />

      <div className="pointer-events-none absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 border-2 border-white/80 mix-blend-difference" />
      {hud.charge > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-[56%] h-3 w-40 -translate-x-1/2 border-2 border-black bg-black/60">
          <div className="h-full" style={{ width: `${hud.charge * 100}%`, background: hud.charge > 0.85 ? "#ff6b6b" : "#ffd43b" }} />
        </div>
      )}
      {hud.steal > 0.02 && (
        <div className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 text-center text-xs">
          <div className="mb-1 text-[#ffe066]">Отнимаем предмет…</div>
          <div className="h-3 w-40 border-2 border-black bg-black/60">
            <div className="h-full bg-[#ffa94d]" style={{ width: `${Math.min(100, hud.steal * 100)}%` }} />
          </div>
        </div>
      )}
      {(hud.blk || hud.caught) && (
        <div className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 text-center text-xs">
          {hud.caught ? (
            <div className="border-2 border-black bg-[#2b8a3e]/80 px-3 py-1 text-sm font-bold text-white">ПАРИРОВАНИЕ! Снежок пойман</div>
          ) : (
            <div className={"border-2 border-black px-3 py-1 text-sm font-bold text-white " + (hud.parry ? "bg-[#f59f00]/90" : "bg-[#1c7ed6]/80")}>
              {hud.parry ? "ЛОВИ!" : "БЛОК −50% урона"}
            </div>
          )}
        </div>
      )}
      {hud.climb > 0.02 && (
        <div className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 text-center text-xs">
          <div className="mb-1 text-[#ffe066]">Взбираешься на ком… держи ПКМ + пробел</div>
          <div className="h-3 w-48 border-2 border-black bg-black/60">
            <div className="h-full bg-[#74c0fc]" style={{ width: `${Math.min(100, hud.climb * 100)}%` }} />
          </div>
        </div>
      )}
      {hud.stun > 0 && hud.st === 0 && (
        <>
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(20,10,50,0.55)_100%)]" />
          <div className="pointer-events-none absolute left-1/2 top-1/4 -translate-x-1/2 bg-black/60 px-4 py-2 text-center text-xl font-black text-[#ffe066]">
            ✦ ОГЛУШЁН ✦ {Math.ceil(hud.stun)} с
            <div className="text-[11px] font-normal text-white/70">ты шатаешься и не можешь действовать</div>
          </div>
        </>
      )}
      {hud.hurt && <div className="pointer-events-none absolute inset-0 bg-red-600/30" />}
      {hud.st !== 0 && <div className="pointer-events-none absolute inset-0 bg-[#0b1030]/30" />}
      {hud.onIce && <div className="pointer-events-none absolute inset-0 bg-cyan-300/10" />}

      <div className="pointer-events-none absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-4 text-xs font-black">
        <div className="text-right">
          <div className="mb-1 text-[#69db7c]">ЗЕЛЁНЫЕ {mine === 0 ? "(ты)" : ""}</div>
          <div className="h-4 w-56 border-2 border-black bg-[#1a2038]">
            <div className="ml-auto h-full bg-[#37b24d]" style={{ width: `${hud.g0 * 100}%` }} />
          </div>
          <div className="mt-0.5 text-[10px] text-white/70">{hud.g0down ? "крепость разрушена" : "крепость"}</div>
        </div>
        <div className="shrink-0 whitespace-nowrap border-2 border-black bg-black/60 px-3 py-1 text-xl">
          {hud.sc[0]} : {hud.sc[1]}
        </div>
        <div>
          <div className="mb-1 text-[#ffa94d]">
            ОРАНЖЕВЫЕ {mine === 1 ? "(ты)" : ""} {session.mode === "ai" ? "· ИИ" : ""}
          </div>
          <div className="h-4 w-56 border-2 border-black bg-[#1a2038]">
            <div className="h-full bg-[#f59f00]" style={{ width: `${hud.g1 * 100}%` }} />
          </div>
          <div className="mt-0.5 text-[10px] text-white/70">{hud.g1down ? "крепость разрушена" : "крепость"}</div>
        </div>
      </div>

      <div className="pointer-events-none absolute right-3 top-3 text-right text-[11px] text-white/70">
        {session.mode === "ai" ? "Тренировка" : hud.ping >= 0 ? `пинг ${hud.ping} мс` : "Онлайн"}
      </div>

      <div className="pointer-events-none absolute left-1/2 top-24 w-[34rem] max-w-[90vw] -translate-x-1/2 space-y-1 text-center text-sm">
        {hud.msgs.map((m, i) => (
          <div key={i + m} className="bg-black/50 px-2 py-0.5">
            {m}
          </div>
        ))}
      </div>
      {hud.hint && <div className="pointer-events-none absolute bottom-28 left-1/2 max-w-[90vw] -translate-x-1/2 bg-black/60 px-3 py-1 text-center text-sm text-[#ffe066]">{hud.hint}</div>}
      {stateText && <div className="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 bg-black/60 px-4 py-2 text-2xl font-black text-[#ff8787]">{stateText}</div>}

      <div className="pointer-events-none absolute bottom-4 left-4">
        <Bar v={hud.hp} color="#e03131" label="HP" />
        <Bar v={hud.stam} color="#4dabf7" label="СТМ" />
        <div className="mt-1 text-xs text-white/70">Убито/раздавлено: {hud.kills}</div>
      </div>
      <div className="pointer-events-none absolute bottom-4 right-4 space-y-1 text-right text-sm">
        {hud.item === 1 && (
          <div className="bg-black/50 px-2 py-1">
            🪏 Лопата · блоков: <b className="text-[#ffe066]">{Math.floor(hud.itemV)}</b>/{SHOVEL_MAX}
            <div className="ml-auto mt-1 h-2 w-32 border border-black bg-[#1a2038]">
              <div className="h-full bg-[#ffd43b]" style={{ width: `${(hud.itemV / SHOVEL_MAX) * 100}%` }} />
            </div>
          </div>
        )}
        {hud.item === 2 && (
          <div className="bg-black/50 px-2 py-1">
            💧 Вода: <b className="text-[#74c0fc]">{Math.round(hud.itemV * 100)}%</b>
            <div className="ml-auto mt-1 h-2 w-32 border border-black bg-[#1a2038]">
              <div className="h-full bg-[#339af0]" style={{ width: `${hud.itemV * 100}%` }} />
            </div>
          </div>
        )}
        {hud.heldD > 0 && (
          <div className="bg-black/50 px-2 py-1">
            В руках: {heldLabel(hud.heldD, hud.heldIce)} · урон {Math.round(hud.heldD * 50 * (hud.heldIce ? 2 : 1))}
          </div>
        )}
        {hud.ride && (
          <div className="bg-black/60 px-2 py-1">
            🏂 Стоишь на коме · скорость <b className="text-[#ffe066]">{hud.rideV.toFixed(1)} м/с</b>
            <div className="text-[10px] text-white/60">WASD — катить · Shift — быстрее · Пробел — спрыгнуть / перепрыгнуть на соседний ком</div>
            <div className="text-[10px] text-[#ff8787]">снежок в тебя — и ты упадёшь, оглушение 10 с</div>
          </div>
        )}
        {hud.rollD > 0 && hud.rollD < 0.75 && <div className="bg-black/50 px-2 py-1">Катишь: {Math.round(hud.rollD * 100)} см</div>}
        {hud.rollD >= 0.75 && (
          <div className="bg-black/50 px-2 py-1">
            Держишь ком: {Math.round(hud.rollD * 100)} см — иди вперёд (Shift) и он разгоняется, <b className="text-[#ffe066]">ЛКМ — удар</b>
            <div className="text-[10px] text-white/60">ПКМ + пробел 5 с — взобраться на ком · отпусти ПКМ рядом со стопкой — закатится на снеговика</div>
          </div>
        )}
        {hud.bigV > 0.3 && (
          <div className="bg-black/60 px-2 py-1">
            Скорость кома: <b style={{ color: hud.bigV >= MIN_HIT ? "#ff8787" : "#adb5bd" }}>{hud.bigV.toFixed(1)} м/с</b>
            {hud.bigV >= MIN_HIT ? (
              <span className="text-[#ff8787]"> · давит игроков, урон постройкам ≈ {Math.round(hud.bigDmg)}</span>
            ) : hud.bigV >= CRUSH_V ? (
              <span className="text-[#ffa94d]"> · давит игроков · для урона постройкам нужно ≥ {MIN_HIT}</span>
            ) : (
              <span className="text-white/60"> · мало, нужен разгон</span>
            )}
            <div className="ml-auto mt-1 h-2 w-40 border border-black bg-[#1a2038]">
              <div className="h-full" style={{ width: `${Math.min(100, (hud.bigV / 10) * 100)}%`, background: hud.bigV >= MIN_HIT ? "#e03131" : "#868e96" }} />
            </div>
          </div>
        )}
      </div>

      {locked && waiting && (
        <div role="status" className="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 border-2 border-[#9db2d8] bg-[#0c1433] px-5 py-3 text-center font-bold text-[#ffe066]">
          Ждём, пока соперник нажмёт «Играть»…
        </div>
      )}

      {showHelp && locked && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 hidden w-[32rem] -translate-x-1/2 bg-black/50 p-2 text-[11px] leading-4 text-white/80 xl:block">
          <p><b className="text-white">ПКМ</b> — катить / лопата: набрать, блок / вода: полить, заморозить</p>
          <p><b className="text-white">ПКМ с пустыми руками (глядя вперёд)</b> — блок: −50% урона, не сбивает · нажать точно в момент попадания — поймать снежок</p>
          <p><b className="text-white">ЛКМ</b> — бросок / толчок / удар лопатой · <b className="text-white">Q</b> — пинок</p>
          <p><b className="text-white">E</b> — взять / бросить / отнять лопату и воду · <b className="text-white">F</b> — выпить · <b className="text-white">H</b> — скрыть</p>
        </div>
      )}

      {!locked && (
        <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-black/65 p-4">
          <div className="w-full max-w-xl border-4 border-[#9db2d8] bg-[#0c1433] p-6 shadow-[8px_8px_0_#000]">
            <h2 className="text-2xl font-black text-[#dff0ff]">{title}</h2>
            <div className="mt-3 max-h-[50vh] space-y-1 overflow-y-auto text-xs text-[#9db2d8]">
              {HELP.map(([k, v]) => (
                <p key={k}>
                  <b className="text-white">{k}</b> — {v}
                </p>
              ))}
            </div>
            <div className="mt-5 flex gap-3">
              <button onClick={lock} className="flex-1 border-4 border-black bg-[#37b24d] px-4 py-3 font-black uppercase text-black shadow-[4px_4px_0_#000]">
                Играть (клик)
              </button>
              <button onClick={() => onExit()} className="border-4 border-black bg-[#e03131] px-4 py-3 font-black uppercase text-white shadow-[4px_4px_0_#000]">
                Выйти
              </button>
            </div>
            <p className="mt-3 text-xs text-[#a5d8ff]">
              {session.mode === "ai" ? "В тренировке игра ставится на паузу, пока открыто это меню."
                : waiting ? "Матч начнётся, когда оба нажмут «Играть». На подготовку есть 2 минуты."
                : "Онлайн-матч продолжается. При выходе игра завершится для обоих."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
