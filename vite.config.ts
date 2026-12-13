import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// El frontend corre en :5173 y le pasa /api al servidor local en :8787.
// El servidor guarda las claves (LLM, ElevenLabs, TypeSafe) y abre aplicaciones.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:8787", changeOrigin: true },
    },
  },
});
