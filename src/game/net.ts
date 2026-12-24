import { Close, GAME_PATH, type ClientMessage, type JoinRequest, type ServerMessage } from "./protocol";

const errors: Record<number, string> = {
  [Close.missing]: "Комната не найдена. Проверь код или попроси новую ссылку.",
  [Close.full]: "В этой комнате уже играют двое.",
  [Close.left]: "Соперник отключился. Матч завершён.",
  [Close.expired]: "Время ожидания истекло. Создай новую комнату.",
  [Close.busy]: "Все комнаты заняты. Попробуй позже.",
  [Close.invalid]: "Сервер отклонил запрос. Обнови страницу.",
  [Close.slow]: "Соединение слишком медленное. Матч завершён.",
};

export class Peer {
  private ws: WebSocket;
  private timer: number;
  private lastInput = "";
  private sentAt = 0;
  onMessage: (msg: ServerMessage) => void = () => {};
  onClose: (reason: string) => void = () => {};

  constructor(request: JoinRequest) {
    if (!/^https?:$/.test(location.protocol)) {
      throw new Error("Для игры вдвоём открой страницу на сервере игры.");
    }
    const url = new URL(GAME_PATH, location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = this.ws = new WebSocket(url);
    let lastReceived = performance.now();
    let joined = false;
    this.timer = window.setInterval(() => {
      const now = performance.now();
      if (now - lastReceived > 15_000) {
        this.close();
        this.onClose("Сервер игры не отвечает. Попробуй позже.");
      } else if (joined) {
        this.send({ type: "ping", time: now });
      }
    }, 2000);
    ws.onopen = () => this.send(request);
    ws.onmessage = ({ data }) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(data);
      } catch {
        this.close();
        this.onClose("Неверный ответ сервера игры.");
        return;
      }
      joined = true;
      lastReceived = performance.now();
      this.onMessage(message);
    };
    ws.onclose = ({ code }) => {
      clearInterval(this.timer);
      this.onClose(errors[code] ?? (joined ? "Связь с сервером потеряна." : "Не удалось подключиться к серверу игры."));
    };
  }

  send(message: ClientMessage) {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    if (message.type === "input" && this.ws.bufferedAmount > 8192) return;
    const packet = JSON.stringify(message);
    if (message.type === "input") {
      const now = performance.now();
      if (packet === this.lastInput && now - this.sentAt < 150) return;
      this.lastInput = packet;
      this.sentAt = now;
    }
    this.ws.send(packet);
  }

  close() {
    clearInterval(this.timer);
    this.ws.onclose = this.ws.onmessage = this.ws.onopen = null;
    this.ws.close();
  }
}
