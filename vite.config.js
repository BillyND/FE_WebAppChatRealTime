import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The dot before the hash (not Vite's dash) gives every file a name no browser has cached yet: an
// earlier deployment could answer a missing file with the page and have it kept for a year.
const names = "assets/[name].[hash]";

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: { output: { entryFileNames: `${names}.js`, chunkFileNames: `${names}.js`, assetFileNames: `${names}[extname]` } },
  },
  server: {
    port: Number(process.env.WEB_PORT) || 3006,
    strictPort: true,
    // Same origin in development too: the browser only ever talks to this server.
    proxy: { "/api": `http://127.0.0.1:${process.env.API_PORT || 3007}` },
  },
});
