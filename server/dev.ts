// Local API server. On Vercel the app is served by api/index.ts instead.
import app from "./app.js";
import { closeDatabase } from "./db.js";
import { shutdownHub } from "./realtime/hub.js";

const port = Number(process.env.API_PORT) || 3007;
const server = app.listen(port, "127.0.0.1", () => console.log(`API on http://127.0.0.1:${port}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    server.close();
    await shutdownHub();
    await closeDatabase();
    process.exit(0);
  });
}
