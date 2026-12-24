import { randomInt } from "node:crypto";
import type { HttpServer } from "vite";
import { WebSocket, WebSocketServer } from "ws";
import { Sim } from "../src/game/sim";
import type { Input } from "../src/game/types";
import {
  CODE_ALPHABET, CODE_LENGTH, Close, GAME_PATH,
  type ClientMessage, type Options, type ServerMessage,
} from "../src/game/protocol";

const STEP = 1 / 60;
const MAX_ROOMS = 64;
const INPUT_TIMEOUT = 600;

interface Client {
  ws: WebSocket;
  room?: Room;
  ready: boolean;
  lastInput: number;
  lastPong: number;
}

interface Room {
  code: string;
  options: Options;
  players: Client[];
  expires: number;
  sim?: Sim;
  running: boolean;
}

function isInput(i: Input) {
  return i && Number.isFinite(i.yaw) && Math.abs(i.yaw) < 1e6 && Number.isFinite(i.pitch) && Math.abs(i.pitch) <= 1.5
    && [i.mx, i.mz].every(n => Number.isInteger(n) && Math.abs(n) <= 1)
    && [i.sprint, i.jump, i.lmb, i.rmb, i.use].every(b => typeof b === "boolean")
    && [i.jumpC, i.lmbC, i.rmbC, i.kickC, i.useC, i.drinkC].every(n => Number.isSafeInteger(n) && n >= 0);
}

function send(ws: WebSocket, message: ServerMessage) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function tick(room: Room, now: number) {
  const sim = room.sim!;
  room.players.forEach((player, id) => {
    // Если вкладка зависла, отпускаем кнопки, сохраняя прицел и счётчики нажатий.
    if (now - player.lastInput > INPUT_TIMEOUT) {
      const i = sim.inputs[id];
      i.mx = i.mz = 0;
      i.sprint = i.jump = i.lmb = i.rmb = i.use = false;
    }
  });
  sim.step(STEP);
  sim.step(STEP);

  const frame: ServerMessage = { type: "frame", state: sim.s, events: sim.events };
  const packet = JSON.stringify(frame, (_, v) => typeof v === "number" ? Math.round(v * 1000) / 1000 : v);
  sim.events = [];
  for (const { ws } of room.players) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (ws.bufferedAmount > 512 * 1024) ws.close(Close.slow);
    // Изменения снега и льда накопительные. Пропускаем лишь кадры без событий.
    else if (ws.bufferedAmount < 64 * 1024 || frame.events.length) ws.send(packet);
  }
}

export function attachMultiplayer(server: HttpServer) {
  const rooms = new Map<string, Room>();
  const clients = new Set<Client>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });

  server.on("upgrade", (req, socket, head) => {
    if (req.url !== GAME_PATH) return; // Пропускаем соединение HMR в Vite.
    const origin = req.headers.origin;
    if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws));
  });

  function leave(player: Client) {
    clients.delete(player);
    const room = player.room;
    if (!room) return;
    rooms.delete(room.code);
    for (const other of room.players) {
      other.room = undefined;
      if (other !== player) other.ws.close(Close.left);
    }
  }

  function receive(player: Client, m: ClientMessage) {
    const { ws, room } = player;
    if (!room && m?.type === "create" && typeof m.water === "boolean" && typeof m.shovel === "boolean") {
      if (rooms.size >= MAX_ROOMS) return ws.close(Close.busy);
      let code: string;
      do {
        code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
      } while (rooms.has(code));
      player.room = {
        code, options: { water: m.water, shovel: m.shovel }, players: [player],
        expires: performance.now() + 600_000, running: false,
      };
      rooms.set(code, player.room);
      send(ws, { type: "created", code });
      return;
    }

    if (!room && m?.type === "join" && typeof m.code === "string") {
      const match = rooms.get(m.code);
      if (!match || match.players[0].ws.readyState !== WebSocket.OPEN) return ws.close(Close.missing);
      if (match.players.length === 2) return ws.close(Close.full);
      player.room = match;
      match.players.push(player);
      match.expires = performance.now() + 120_000;
      const seed = randomInt(1_000_000_000);
      const sim = new Sim(seed, match.options.water, match.options.shovel);
      match.sim = sim;
      send(match.players[0].ws, { type: "start", seed, id: 0, state: sim.s });
      send(ws, { type: "start", seed, id: 1, state: sim.s });
      return;
    }

    if (room && m?.type === "ping" && Number.isFinite(m.time)) {
      return send(ws, { type: "pong", time: m.time });
    }
    if (!room?.sim) return ws.close(Close.invalid);
    if (m?.type === "ready") {
      player.ready = true;
      room.running = room.players.every(p => p.ready);
      if (room.running) room.expires = Infinity;
    } else if (m?.type === "input" && isInput(m.input)) {
      if (!room.running) return;
      room.sim.inputs[room.players.indexOf(player)] = m.input;
      player.lastInput = performance.now();
    } else {
      ws.close(Close.invalid);
    }
  }

  wss.on("connection", ws => {
    ws.on("error", () => ws.terminate());
    if (clients.size >= MAX_ROOMS * 3) return ws.close(Close.busy);
    const player: Client = { ws, ready: false, lastInput: 0, lastPong: performance.now() };
    clients.add(player);
    const handshake = setTimeout(() => {
      if (!player.room) ws.close(Close.expired);
    }, 10_000);
    ws.on("close", () => {
      clearTimeout(handshake);
      leave(player);
    });
    ws.on("pong", () => { player.lastPong = performance.now(); });
    let count = 0;
    let since = performance.now();
    ws.on("message", (data, binary) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (performance.now() - since >= 1000) {
        count = 0;
        since = performance.now();
      }
      if (binary || ++count > 120) return ws.close(Close.invalid);
      let message: ClientMessage;
      try {
        message = JSON.parse(data.toString());
      } catch {
        return ws.close(Close.invalid);
      }
      receive(player, message);
    });
  });

  const heartbeat = setInterval(() => {
    const now = performance.now();
    for (const { ws, lastPong } of clients) {
      if (now - lastPong > 25_000) ws.terminate();
      else if (ws.readyState === WebSocket.OPEN) ws.ping();
    }
    for (const room of rooms.values()) {
      if (now >= room.expires) room.players.forEach(p => p.ws.close(Close.expired));
    }
  }, 10_000);

  let next = performance.now();
  const clock = setInterval(() => {
    const now = performance.now();
    if (now < next) return;
    next = Math.max(next + 1000 / 30, now);
    for (const room of rooms.values()) {
      if (!room.running) continue;
      try {
        tick(room, now);
      } catch (error) {
        console.error("Simulation failed", error);
        room.running = false;
        room.players.forEach(p => p.ws.close(1011));
      }
    }
  }, 1000 / 60);

  server.once("close", () => {
    clearInterval(clock);
    clearInterval(heartbeat);
    wss.close();
  });
}
