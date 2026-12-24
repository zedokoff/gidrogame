import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));

function fingerprint(files) {
  const hash = createHash("sha256");
  hash.update([process.platform, process.arch, process.versions.node].join("/"));
  for (const file of files) hash.update(file).update(readFileSync(file));
  return hash.digest("hex");
}

function matches(path, key) {
  return existsSync(path) && readFileSync(path, "utf8") === key;
}

function listenHost() {
  if (process.argv.includes("--lan")) {
    try {
      // Для вывода сетевых адресов Vite запрашивает список интерфейсов ОС.
      const addresses = Object.values(networkInterfaces()).flat();
      if (addresses.some(ip => ip?.family === "IPv4" && !ip.internal)) return "0.0.0.0";
    } catch {
      // В некоторых средах доступ к сетевым интерфейсам ограничен.
    }
    console.warn("Адрес локальной сети недоступен. Игра откроется только на этом компьютере.");
  }
  return "127.0.0.1";
}

async function play() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 12)) {
    throw new Error("Установи Node.js 24 с https://nodejs.org/ и повтори запуск.");
  }

  const packages = ["package.json", "package-lock.json"];
  const deps = fingerprint(packages);
  const marker = "node_modules/.gidrogame-deps";
  if (!matches(marker, deps) || !existsSync("node_modules/vite") || !existsSync("node_modules/ws")) {
    console.log("Подготавливаю игру. Для установки зависимостей нужен интернет…");
    execSync("npm ci --include=dev --no-audit --no-fund", { stdio: "inherit" });
    writeFileSync(marker, deps);
  }

  // Vite подключает тот же игровой сервер через configurePreviewServer.
  const { build, preview } = await import("vite");
  const source = readdirSync("src", { recursive: true })
    .map(name => "src/" + name)
    .filter(path => statSync(path).isFile())
    .sort();
  const version = fingerprint([...packages, "index.html", "vite.config.ts", "tsconfig.json", ...source]);
  if (!matches("node_modules/.gidrogame-build", version) || !existsSync("dist/index.html")) {
    console.log("Собираю «Снежный двор»…");
    await build({ logLevel: "warn" });
    writeFileSync("node_modules/.gidrogame-build", version);
  }

  const game = await preview({
    preview: { host: listenHost(), port: 3000, open: true },
  });
  console.log("Игра запущена. Оставь это окно открытым. Для остановки нажми Ctrl+C.");
  game.printUrls();
}

play().catch(error => {
  console.error("Не удалось запустить игру.", error.message);
  process.exit(1);
});
