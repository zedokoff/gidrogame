import { useEffect, useRef, useState } from "react";
import { Peer } from "../game/net";
import { CODE_ALPHABET, CODE_LENGTH, type JoinRequest, type Options } from "../game/protocol";
import type { GameState } from "../game/types";

export type Session =
  | ({ mode: "ai"; seed: number } & Options)
  | { mode: "online"; id: 0 | 1; seed: number; state: GameState; peer: Peer };

function normalizeCode(raw: string) {
  return raw.toUpperCase().replace(/[-\s]/g, "").slice(0, CODE_LENGTH);
}

function inviteCode() {
  return normalizeCode(new URLSearchParams(location.hash.slice(1)).get("room") ?? "");
}

function clearInvite() {
  if (location.hash.startsWith("#room=")) history.replaceState(null, "", location.pathname + location.search);
}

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
  const [code, setCode] = useState(inviteCode);
  const [screen, setScreen] = useState<"main" | "host" | "join">(code ? "join" : "main");
  const [water, setWater] = useState(true);
  const [shovel, setShovel] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [err, setErr] = useState(notice);
  const [room, setRoom] = useState("");
  const [copied, setCopied] = useState(false);
  const pending = useRef<Peer | null>(null);
  const invite = location.href.split("#")[0] + "#room=" + room;
  const validCode = code.length === CODE_LENGTH && [...code].every(c => CODE_ALPHABET.includes(c));

  useEffect(() => {
    // При вставке ссылки в уже открытую вкладку меняется только часть URL после #.
    function onInvite() {
      if (pending.current) return;
      const next = inviteCode();
      setCode(next);
      setErr("");
      setScreen(next ? "join" : "main");
    }
    window.addEventListener("hashchange", onInvite);
    return () => {
      window.removeEventListener("hashchange", onInvite);
      pending.current?.close();
    };
  }, []);

  function back() {
    pending.current?.close();
    pending.current = null;
    clearInvite();
    setConnecting(false);
    setRoom("");
    setCode("");
    setCopied(false);
    setErr("");
    setScreen("main");
  }

  function connect(request: JoinRequest) {
    if (pending.current) return;
    setConnecting(true);
    setErr("");
    if (request.type === "create") setScreen("host");

    function fail(reason: string) {
      pending.current = null;
      setConnecting(false);
      if (request.type === "create") back();
      setErr(reason);
    }

    try {
      const peer = new Peer(request);
      pending.current = peer;
      peer.onClose = fail;
      peer.onMessage = m => {
        if (m.type === "created") {
          setConnecting(false);
          setRoom(m.code);
        } else if (m.type === "start") {
          pending.current = null;
          clearInvite();
          onStart({ mode: "online", id: m.id, seed: m.seed, state: m.state, peer });
        }
      };
    } catch (e) {
      fail(e instanceof Error ? e.message : "Ошибка подключения");
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
    } catch {
      const field = document.querySelector<HTMLInputElement>("#invite");
      field?.focus();
      field?.select();
      setErr("Скопируй выделенную ссылку вручную или отправь код комнаты.");
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-[#050a22] via-[#14214d] to-[#2b3b7a] p-6 text-white">
      <div className="pointer-events-none absolute inset-0 opacity-70 [background-image:radial-gradient(2px_2px_at_20px_30px,#fff,transparent),radial-gradient(2px_2px_at_90px_120px,#fff,transparent),radial-gradient(1px_1px_at_160px_60px,#fff,transparent),radial-gradient(2px_2px_at_220px_180px,#fff,transparent)] [background-size:260px_220px]" />
      <div className="relative w-full max-w-2xl border-4 border-[#9db2d8] bg-[#0c1433]/90 p-5 sm:p-8 font-mono shadow-[8px_8px_0_#000]">
        <h1 className="text-3xl font-black uppercase tracking-wider text-[#dff0ff]">❄ Снежный двор</h1>
        <p className="mt-2 text-sm text-[#9db2d8]">
          Тренируйся с ИИ или сыграй онлайн один на один. Пригласи друга по ссылке или коду комнаты.
        </p>

        {screen === "main" && (
          <>
            <div className="mt-5 space-y-2 border-2 border-[#3b4d85] p-3 text-sm">
              <div className="text-xs font-bold uppercase text-[#8aa0d0]">Настройки тренировки и новой комнаты</div>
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
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <button onClick={() => connect({ type: "create", water, shovel })} className={`${btn} bg-[#f59f00]`}>
                Создать игру
              </button>
              <button onClick={() => { setErr(""); setScreen("join"); }} className={`${btn} bg-[#4dabf7]`}>
                Подключиться
              </button>
            </div>
          </>
        )}

        {screen === "host" && room && (
          <section className="mt-6 text-center">
            <h2 className="text-sm font-bold uppercase text-[#9db2d8]">Код комнаты</h2>
            <p className="my-3 select-all text-4xl font-black tracking-[0.18em] text-[#ffe066] sm:text-5xl">{room}</p>
            <p role="status" className="mb-5 text-sm text-[#a5d8ff]">Ждём второго игрока · комната открыта 10 минут</p>
            <input id="invite" aria-label="Ссылка на игру" className="w-full border-2 border-[#3b4d85] bg-[#050a22] p-3 text-sm text-[#dff0ff]" readOnly value={invite} onClick={e => e.currentTarget.select()} />
            <button type="button" className={`${btn} mt-3 w-full bg-[#4dabf7]`} onClick={copyInvite}>
              {copied ? "Ссылка скопирована ✓" : "Скопировать ссылку"}
            </button>
            {["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) && (
              <p className="mt-4 text-xs text-[#ffe066]">Эта ссылка работает только на этом компьютере. Для игры с другом открой сайт по общему адресу сервера.</p>
            )}
          </section>
        )}

        {screen === "join" && (
          <form className="mt-6 text-center" onSubmit={e => {
            e.preventDefault();
            if (validCode) connect({ type: "join", code });
          }}>
            <label htmlFor="code" className="text-sm font-bold uppercase text-[#9db2d8]">Код комнаты</label>
            <input id="code" className="mt-3 w-full border-2 border-[#3b4d85] bg-[#050a22] p-3 text-center text-3xl font-black tracking-[0.18em] text-[#ffe066] focus:border-[#4dabf7] focus:outline-none"
              autoFocus autoComplete="off" spellCheck={false} placeholder="ABC234" value={code}
              disabled={connecting} onChange={e => { setCode(normalizeCode(e.target.value)); setErr(""); }} />
            {code && !validCode && <p className="mt-2 text-xs text-[#a5d8ff]">Нужно 6 символов. Подойдут латинские буквы кроме I и O и цифры от 2 до 9.</p>}
            <button type="submit" className={`${btn} mt-4 w-full bg-[#4dabf7]`} disabled={connecting || !validCode}>Войти в игру</button>
          </form>
        )}

        {connecting && <p role="status" className="mt-4 text-sm text-[#a5d8ff]">Подключаюсь к серверу…</p>}
        {err && <p role="alert" className="mt-4 text-sm text-[#ff8787]">{err}</p>}
        {screen !== "main" && (
          <button onClick={back} className="mt-5 text-sm text-[#a5d8ff] underline">← Вернуться в меню</button>
        )}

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
