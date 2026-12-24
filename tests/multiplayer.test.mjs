import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import WebSocket from "ws";

let server, origin;

before(async () => {
  server = spawn(process.execPath, ["build/server.js"], {
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [line] = await once(server.stdout, "data", { signal: AbortSignal.timeout(5000) });
  const port = /Listening on port (\d+)/.exec(line)[1];
  origin = `http://127.0.0.1:${port}`;
});

after(() => server?.kill());

async function player(t) {
  const ws = new WebSocket(origin.replace("http:", "ws:") + "/ws", { origin });
  t.after(() => ws.terminate());
  const messages = [];
  ws.on("message", data => messages.push(JSON.parse(data)));
  await once(ws, "open");
  return {
    messages,
    ws,
    closed: once(ws, "close").then(([code]) => code),
    send: message => ws.send(JSON.stringify(message)),
    async wait(type, predicate = () => true) {
      const deadline = Date.now() + 4000;
      do {
        const match = messages.find(m => m.type === type && predicate(m));
        if (match) return match;
        await sleep(10);
      } while (Date.now() < deadline);
      assert.fail(`No matching ${type} in ${messages.length} messages`);
    },
  };
}

async function pair(t, water = false, shovel = true) {
  const [host, guest] = await Promise.all([player(t), player(t)]);
  host.send({ type: "create", water, shovel });
  const { code } = await host.wait("created");
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  guest.send({ type: "join", code });
  const [a, b] = await Promise.all([host.wait("start"), guest.wait("start")]);
  assert.equal(a.id, 0);
  assert.equal(b.id, 1);
  assert.equal(a.seed, b.seed);
  assert.deepEqual(a.state, b.state);
  assert.equal(b.state.water, water);
  assert.equal(b.state.items.length, Number(shovel));
  return { host, guest, code };
}

function controls(overrides) {
  return {
    type: "input",
    input: {
      mx: 0, mz: 0, yaw: Math.PI / 2, pitch: 0,
      sprint: false, jump: false, lmb: false, rmb: false, use: false,
      jumpC: 0, lmbC: 0, rmbC: 0, kickC: 0, useC: 0, drinkC: 0,
      ...overrides,
    },
  };
}

test("production server serves the game and health check", async () => {
  assert.equal(await (await fetch(origin + "/health")).text(), "ok");
  assert.match(await (await fetch(origin)).text(), /<title>Снежный двор/);
  assert.equal((await fetch(origin + "/server/index.ts")).status, 404);
});

test("both clients must be ready and see identical movement, snow and throws", async t => {
  const { host, guest } = await pair(t);
  host.send({ type: "ready" });
  host.send({ type: "ping", time: 123 });
  assert.equal((await host.wait("pong")).time, 123);
  await sleep(100);
  assert.ok(!host.messages.some(m => m.type === "frame"));
  guest.send({ type: "ready" });
  await host.wait("frame");
  guest.send(controls({ mz: 1, pitch: -0.5, rmb: true, rmbC: 1 }));
  host.send(controls({ mz: 1, yaw: -Math.PI / 2 }));
  const moving = await host.wait("frame", ({ state: s }) =>
    s.players[0].x > -13.8 && s.players[1].x < 13.8 && s.balls.length === 1);
  assert.deepEqual(await guest.wait("frame", m => m.state.t === moving.state.t), moving);
  assert.ok(host.messages.some(m => m.events?.some(e => e[0] === "p")));
  guest.send(controls({ rmbC: 1 }));
  await host.wait("frame", m => m.state.players[1].held > 0);
  guest.send(controls({ rmbC: 1, lmbC: 1, lmb: true }));
  await host.wait("frame", m => m.state.players[1].charge > 0);
  guest.send(controls({ rmbC: 1, lmbC: 1 }));
  const thrown = await guest.wait("frame", m => m.state.balls.some(b => b.mode === 2 && b.owner === 1));
  assert.deepEqual(await host.wait("frame", m => m.state.t === thrown.state.t), thrown);
  guest.ws.close();
  assert.equal(await host.closed, 4003);
});

test("rooms are isolated, full rooms reject a third player and closed codes expire", async t => {
  const a = await pair(t);
  const b = await pair(t, true, false);
  assert.notEqual(a.code, b.code);
  const extra = await player(t);
  extra.send({ type: "join", code: a.code });
  assert.equal(await extra.closed, 4002);
  a.host.ws.close();
  assert.equal(await a.guest.closed, 4003);
  const stale = await player(t);
  stale.send({ type: "join", code: a.code });
  assert.equal(await stale.closed, 4001);
  b.host.send({ type: "ready" });
  b.guest.send({ type: "ready" });
  assert.equal((await b.guest.wait("frame")).state.water, true);
});

test("the server releases controls after a stalled client", async t => {
  const { host, guest } = await pair(t);
  host.send({ type: "ready" });
  guest.send({ type: "ready" });
  await guest.wait("frame");
  guest.send(controls({ mz: 1, rmb: true, rmbC: 1 }));
  await host.wait("frame", m => m.state.players[1].rmbDown && m.state.players[1].x < 14);
  await host.wait("frame", m => m.state.t > 0.8 && !m.state.players[1].rmbDown && m.state.players[1].spd < 0.01);
});

test("invalid inputs and forged state cannot change the simulation", async t => {
  for (const bad of [controls({ yaw: null }), controls({ mx: 5 }), { type: "frame", state: {} }]) {
    const { guest, host } = await pair(t);
    guest.send(bad);
    assert.equal(await guest.closed, 4006);
    assert.equal(await host.closed, 4003);
  }
  const invalid = await player(t);
  invalid.ws.send("{");
  assert.equal(await invalid.closed, 4006);
});

test("a host can wait, cancel and invalidate the invitation", async t => {
  const host = await player(t);
  host.send({ type: "create", water: true, shovel: false });
  const { code } = await host.wait("created");
  host.send({ type: "ping", time: 456 });
  assert.equal((await host.wait("pong")).time, 456);
  host.ws.close();
  await host.closed;
  const guest = await player(t);
  guest.send({ type: "join", code });
  assert.equal(await guest.closed, 4001);
});
