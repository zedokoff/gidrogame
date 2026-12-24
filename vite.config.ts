import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { attachMultiplayer } from "./server/multiplayer";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [
    react(), tailwindcss(), viteSingleFile(),
    {
      name: "multiplayer",
      configureServer({ httpServer }) {
        if (httpServer) attachMultiplayer(httpServer);
      },
      configurePreviewServer({ httpServer }) {
        attachMultiplayer(httpServer);
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
