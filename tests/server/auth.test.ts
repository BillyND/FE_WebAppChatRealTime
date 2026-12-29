import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, newDbName, signUp, sleep, startServer, withDb, type Server } from "./helpers.js";
// @ts-expect-error plain JavaScript helper shared with the e2e tests
import { startFakeSmtp } from "../../scripts/fake-smtp.mjs";

const db = newDbName();
let server: Server;
let smtp: Awaited<ReturnType<typeof startFakeSmtp>>;

beforeAll(async () => {
  smtp = await startFakeSmtp();
  server = await startServer(db, { ...smtp.env, APP_URL: "https://app.example.test" });
});
afterAll(async () => {
  await server.stop();
  await smtp.stop();
});

describe("register and login", () => {
  it("stores a salted scrypt hash and never returns it", async () => {
    const user = await signUp(server.url, "hash");
    const me = await user.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(JSON.stringify(me.body)).not.toMatch(/password|scrypt/i);
    const stored = await withDb(db, (d) => d.collection("users").findOne({ email: user.email }));
    expect(stored!.passwordHash).toMatch(/^scrypt\$32768\$8\$3\$/);
  });

  it("sets an HttpOnly SameSite cookie and stores only a hash of the token", async () => {
    const user = await signUp(server.url, "cookie");
    const login = await new Client(server.url).post("/api/auth/login", { email: user.email, password: "correct horse battery" });
    const cookie = login.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    const token = cookie.split(";")[0]!.split("=")[1]!;
    expect(await withDb(db, (d) => d.collection("sessions").countDocuments({ _id: token as any }))).toBe(0);
  });

  it("answers the same way for a wrong password and an unknown e-mail", async () => {
    const user = await signUp(server.url, "same");
    const guest = new Client(server.url);
    const wrong = await guest.post("/api/auth/login", { email: user.email, password: "nope nope nope" });
    const unknown = await guest.post("/api/auth/login", { email: "nobody@example.com", password: "nope nope nope" });
    expect([wrong.status, wrong.body]).toEqual([unknown.status, unknown.body]);
    expect(wrong.status).toBe(401);
    expect(JSON.stringify(wrong.body)).not.toContain("scrypt");
  });

  it("rejects duplicates and invalid input, including Mongo operators", async () => {
    const user = await signUp(server.url, "dup");
    const guest = new Client(server.url);
    expect((await guest.post("/api/auth/register", { email: user.email.toUpperCase(), username: "other", password: "long enough pw" })).status).toBe(409);
    for (const body of [
      { email: { $ne: null }, password: { $ne: null } },
      { email: "a@b.co", password: ["x"] },
    ]) {
      expect((await guest.post("/api/auth/login", body)).status).toBe(400);
    }
    expect((await guest.post("/api/auth/register", { email: "bad", username: "ok", password: "long enough pw" })).status).toBe(400);
    expect((await guest.post("/api/auth/register", { email: "s@example.com", username: "ok", password: "short" })).status).toBe(400);
    expect((await guest.post("/api/auth/register", { email: "s@example.com", username: "<script>", password: "long enough pw" })).status).toBe(400);
  });

  it("cannot grant itself fields it does not own", async () => {
    const guest = new Client(server.url);
    await guest.post("/api/auth/register", { email: "admin-wannabe@example.com", username: "wannabe", password: "long enough pw", isAdmin: true, followerCount: 999 });
    const stored = await withDb(db, (d) => d.collection("users").findOne({ email: "admin-wannabe@example.com" }));
    expect(stored!.isAdmin).toBeUndefined();
    expect(stored!.followerCount).toBe(0);
  });

  it("ends the session on logout", async () => {
    const user = await signUp(server.url, "out");
    const cookie = user.cookie;
    expect((await user.post("/api/auth/logout")).status).toBe(200);
    user.cookie = cookie;
    expect((await user.get("/api/auth/me")).body).toEqual({ user: null });
    expect((await user.get("/api/users")).status).toBe(401);
  });
});

describe("request protection", () => {
  it("refuses state changes without the custom header or from another origin", async () => {
    const user = await signUp(server.url, "csrf");
    const noHeader = await fetch(`${server.url}/api/posts`, { method: "POST", headers: { cookie: user.cookie, "content-type": "application/json" }, body: '{"description":"x"}' });
    expect(noHeader.status).toBe(403);
    const foreign = await user.request("POST", "/api/posts", { description: "x" }, { origin: "https://evil.example" });
    expect(foreign.status).toBe(403);
    expect((await user.request("POST", "/api/posts", { description: "x" }, { origin: server.url })).status).toBe(201);
  });

  it("sends security headers and hides internals", async () => {
    const guest = new Client(server.url);
    // The old API let this query parameter skip the sign-in check.
    const res = await guest.get("/api/users?emailAuthor=1");
    expect(res.status).toBe(401);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-powered-by")).toBeNull();
    expect((await guest.get("/api/nope")).status).toBe(404);
    const broken = await guest.request("POST", "/api/auth/login", "{not json");
    expect(broken.status).toBe(400);
    expect(JSON.stringify(broken.body)).not.toMatch(/SyntaxError|at /);
  });

  it("requires a session on every data route", async () => {
    const guest = new Client(server.url);
    const id = "0".repeat(24);
    for (const [method, path] of [
      ["GET", "/api/users"],
      ["GET", `/api/users/${id}`],
      ["PUT", `/api/users/${id}/follow`],
      ["PATCH", "/api/me"],
      ["GET", "/api/posts"],
      ["POST", "/api/posts"],
      ["DELETE", `/api/posts/${id}`],
      ["PATCH", `/api/comments/${id}`],
      ["GET", "/api/conversations"],
      ["GET", `/api/conversations/with/${id}/messages`],
      ["PUT", `/api/conversations/${id}/read`],
      ["POST", "/api/uploads/sign"],
      ["POST", "/api/reports"],
      ["GET", "/api/events"],
      ["GET", "/api/events/poll"],
    ] as const) {
      const res = await guest.request(method, path, method === "GET" ? undefined : {});
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });
});

describe("password reset", () => {
  const linkFrom = (raw: string) => /reset-password#token=([A-Za-z0-9_-]+)/.exec(raw)![1]!;

  it("mails a single-use link that signs every device out", async () => {
    const user = await signUp(server.url, "reset");
    const guest = new Client(server.url);
    const asked = await guest.post("/api/auth/forgot-password", { email: user.email });
    const unknown = await guest.post("/api/auth/forgot-password", { email: "ghost@example.com" });
    expect(unknown.body).toEqual(asked.body);
    for (let i = 0; i < 100 && !smtp.messages.length; i++) await sleep(50);
    await sleep(200);
    expect(smtp.messages).toHaveLength(1);
    expect(smtp.messages[0]!.to).toEqual([user.email]);
    expect(smtp.messages[0]!.raw).toContain("https://app.example.test/reset-password#token=");

    const token = linkFrom(smtp.messages[0]!.raw);
    expect((await guest.post("/api/auth/reset-password", { token, password: "a brand new password" })).status).toBe(200);
    expect((await user.get("/api/auth/me")).body.user).toBeNull();
    expect((await guest.post("/api/auth/reset-password", { token, password: "another password 1" })).status).toBe(400);
    expect((await guest.post("/api/auth/login", { email: user.email, password: "a brand new password" })).status).toBe(200);
  });

  it("says so when no mail server is configured", async () => {
    const plain = await startServer(db);
    try {
      const res = await new Client(plain.url).post("/api/auth/forgot-password", { email: "a@example.com" });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("MAIL_DISABLED");
    } finally {
      await plain.stop();
    }
  });
});

describe("rate limits", () => {
  it("slows down password guessing", async () => {
    const strict = await startServer(newDbName(), { RATE_LIMIT_FACTOR: "1" });
    try {
      const guest = new Client(strict.url);
      const statuses: number[] = [];
      for (let i = 0; i < 12; i++) statuses.push((await guest.post("/api/auth/login", { email: "victim@example.com", password: "guess" + i })).status);
      expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
      expect(statuses.slice(10)).toEqual([429, 429]);
      // Forged forwarding headers must not reset the counter.
      const spoofed = await guest.request("POST", "/api/auth/login", { email: "victim@example.com", password: "x" }, { "x-forwarded-for": "9.9.9.9", "x-real-ip": "8.8.8.8" });
      expect(spoofed.status).toBe(429);
      expect(spoofed.headers.get("retry-after")).toBeTruthy();
    } finally {
      await strict.stop();
    }
  });
});

describe("health", () => {
  it("needs no token, reports the database and writes at most every 30 seconds", async () => {
    const first = await fetch(`${server.url}/api/health`);
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toContain("application/health+json");
    const body = (await first.json()) as any;
    expect(body.status).toBe("pass");
    expect(body.checks["database:lastWrite"][0].status).toBe("pass");
    await sleep(5_200);
    const again = (await (await fetch(`${server.url}/api/health`)).json()) as any;
    expect(again.checks["database:lastWrite"][0].observedValue).toBe(body.checks["database:lastWrite"][0].observedValue);
    expect((await fetch(`${server.url}/api/health`, { method: "POST" })).status).toBe(405);
    expect((await fetch(`${server.url}/api/health`, { method: "HEAD" })).status).toBe(200);
  });
});
