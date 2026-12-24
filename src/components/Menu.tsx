
import { useEffect, useRef, useState } from "react";
import { openPeer, Peer, serverUrl } from "../game/net";

export type Session = {
  mode: "ai" | "host" | "guest";
  seed: number;
  water: boolean;
  shovel: boolean;
  peer?: Peer;
};

export const HELP: [string, string][] = [
  ["WASD / Shift / Пробел", "ходьба / бег / прыжок"],
  ["ПКМ (держать, глядя на снег)", "собирать и катить снег перед собой: снежок → ком. Когда ком вырастет до 75 см, он становится тяжёлым — физическим объектом на земле"],
  ["ПКМ — блок (пустые руки, смотри вперёд)", "держи ПКМ, повернувшись лицом к летящему снежку: урон −50%, тебя не опрокинет. В блоке нельзя толкать, бить и бегать, ходишь медленнее"],
  ["ПКМ — парирование", "нажми ПКМ точно в момент попадания снежка (окно ≈0.2 с, при частом спаме не работает) — снежок ловится в руки, бросай его обратно ЛКМ"],
  ["ПКМ клик", "взять маленький шар / положить шар / поставить сверху на другой шар"],
  ["Большой ком: тянуть и толкать", "подойди вплотную, смотри на ком, ПКМ — хват. Иди назад — тянешь, иди вперёд — толкаешь: тяжёлый ком трогается медленно и плавно разгоняется (до ~3 м/с). Без зажатого ПКМ большой ком не сдвигается — он как стена"],
  ["Большой ком: разгон и давка", "ЛКМ-толчок (лучше с разбега), пинок Q или удар лопатой тоже разгоняют ком — дальше он катится по инерции. Катящийся ком (от ПКМ-толчка или ЛКМ-удара — без разницы) ДАВИТ игрока: тот наматывается на ком и возрождается. Давит того, кто не толкал ком последним — соперник может перетолкнуть ком на тебя, а ты — на него. Ком на скорости ≥ 3.5 м/с ломает крепость, блоки и снеговиков, но теряет при ударе часть HP — разрушается, только когда HP кончились. Катание по снегу его лечит (над повреждённым комом появляется полоска HP)"],
  ["Комы между собой", "ком давит любой шар, который на 30% меньше него. Шары сравнимого размера просто сталкиваются: оба теряют часть HP, а движущийся ком передаёт соседу часть импульса и слегка сдвигает его"],
  ["Шары: давка и урон", "Большой ком давит шары, которые ≥30% меньше — в любом режиме: катишь ногами сверху, толкаешь руками или после пинка. Урон между шарами считается по разнице размера (крепость, коэфф. 3) и скорости (коэфф. 1.5): кто больше и быстрее — тот бьёт сильнее; у каждого шара есть HP, разрушается только при HP ≤ 0"],
  ["Остановить ком (то же толкание)", "это то же самое толкание: держи ПКМ и давись на ком. Давишь по ходу кома — он разгоняется (в том числе если отпустил ПКМ и снова ухватил катящийся от тебя ком), давишь против хода — гасишь его в 2.5 раза сильнее и можешь развернуть. Ухватить можно медленный ком (≤1.5 м/с) или тот, что катится от тебя. Если два шара толкают друг на друга — комы упираются: выигрывает более тяжёлый и тот, кого толкают сильнее; толкаешь цепочку — ускорение делится на массу"],
  ["Взобраться на ком", "держа ком ПКМ (хват), зажми ПРОБЕЛ на 5 секунд — залезешь наверх. Катай ком ногами (WASD, Shift — быстрее): давишь игроков и мелкие шары. Пробел — спрыгнуть или перепрыгнуть на соседний большой ком. Тебя собьёт любой снежок; если ком под тобой разрушился или тебя сбили — падение оглушает на 10 секунд (медленно ходишь, не можешь действовать)"],
  ["Ком к снеговику", "подтащи тяжёлый ком к стопке и отпусти ПКМ — он закатится наверх (каждый шар ≥15% меньше нижнего). Три шара = снеговик"],
  ["ЛКМ с шаром (держать)", "заряд броска, отпустить — бросить"],
  ["ЛКМ без шара / Q", "толчок / пинок: сбивает с ног игрока, разгоняет большие комы, ломает мелкие шары, снеговиков, блоки"],
  ["E", "подобрать лопату или бутылку рядом / бросить. Держи E рядом с соперником — отнять предмет (лопата одна на двоих)"],
  ["Лопата", "ПКМ держать и идти по снегу, глядя вниз — набрать снег · ПКМ клик — поставить блок (в 3 раза сильнее ноги: ЛКМ — удар по шарам, блокам, снеговикам; игроков не бьёт)"],
  ["Башня", "2 блока друг на друге + ЛЕДЯНОЙ снежок сверху (заморозь снежок водой; обычный не подходит) — ПКМ со снежком в руках по блокам. Башня обстреливает вражеских снеговиков"],
  ["Вода (если включена)", "F — выпить (+HP) · ПКМ по шару/снежку — заморозить (×2 урон и HP, лёд в снеговике суммируется) · ПКМ держать на снег — полить: скользкая зона, на ней падают"],
  ["H", "показать/скрыть подсказки"],
];

const btn = "border-4 border-black px-4 py-3 text-lg font-black uppercase text-black shadow-[4px_4px_0_#000] transition active:translate-x-1 active:translate-y-1 active:shadow-none disabled:opacity-40";

export default function Menu({ onStart, notice }: { onStart: (s: Session) => void; notice: string }) {
  const [screen, setScreen] = useState<"main" | "host" | "join">("main");
  const [water, setWater] = useState(true);
  const [shovel, setShovel] = useState(true);
  const [status, setStatus] = useState("");
  const [err, setErr] = useState("");
  const [url, setUrl] = useState("");
  const peerRef = useRef<Peer | null>(null);
  const retryRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedRef = useRef(false);
  const tokenRef = useRef(0);
  const waterRef = useRef(water);
  waterRef.current = water;
  const shovelRef = useRef(shovel);
  shovelRef.current = shovel;

  const stopRetry = () => {
    if (retryRef.current) clearInterval(retryRef.current);
    retryRef.current = null;
  };

  // уходя из меню без старта игры — закрываем соединение
  useEffect(() => {
    return () => {
      stopRetry();
      if (!startedRef.current) peerRef.current?.close();
    };
  }, []);

  const reset = (e?: string) => {
    tokenRef.current++;
    stopRetry();
    const p = peerRef.current;
    peerRef.current = null;
    if (p) {
      p.onClose = () => {};
      p.close();
    }
    setStatus("");
    setErr(e ?? "");
    setScreen("main");
  };

  const connect = async (role: "host" | "guest"): Promise<Peer | null> => {
    const token = ++tokenRef.current;
    setScreen(role === "host" ? "host" : "join");
    setErr("");
    setUrl(serverUrl());
    setStatus("Подключаюсь к серверу…");
    try {
      const p = await openPeer();
      if (token !== tokenRef.current) {
        p.close();
        return null;
      }
      peerRef.current = p;
      p.onClose = () => {
        if (token === tokenRef.current && !startedRef.current) reset("Связь с сервером потеряна");
      };
      return p;
    } catch (e: unknown) {
      if (token === tokenRef.current) reset(e instanceof Error ? e.message : String(e));
      return null;
    }
  };

  const startHost = async () => {
    const p = await connect("host");
    if (!p) return;
    p.onControl = (m) => {
      if (m.k === "created") setStatus("Комната создана. Ждём второго игрока…");
      else if (m.k === "busy") reset("Комната уже занята другим хостом");
      else if (m.k === "guest") {
        const seed = Math.floor(Math.random() * 1e9);
        const w = waterRef.current;
        const sh = shovelRef.current;
        p.sendR({ t: "hello", seed, water: w, shovel: sh });
        startedRef.current = true;
        onStart({ mode: "host", seed, water: w, shovel: sh, peer: p });
      }
    };
    p.sendR({ k: "create" });
  };

  const joinGame = async () => {
    const p = await connect("guest");
    if (!p) return;
    setStatus("Ищу комнату хоста…");
    p.setHandler((m) => {
      if (m.t === "hello") {
        startedRef.current = true;
        onStart({ mode: "guest", seed: m.seed, water: !!m.water, shovel: m.shovel !== false, peer: p });
      }
    });
    p.onControl = (m) => {
      if (m.k === "joined") {
        stopRetry();
        setStatus("Подключено! Ждём старта от хоста…");
      } else if (m.k === "busy") reset("В комнате уже есть второй игрок");
    };
    // хост ещё не создал комнату — просто пробуем снова, пока не появится
    p.sendR({ k: "join" });
    retryRef.current = setInterval(() => p.sendR({ k: "join" }), 1000);
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-[#050a22] via-[#14214d] to-[#2b3b7a] p-6 text-white">
      <div className="pointer-events-none absolute inset-0 opacity-70 [background-image:radial-gradient(2px_2px_at_20px_30px,#fff,transparent),radial-gradient(2px_2px_at_90px_120px,#fff,transparent),radial-gradient(1px_1px_at_160px_60px,#fff,transparent),radial-gradient(2px_2px_at_220px_180px,#fff,transparent)] [background-size:260px_220px]" />
      {notice && <div className="fixed left-1/2 top-4 z-50 -translate-x-1/2 border-2 border-black bg-[#ffe066] px-4 py-2 font-mono font-bold text-black">{notice}</div>}
      <div className="relative w-full max-w-2xl border-4 border-[#9db2d8] bg-[#0c1433]/90 p-8 font-mono shadow-[8px_8px_0_#000]">
        <h1 className="text-3xl font-black uppercase tracking-wider text-[#dff0ff]">❄ Снежный двор</h1>
        <p className="mt-2 text-sm text-[#9db2d8]">
          «Тренировка с ИИ» работает прямо в браузере. Игра вдвоём по локальной сети требует запущенного WebSocket-сервера (server.js, порт 3001) — оба игрока открывают страницу по IP компьютера с сервером.
        </p>

        {screen === "main" && (
          <>
            <div className="mt-5 space-y-2 border-2 border-[#3b4d85] p-3 text-sm">
              <div className="text-xs font-bold uppercase text-[#8aa0d0]">Настройки хоста</div>
              <label className="flex cursor-pointer items-center gap-3">
                <input type="checkbox" checked={water} onChange={(e) => setWater(e.target.checked)} className="h-5 w-5 accent-[#4dabf7]" />
                <span>
                  💧 Спавн воды <span className="text-[#8aa0d0]">— сверху падает бутылка: лечит, поливает снег (лёд), замораживает шары</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-3">
                <input type="checkbox" checked={shovel} onChange={(e) => setShovel(e.target.checked)} className="h-5 w-5 accent-[#ffd43b]" />
                <span>
                  🪏 Лопата <span className="text-[#8aa0d0]">— одна на двоих лежит в центре: блоки, башни, сильный удар по шарам и блокам</span>
                </span>
              </label>
            </div>

            <button onClick={() => onStart({ mode: "ai", seed: Math.floor(Math.random() * 1e9), water, shovel })} className={`${btn} mt-5 w-full bg-[#37b24d]`}>
              🤖 Тренировка с ИИ
            </button>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <button onClick={startHost} className={`${btn} bg-[#f59f00]`}>
                Создать игру
              </button>
              <button onClick={joinGame} className={`${btn} bg-[#4dabf7]`}>
                Подключиться
              </button>
            </div>
          </>
        )}

        {screen !== "main" && (
          <div className="mt-5 text-sm">
            <h2 className="font-black text-[#ffe066]">{screen === "host" ? "Ты — хост (зелёные)" : "Ты — гость (оранжевые)"}</h2>
            <p className="mt-3 animate-pulse text-[#a5d8ff]">{status}</p>
            <p className="mt-1 text-xs text-[#8aa0d0]">Сервер: {url}</p>
            {screen === "host" && <p className="mt-1 text-xs text-[#8aa0d0]">Второй игрок должен нажать «Подключиться» — игра начнётся сама.</p>}
            <button onClick={() => reset()} className="mt-3 text-xs text-[#8aa0d0] underline">
              ← отмена
            </button>
          </div>
        )}

{err && <p className="mt-4 text-[#ff8787]">{err}</p>}

        {screen === "main" && (
          <div className="mt-6 max-h-56 space-y-1 overflow-y-auto border-t-2 border-[#3b4d85] pt-4 text-xs text-[#8aa0d0]">
            {HELP.map(([k, v]) => (
              <p key={k}>
                <b className="text-[#dff0ff]">{k}</b> — {v}
              </p>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
