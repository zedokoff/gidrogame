import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { GAME_PATH } from "../src/game/protocol";
import { attachMultiplayer } from "./multiplayer";

const page = readFileSync(new URL("../dist/index.html", import.meta.url));
const server = createServer((req, res) => {
  const path = req.url?.split("?")[0];
  if (path === "/health") return res.writeHead(200).end("ok");
  if (path !== "/" && path !== "/index.html") return res.writeHead(404).end();
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-cache",
  });
  res.end(page);
});

server.on("upgrade", (req, socket) => {
  if (req.url !== GAME_PATH) socket.destroy();
});
attachMultiplayer(server);
server.listen(Number(process.env.PORT ?? 3000), "0.0.0.0", () => {
  const address = server.address();
  if (address && typeof address !== "string") console.log(`Listening on port ${address.port}`);
});
