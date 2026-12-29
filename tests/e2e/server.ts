// The built app and the API on one origin, with the same response headers as vercel.json,
// against a throwaway database, a fake Cloudinary and, in Clerk mode, a fake Clerk.
import { readFileSync } from "node:fs";
import express from "express";
import { ObjectId } from "mongodb";
// @ts-expect-error plain JavaScript helpers
import { startFakeCloudinary } from "../../scripts/fake-cloudinary.mjs";
// @ts-expect-error plain JavaScript helpers
import { startFakeClerk } from "../../scripts/fake-clerk.mjs";
// @ts-expect-error plain JavaScript helpers
import { startMongo } from "../../scripts/mongo.mjs";

const port = Number(process.env.E2E_PORT) || 3008;
const usesClerk = process.env.VITE_AUTH_PROVIDER !== "password";
const dist = process.env.E2E_DIST || "dist";
const mongo = await startMongo();
const cloud = await startFakeCloudinary();
const clerk = usesClerk ? await startFakeClerk() : null;
Object.assign(process.env, cloud.env, clerk?.env, {
  MONGODB_URI: mongo.uri,
  MONGODB_DB: "e2e",
  RATE_LIMIT_FACTOR: "100",
  PRESENCE_MS: "2000",
});
const { default: api } = await import("../../server/app.js");
const { subscriberCount } = await import("../../server/realtime/hub.js");
const { database } = await import("../../server/db.js");

const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
const pageHeaders: { key: string; value: string }[] = vercel.headers[0].headers;
const csp = (value: string) =>
  value
    // The fake services stand where the real ones are allowed.
    .replace(/[a-z0-9-]+\.clerk\.accounts\.dev/g, "fake.clerk.accounts.dev")
    .replaceAll(" https:;", ` https: ${cloud.base};`)
    .replace("https://api.cloudinary.com", `https://api.cloudinary.com ${cloud.base}`);

const app = express();
// Test hooks exist only in this file, never in the deployed function.
// An account as the old app left it: found again by its e-mail.
app.post("/__test/legacy", express.json(), async (req, res) => {
  const { c } = await database();
  const _id = new ObjectId();
  const { email, username, post } = req.body;
  await c.users.insertOne({ _id, email, username, usernameLower: username, passwordHash: "$2a$06$legacy", about: "", avatar: null, followerCount: 0, followingCount: 0, createdAt: new Date(2024, 0, 1) });
  await c.posts.insertOne({ _id: new ObjectId(), authorId: _id, description: post, image: null, likeCount: 0, commentCount: 0, createdAt: new Date(2024, 0, 2), updatedAt: new Date(2024, 0, 2) });
  res.json({ id: String(_id) });
});
app.get("/__test/stats", (_req, res) => void res.json({ streams: subscriberCount(), uploads: cloud.log }));

if (clerk) {
  app.use("/__test/clerk", express.json());
  // Clerk itself: anyone typing an address gets that person, verified unless the address says otherwise.
  app.post("/__test/clerk/sign-in", (req, res) => {
    const email = String(req.body.email).toLowerCase();
    const person =
      [...clerk.users.values()].find((user: any) => user.emails[0].email === email) ??
      clerk.addUser({ email, verified: !email.startsWith("unverified"), username: email.split("@")[0] });
    res.json({ userId: person.id, sessionId: clerk.createSession(person.id) });
  });
  app.post("/__test/clerk/token", (req, res) => {
    const token = clerk.token(req.body.sessionId, { origin: `http://localhost:${port}` });
    if (token) res.json({ token });
    else res.status(401).json({});
  });
  app.post("/__test/clerk/revoke", (req, res) => {
    clerk.revoke(req.body.sessionId);
    res.json({});
  });
  // The Clerk session is ended elsewhere and our short cookie has run out.
  app.post("/__test/clerk/end-all", async (req, res) => {
    const { c } = await database();
    const user = await c.users.findOne({ email: req.body.email });
    for (const [id, session] of clerk.sessions) if (session.userId === user?.clerkId) clerk.revoke(id);
    await c.sessions.updateMany({ userId: user!._id }, { $set: { expiresAt: new Date(0) } });
    res.json({});
  });
}
app.use((req, res, next) => (req.url.startsWith("/api") ? api(req, res, next) : next()));
app.use((_req, res, next) => {
  for (const { key, value } of pageHeaders) res.setHeader(key, key === "Content-Security-Policy" ? csp(value) : value);
  next();
});
app.use(express.static(dist, { index: false }));
app.use((_req, res) => void res.sendFile("index.html", { root: dist }));

const server = app.listen(port, () => console.log(`e2e server on http://localhost:${port}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    server.close();
    server.closeAllConnections();
    // Ctrl-C style signals also reach mongod, so stopping it again may fail.
    await Promise.all([cloud.stop(), clerk?.stop(), mongo.stop()]).catch(() => {});
    process.exit(0);
  });
}
