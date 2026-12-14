import { useEffect, useRef, useState } from "react";
import { Game, type HudState } from "./game/Game";

const isTouch = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(pointer: coarse)").matches || "ontouchstart" in window);

function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex min-w-7 items-center justify-center rounded-md border border-white/25 bg-white/10 px-1.5 py-0.5 text-xs font-bold text-white shadow-[0_2px_0_rgba(255,255,255,0.15)]">
      {children}
    </kbd>
  );
}

function ControlRow({ keys, label }: { keys: React.ReactNode; label: string }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm text-teal-50/90">
      <span className="flex items-center gap-1">{keys}</span>
      <span className="text-right text-teal-100/70">{label}</span>
    </div>
  );
}

function TouchButton({
  label,
  className = "",
  onDown,
  onUp,
}: {
  label: string;
  className?: string;
  onDown: () => void;
  onUp?: () => void;
}) {
  return (
    <button
      className={
        "pointer-events-auto flex items-center justify-center rounded-full border-2 border-white/40 bg-black/35 text-xs font-bold text-white backdrop-blur active:bg-cyan-400/50 " +
        className
      }
      onPointerDown={(e) => {
        e.preventDefault();
        onDown();
      }}
      onPointerUp={() => onUp?.()}
      onPointerLeave={() => onUp?.()}
      onPointerCancel={() => onUp?.()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const radarRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const touch = useRef(isTouch()).current;

  useEffect(() => {
    const g = new Game(hostRef.current!, radarRef.current, setHud);
    g.touchMode = touch;
    gameRef.current = g;
    return () => {
      g.dispose();
      gameRef.current = null;
    };
  }, [touch]);

  const game = () => gameRef.current;
  const phase = hud?.phase ?? "menu";
  const playing = phase === "playing" || phase === "paused";
  const hpPct = hud ? (hud.hp / hud.maxHp) * 100 : 100;

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#e4edef]">
      <div ref={hostRef} className="absolute inset-0" />

      {/* ───── HUD ───── */}
      <div className={"pointer-events-none absolute inset-0 " + (playing ? "" : "hidden")}>
        {hud && (
          <>
            {/* урон */}
            {hud.hurtKey > 0 && (
              <div
                key={"h" + hud.hurtKey}
                className="anim-hurt absolute inset-0"
                style={{ boxShadow: "inset 0 0 160px 40px rgba(255,40,60,0.75)" }}
              />
            )}
            {hud.lowHp && (
              <div className="anim-low absolute inset-0" style={{ boxShadow: "inset 0 0 200px 20px rgba(255,0,40,0.9)" }} />
            )}

            {/* прицел */}
            <div className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2">
              <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_4px_#000]" />
              {[0, 90, 180, 270].map((r) => (
                <div
                  key={r}
                  className="absolute left-1/2 top-1/2 h-2.5 w-0.5 origin-bottom bg-white/90 shadow-[0_0_3px_#000]"
                  style={{ transform: `translate(-50%,-100%) rotate(${r}deg) translateY(-6px)` }}
                />
              ))}
            </div>
            {hud.hitKey > 0 && (
              <div
                key={"m" + hud.hitKey}
                className="anim-hit absolute left-1/2 top-1/2 h-9 w-9"
                style={{ color: hud.hitKill ? "#ff4d4d" : "#ffffff" }}
              >
                <svg viewBox="0 0 36 36" className="h-full w-full" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                  <path d="M6 6l7 7M30 6l-7 7M6 30l7-7M30 30l-7-7" />
                </svg>
              </div>
            )}

            {/* волна / очки */}
            <div className="absolute left-3 top-3 sm:left-5 sm:top-5">
              <div className="rounded-2xl border border-white/20 bg-[#06282c]/70 px-4 py-2.5 text-white shadow-lg backdrop-blur">
                <div className="flex items-baseline gap-3">
                  <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-200/80">Волна</span>
                  <span className="text-2xl font-black leading-none">{hud.wave}</span>
                </div>
                <div className="mt-1 flex items-baseline gap-3 text-sm">
                  <span className="text-cyan-100/70">Очки</span>
                  <span className="font-bold tabular-nums">{hud.score}</span>
                </div>
                <div className="mt-0.5 flex items-baseline gap-3 text-xs text-cyan-100/60">
                  <span>Осталось</span>
                  <span className="tabular-nums">{hud.remaining}</span>
                </div>
              </div>
            </div>

            {/* босс */}
            {hud.boss && (
              <div className="absolute left-1/2 top-3 w-[min(520px,52vw)] -translate-x-1/2 sm:top-5">
                <div className="mb-1 text-center text-xs font-black uppercase tracking-[0.3em] text-fuchsia-200 drop-shadow">
                  {hud.boss.name}
                </div>
                <div className="h-3 overflow-hidden rounded-full border border-fuchsia-200/50 bg-black/50">
                  <div
                    className="h-full bg-gradient-to-r from-fuchsia-500 to-indigo-400 transition-[width] duration-150"
                    style={{ width: `${(hud.boss.hp / hud.boss.max) * 100}%` }}
                  />
                </div>
              </div>
            )}

            {/* баннер волны */}
            {hud.banner.key > 0 && (
              <div
                key={"b" + hud.banner.key}
                className={"anim-banner absolute left-1/2 -translate-x-1/2 text-center " + (hud.boss ? "top-24" : "top-[18%]")}
              >
                <div className="text-4xl font-black uppercase text-white drop-shadow-[0_3px_12px_rgba(0,60,90,0.9)] sm:text-6xl">
                  {hud.banner.text}
                </div>
                <div className="mt-2 text-sm font-semibold tracking-wide text-cyan-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] sm:text-lg">
                  {hud.banner.sub}
                </div>
              </div>
            )}

            {/* сообщения */}
            {hud.pickupMsg.key > 0 && (
              <div
                key={"p" + hud.pickupMsg.key}
                className="anim-msg absolute left-1/2 top-[62%] -translate-x-1/2 rounded-full bg-[#06282c]/75 px-4 py-1.5 text-sm font-bold text-emerald-200 shadow backdrop-blur"
              >
                {hud.pickupMsg.text}
              </div>
            )}

            {/* здоровье */}
            <div className={"absolute left-3 sm:left-5 " + (touch ? "bottom-[46%]" : "bottom-5")}>
              <div className="w-56 rounded-2xl border border-white/20 bg-[#06282c]/70 p-3 text-white shadow-lg backdrop-blur sm:w-72">
                <div className="mb-1.5 flex items-baseline justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-200/80">Корпус</span>
                  <span className="text-xl font-black tabular-nums">{hud.hp}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-black/40">
                  <div
                    className={
                      "h-full rounded-full transition-[width] duration-200 " +
                      (hpPct > 50 ? "bg-gradient-to-r from-emerald-400 to-teal-300" : hpPct > 25 ? "bg-amber-400" : "bg-red-500")
                    }
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* патроны */}
            <div className={"absolute right-3 sm:right-5 " + (touch ? "bottom-[46%]" : "bottom-5")}>
              <div className="w-52 rounded-2xl border border-white/20 bg-[#06282c]/70 p-3 text-white shadow-lg backdrop-blur">
                <div className="flex items-end justify-between">
                  <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-yellow-200/80">
                    {hud.reloading ? "Перезарядка…" : "Разрядник"}
                  </div>
                  <div className="text-right">
                    <span className={"text-3xl font-black tabular-nums " + (hud.mag === 0 ? "text-red-400" : "")}>{hud.mag}</span>
                    <span className="ml-1 text-sm text-white/60">/ {hud.reserve}</span>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-200/80">Волна</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/40">
                    <div
                      className={"h-full rounded-full " + (hud.shock >= 1 ? "bg-cyan-300 shadow-[0_0_8px_#67e8f9]" : "bg-cyan-700")}
                      style={{ width: `${Math.max(0, Math.min(1, hud.shock)) * 100}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-white/70">{touch ? "" : "E"}</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* сенсорное управление */}
        {touch && playing && (
          <>
            <div className="absolute bottom-6 left-6 h-28 w-28 rounded-full border-2 border-white/30 bg-black/20" />
            <div className="absolute bottom-6 right-5 flex flex-col items-end gap-3">
              <div className="flex gap-3">
                <TouchButton label="ВОЛНА" className="h-14 w-14" onDown={() => game()?.shock()} />
                <TouchButton label="ПРЫЖОК" className="h-14 w-14" onDown={() => game()?.jump()} />
              </div>
              <div className="flex gap-3">
                <TouchButton label="R" className="h-12 w-12" onDown={() => game()?.reload()} />
                <TouchButton
                  label="ОГОНЬ"
                  className="h-20 w-20 border-cyan-200/70 bg-cyan-500/30 text-sm"
                  onDown={() => game()?.setFire(true)}
                  onUp={() => game()?.setFire(false)}
                />
              </div>
            </div>
          </>
        )}
      </div>

      {/* радар */}
      <canvas
        ref={radarRef}
        width={170}
        height={170}
        className={
          "pointer-events-none absolute right-3 top-3 h-[120px] w-[120px] rounded-full border-2 border-white/30 shadow-lg sm:right-5 sm:top-5 sm:h-[170px] sm:w-[170px] " +
          (playing ? "" : "hidden")
        }
        style={{ cursor: "default" }}
      />

      {/* ───── Меню ───── */}
      {phase === "menu" && (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-[#03242a]/70 via-[#03242a]/35 to-[#03242a]/80 p-4">
          <div className="max-h-full w-full max-w-3xl overflow-auto rounded-3xl border border-white/20 bg-[#06282c]/80 p-6 text-white shadow-2xl backdrop-blur-md sm:p-9">
            <div className="anim-float mb-1 text-xs font-bold uppercase tracking-[0.4em] text-cyan-300">Вырицкая ГЭС · Оборона</div>
            <h1 className="text-5xl font-black leading-none tracking-tight sm:text-7xl">
              ГИДРО<span className="bg-gradient-to-r from-cyan-300 to-sky-500 bg-clip-text text-transparent">ШТОРМ</span>
            </h1>
            <p className="mt-4 max-w-xl text-base text-teal-50/85">
              Плотина проснулась: из реки и водосброса поднимаются водные элементали. Вооружитесь электроразрядником,
              бегайте по берегам, мосту и крыше станции — и не дайте воде победить. Бейте в светящееся ядро — урон вдвое больше.
            </p>

            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <div className="space-y-2.5 rounded-2xl bg-white/5 p-4">
                <div className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Управление</div>
                {touch ? (
                  <div className="space-y-1.5 text-sm text-teal-50/85">
                    <div>Левая часть экрана — движение</div>
                    <div>Правая часть — обзор</div>
                    <div>Кнопки справа — огонь, прыжок, волна, перезарядка</div>
                  </div>
                ) : (
                  <>
                    <ControlRow keys={<><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key></>} label="Ходьба" />
                    <ControlRow keys={<Key>Shift</Key>} label="Бег" />
                    <ControlRow keys={<Key>Пробел</Key>} label="Прыжок" />
                    <ControlRow keys={<Key>ЛКМ</Key>} label="Огонь" />
                    <ControlRow keys={<><Key>E</Key><Key>ПКМ</Key></>} label="Шоковая волна" />
                    <ControlRow keys={<Key>R</Key>} label="Перезарядка" />
                    <ControlRow keys={<Key>Esc</Key>} label="Пауза" />
                  </>
                )}
              </div>
              <div className="space-y-2 rounded-2xl bg-white/5 p-4 text-sm text-teal-50/85">
                <div className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">Враги</div>
                <div><span className="font-bold text-sky-300">● Капля-бегунок</span> — бросается и взрывается</div>
                <div><span className="font-bold text-blue-400">● Водный элементаль</span> — стреляет сгустками</div>
                <div><span className="font-bold text-emerald-300">● Гидро-голем</span> — сокрушительный удар</div>
                <div><span className="font-bold text-fuchsia-300">● Повелитель Потока</span> — босс каждой 5-й волны</div>
                <div className="pt-1 text-xs text-teal-100/60">Элементали умеют взбираться по стенам к игроку, который стоит выше.</div>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <button
                onClick={() => game()?.start()}
                className="rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-500 px-9 py-4 text-lg font-black uppercase tracking-widest text-[#03242a] shadow-[0_8px_30px_rgba(34,211,238,0.45)] transition hover:scale-[1.03] hover:brightness-110 active:scale-95"
              >
                В бой
              </button>
              {hud && hud.best > 0 && (
                <div className="text-sm text-teal-100/80">
                  Рекорд: <span className="font-black text-yellow-200">{hud.best}</span>
                </div>
              )}
            </div>
            <div className="mt-5 text-[11px] text-teal-100/40">
              Модель локации — «Вырицкая ГЭС», макет по 5 фотографиям (zedokoff/gidrogame).
            </div>
          </div>
        </div>
      )}

      {/* ───── Пауза ───── */}
      {phase === "paused" && (
        <div
          className="absolute inset-0 flex cursor-pointer items-center justify-center bg-[#03242a]/60 backdrop-blur-sm"
          onClick={() => game()?.resume()}
        >
          <div className="rounded-3xl border border-white/20 bg-[#06282c]/85 px-10 py-8 text-center text-white shadow-2xl">
            <div className="text-xs font-bold uppercase tracking-[0.4em] text-cyan-300">Пауза</div>
            <div className="mt-2 text-3xl font-black">Нажмите, чтобы продолжить</div>
            <div className="mt-3 text-sm text-teal-100/60">Волна {hud?.wave} · Очки {hud?.score}</div>
          </div>
        </div>
      )}

      {/* ───── Конец игры ───── */}
      {phase === "dead" && hud && (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-red-950/60 to-[#03242a]/85 p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/20 bg-[#06282c]/90 p-8 text-center text-white shadow-2xl backdrop-blur">
            <div className="text-xs font-bold uppercase tracking-[0.4em] text-red-300">Станция затоплена</div>
            <div className="mt-2 text-4xl font-black">Вы пали</div>
            <div className="mt-6 grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-white/5 p-3">
                <div className="text-2xl font-black">{hud.wave}</div>
                <div className="text-[11px] uppercase tracking-wider text-teal-100/60">Волна</div>
              </div>
              <div className="rounded-xl bg-white/5 p-3">
                <div className="text-2xl font-black">{hud.kills}</div>
                <div className="text-[11px] uppercase tracking-wider text-teal-100/60">Убито</div>
              </div>
              <div className="rounded-xl bg-white/5 p-3">
                <div className="text-2xl font-black text-yellow-200">{hud.score}</div>
                <div className="text-[11px] uppercase tracking-wider text-teal-100/60">Очки</div>
              </div>
            </div>
            <div className="mt-3 text-sm text-teal-100/70">
              Рекорд: <span className="font-bold text-yellow-200">{hud.best}</span>
            </div>
            <button
              onClick={() => game()?.start()}
              className="mt-6 w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-sky-500 py-3.5 text-base font-black uppercase tracking-widest text-[#03242a] shadow-lg transition hover:brightness-110 active:scale-95"
            >
              Ещё раз
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
