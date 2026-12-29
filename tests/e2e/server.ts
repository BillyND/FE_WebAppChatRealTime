// The built app and the API on one origin, with the same response headers as vercel.json,
// against a throwaway database, a fake Cloudinary and a fake mail server.
import { readFileSync } from "node:fs";
import express from "express";
// @ts-expect-error plain JavaScript helpers
import { startFakeCloudinary } from "../../scripts/fake-cloudinary.mjs";
// @ts-expect-error plain JavaScript helpers
import { startFakeSmtp } from "../../scripts/fake-smtp.mjs";
// @ts-expect-error plain JavaScript helpers
import { startMongo } from "../../scripts/mongo.mjs";

const port = Number(process.env.E2E_PORT) || 3008;
const mongo = await startMongo();
const cloud = await startFakeCloudinary();
const smtp = await startFakeSmtp();
Object.assign(process.env, cloud.env, smtp.env, {
  MONGODB_URI: mongo.uri,
  MONGODB_DB: "e2e",
  APP_URL: `http://localhost:${port}`,
  RATE_LIMIT_FACTOR: "100",
  PRESENCE_MS: "2000",
});
const { default: api } = await import("../../server/app.js");
const { subscriberCount } = await import("../../server/realtime/hub.js");

const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
const pageHeaders: { key: string; value: string }[] = vercel.headers[0].headers;

const app = express();
// Test hooks exist only in this file, never in the deployed function.
app.get("/__test/stats", (_req, res) => void res.json({ streams: subscriberCount(), uploads: cloud.log }));
app.get("/__test/mail", (_req, res) => void res.json(smtp.messages));
app.use((req, res, next) => (req.url.startsWith("/api") ? api(req, res, next) : next()));
app.use((_req, res, next) => {
  for (const { key, value } of pageHeaders) {
    // The fake Cloudinary is the only extra origin.
    res.setHeader(key, key === "Content-Security-Policy" ? value.replaceAll(" https:;", ` https: ${cloud.base};`).replace("https://api.cloudinary.com", `https://api.cloudinary.com ${cloud.base}`) : value);
  }
  next();
});
app.use(express.static("dist", { index: false }));
app.use((_req, res) => void res.sendFile("index.html", { root: "dist" }));

const server = app.listen(port, () => console.log(`e2e server on http://localhost:${port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    server.close();
    server.closeAllConnections();
    // Ctrl-C style signals also reach mongod, so stopping it again may fail.
    await Promise.all([cloud.stop(), smtp.stop(), mongo.stop()]).catch(() => {});
    process.exit(0);
  });
}
