// Sign-in through Clerk, against a fake Clerk that signs real tokens.
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, newDbName, openStream, startServer, uid, withDb, type Server } from "./helpers.js";
// @ts-expect-error plain JavaScript helper shared with the e2e tests
import { startFakeClerk } from "../../scripts/fake-clerk.mjs";

const db = newDbName();
let server: Server;
let clerk: Awaited<ReturnType<typeof startFakeClerk>>;

beforeAll(async () => {
  clerk = await startFakeClerk();
  server = await startServer(db, { ...clerk.env, VITE_AUTH_PROVIDER: "clerk" });
});
afterAll(async () => {
  await server.stop();
  await clerk.stop();
});

/** An account left over from the old app. */
async function oldAccount(email: string, username: string) {
  const _id = new ObjectId();
  const passwordHash = await bcrypt.hash("old password", 6);
  await withDb(db, (d) =>
    d.collection("users").insertOne({ _id, email, username, usernameLower: username.toLowerCase(), passwordHash, about: "from before", avatar: null, followerCount: 3, followingCount: 1, createdAt: new Date(2024, 0, 1) }),
  );
  return { id: String(_id), passwordHash };
}

const stored = (userId: string) => withDb(db, (d) => d.collection("users").findOne({ _id: new ObjectId(userId) }));

/** A browser signed in at Clerk: exchanges its token for our cookie. */
async function signIn(details: Record<string, unknown>, client = new Client(server.url)) {
  const person = clerk.addUser(details);
  const session = clerk.createSession(person.id);
  const exchange = (options = {}) => client.post("/api/auth/clerk", { token: clerk.token(session, { origin: server.url, ...options }) });
  const result = await exchange();
  return { client, person, session, exchange, result, id: result.body.user?.id as string };
}

describe("linking old accounts", () => {
  it("opens the old account for a verified e-mail, keeping its data and password hash", async () => {
    const old = await oldAccount("Mai@Example.com", "mai");
    const { result, client, id } = await signIn({ email: "mai@example.com", firstName: "Somebody Else" });
    expect(result.status).toBe(200);
    expect(id).toBe(old.id);
    expect(result.body.user).toMatchObject({ username: "mai", about: "from before", followerCount: 3 });
    expect((await client.get("/api/auth/me")).body.user.id).toBe(old.id);
    expect((await stored(old.id))!.passwordHash).toBe(old.passwordHash);
  });

  it("does not link, or create anything, when the e-mail is not verified", async () => {
    const old = await oldAccount("victim@example.com", "victim");
    const before = await withDb(db, (d) => d.collection("users").countDocuments());
    const { result, client } = await signIn({ email: "victim@example.com", verified: false });
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe("EMAIL_NOT_VERIFIED");
    expect(client.cookie).toBe("");
    expect((await stored(old.id))!.clerkId).toBeUndefined();
    expect(await withDb(db, (d) => d.collection("users").countDocuments())).toBe(before);
  });

  it("uses a verified secondary address, never an unverified primary one", async () => {
    const target = await oldAccount("not-mine@example.com", "notmine");
    const mine = await oldAccount("mine@example.com", "mine");
    const { id } = await signIn({ emails: [{ email: "not-mine@example.com", verified: false }, { email: "mine@example.com", verified: true }] });
    expect(id).toBe(mine.id);
    expect((await stored(target.id))!.clerkId).toBeUndefined();
  });

  it("refuses a second sign-in with the same e-mail until the first one is gone", async () => {
    const old = await oldAccount("shared@example.com", "shared");
    const first = await signIn({ email: "shared@example.com" });
    const second = await signIn({ email: "shared@example.com" });
    expect(second.result.status).toBe(409);
    expect(second.result.body.error.code).toBe("EMAIL_LINKED_ELSEWHERE");
    clerk.users.delete(first.person.id);
    const third = await signIn({ email: "shared@example.com" });
    expect(third.id).toBe(old.id);
  });

  it("picks the lower-case spelling when old data holds the address twice", async () => {
    await oldAccount("aNn@example.com", "ann_upper");
    const lower = await oldAccount("ann@example.com", "ann_lower");
    expect((await signIn({ email: "ann@example.com" })).id).toBe(lower.id);
  });
});

describe("new people", () => {
  it("gets an account with a free username and the Clerk picture", async () => {
    await oldAccount("sam-old@example.com", "sam");
    const { result, id } = await signIn({ email: "newsam@example.com", username: "Sam", imageUrl: "https://img.clerk.com/abc" });
    expect(result.body.user).toMatchObject({ username: "Sam2", email: "newsam@example.com", avaUrl: "https://img.clerk.com/abc" });
    expect((await stored(id))!.passwordHash).toBe("");
    const nameless = await signIn({ email: "le.van-an@example.com", firstName: "Lê Văn", lastName: "An" });
    expect(nameless.result.body.user).toMatchObject({ username: "Lê Văn An", avaUrl: "" });
  });

  it("creates one account when two tabs arrive at once", async () => {
    const person = clerk.addUser({ email: "twice@example.com" });
    const session = clerk.createSession(person.id);
    const results = await Promise.all([1, 2, 3].map(() => new Client(server.url).post("/api/auth/clerk", { token: clerk.token(session, { origin: server.url }) })));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(new Set(results.map((r) => r.body.user.id)).size).toBe(1);
  });
});

describe("tokens and sessions", () => {
  it("refuses forged, expired, foreign and nonsense tokens", async () => {
    const person = clerk.addUser({ email: "tokens@example.com" });
    const session = clerk.createSession(person.id);
    const guest = new Client(server.url);
    for (const token of [
      clerk.token(session, { origin: server.url, forged: true }),
      clerk.token(session, { origin: server.url, expiresIn: -120 }),
      clerk.token(session, { origin: "https://evil.example" }),
      clerk.token(session, { origin: server.url, claims: { sid: undefined } }),
      "not.a.token-at-all-but-long-enough",
    ]) {
      const res = await guest.post("/api/auth/clerk", { token });
      expect(res.status).toBe(401);
      expect(guest.cookie).toBe("");
    }
    expect(await withDb(db, (d) => d.collection("users").countDocuments({ email: "tokens@example.com" }))).toBe(0);
  });

  it("gives a five minute cookie that only a new Clerk token extends", async () => {
    const { client, session, exchange, id } = await signIn({ email: "short@example.com" });
    const doc = () => withDb(db, (d) => d.collection("sessions").findOne({ userId: new ObjectId(id) }));
    const first = (await doc())!;
    expect(first.expiresAt.getTime() - first.createdAt.getTime()).toBeLessThanOrEqual(5 * 60_000 + 50);
    // Using the app does not slide it.
    await client.get("/api/posts");
    expect((await doc())!.expiresAt).toEqual(first.expiresAt);
    // Renewing extends the same session.
    const cookie = client.cookie;
    expect((await exchange()).status).toBe(200);
    expect(client.cookie).toBe(cookie);
    expect((await doc())!._id).toBe(first._id);

    // Once it has run out, a revoked Clerk session cannot bring it back.
    await withDb(db, (d) => d.collection("sessions").updateOne({ _id: first._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } }));
    expect((await client.get("/api/posts")).status).toBe(401);
    clerk.revoke(session);
    expect(clerk.token(session, { origin: server.url })).toBeNull();
  });

  it("closes the live stream when another account takes over the browser, and on sign-out", async () => {
    const alice = await signIn({ email: "tab-a@example.com" });
    const stream = await openStream(alice.client);
    await stream.waitFor((e) => e.event === "ready");
    const bob = await signIn({ email: "tab-b@example.com" }, alice.client);
    await stream.waitFor((e) => e.event === "bye");
    expect((await bob.client.get("/api/auth/me")).body.user.id).toBe(bob.id);

    const again = await openStream(bob.client);
    await again.waitFor((e) => e.event === "ready");
    await bob.client.post("/api/auth/logout");
    await again.waitFor((e) => e.event === "bye");
  });

  it("lets live events through for a Clerk session", async () => {
    const a = await signIn({ email: "live-a@example.com" });
    const b = await signIn({ email: "live-b@example.com" });
    const stream = await openStream(b.client);
    await stream.waitFor((e) => e.event === "ready");
    await a.client.post(`/api/conversations/with/${b.id}/messages`, { clientId: uid(), text: "over clerk" });
    await stream.update("message.created");
    await stream.close();
  });
});

describe("switching", () => {
  it("turns the built-in password form off", async () => {
    const guest = new Client(server.url);
    expect((await guest.post("/api/auth/register", { email: "x@example.com", username: "x", password: "long enough pw" })).status).toBe(404);
    expect((await guest.post("/api/auth/login", { email: "Mai@Example.com", password: "old password" })).status).toBe(404);
  });

  it("works again when switched back, with the old password, and ignores Clerk cookies", async () => {
    const viaClerk = await signIn({ email: "back@example.com" });
    const old = await oldAccount("fallback@example.com", "fallback");
    const fallback = await startServer(db, { VITE_AUTH_PROVIDER: "password" });
    try {
      const client = new Client(fallback.url);
      const login = await client.post("/api/auth/login", { email: "fallback@example.com", password: "old password" });
      expect(login.body.user.id).toBe(old.id);
      expect((await viaClerk.client.on(fallback.url).get("/api/posts")).status).toBe(401);
      // A password session does not count while Clerk is on.
      expect((await client.on(server.url).get("/api/posts")).status).toBe(401);
      expect((await client.post("/api/auth/clerk", { token: "x".repeat(40) })).status).toBe(404);
    } finally {
      await fallback.stop();
    }
  });

  it("says clearly when the secret key is missing", async () => {
    const bare = await startServer(db, { VITE_AUTH_PROVIDER: "clerk" });
    try {
      const res = await new Client(bare.url).post("/api/auth/clerk", { token: "x".repeat(40) });
      expect(res.status).toBe(503);
      expect(res.body.error.message).toContain("CLERK_SECRET_KEY");
    } finally {
      await bare.stop();
    }
  });
});
