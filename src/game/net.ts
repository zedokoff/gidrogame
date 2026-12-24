/* eslint-disable @typescript-eslint/no-explicit-any */
// Сетевой слой на обычном WebSocket (сервер: server.js, порт 3001).
// Адрес сервера берётся из текущего хоста страницы: ws://<hostname>:3001 — никаких кодов и настроек.
// Игровые сообщения: {t: ...}; служебные сообщения комнаты: {k: ...}.

export const WS_PORT = 3001;

const rep = (_k: string, v: unknown) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v);

export class Peer {
  private handler: ((m: any) => void) | null = null;
  private queue: any[] = [];
  closed = false;
  onClose: () => void = () => {};
  onControl: (m: any) => void = () => {};

  constructor(public ws: WebSocket) {
    ws.onmessage = (e) => {
      if (typeof e.data !== "string") return;
      try {
        const m = JSON.parse(e.data);
        if (m && m.k) this.onControl(m);
        else if (this.handler) this.handler(m);
        else this.queue.push(m);
      } catch {}
    };
    ws.onclose = () => this.fire();
    ws.onerror = () => {};
  }

  setHandler(h: (m: any) => void) {
    this.handler = h;
    const q = this.queue;
    this.queue = [];
    q.forEach(h);
  }

  // быстрые сообщения (состояние / ввод): если очередь копится — кадр пропускаем, чтобы не росла задержка
  sendU(m: unknown) {
    const ws = this.ws;
    if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 48000) return;
    try {
      ws.send(JSON.stringify(m, rep));
    } catch {}
  }

  // важные сообщения (события, служебное)
  sendR(m: unknown) {
    const ws = this.ws;
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(m, rep));
    } catch {}
  }

  private fire() {
    if (this.closed) return;
    this.closed = true;
    this.onClose();
  }

  close() {
    this.closed = true;
    try {
      this.ws.close();
    } catch {}
  }
}

export function serverUrl() {
  return `ws://${window.location.hostname}:${WS_PORT}`;
}

/** Открывает соединение с сервером игры. */
export function openPeer(timeoutMs = 5000): Promise<Peer> {
  return new Promise((resolve, reject) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(serverUrl());
    } catch (e) {
      reject(e);
      return;
    }
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {}
      reject(new Error(`сервер ${serverUrl()} не отвечает`));
    }, timeoutMs);
    ws.onopen = () => {
      clearTimeout(timer);
      resolve(new Peer(ws));
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error(`не удаётся подключиться к ${serverUrl()} — запущен ли server.js?`));
    };
  });
}
