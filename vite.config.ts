import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// El frontend corre en :5173 y le pasa /api al servidor local en :8787.
// El servidor guarda las claves (LLM, ElevenLabs, TypeSafe) y abre aplicaciones.
export default defineConfig({
  plugins: [react()],
  // Sin esto Vite también escanea docs/*.html y falla la preparación de dependencias.
  optimizeDeps: { entries: ["index.html"] },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", changeOrigin: true },
    },
  },
});
