import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.WEB_PORT) || 3006,
    strictPort: true,
    // Same origin in development too: the browser only ever talks to this server.
    proxy: { "/api": `http://127.0.0.1:${process.env.API_PORT || 3007}` },
  },
});
