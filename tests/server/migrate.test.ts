// The old app's data, faked in every shape found in the real database.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inject } from "vitest";
import { Client, PNG_1X1, newDbName, startServer, uid, withDb, type Server } from "./helpers.js";
// @ts-expect-error plain JavaScript helper shared with the e2e tests
import { startFakeCloudinary } from "../../scripts/fake-cloudinary.mjs";

const source = newDbName();
const target = newDbName();
const INLINE = `data:image/png;base64,${PNG_1X1.toString("base64")}`;
const id = () => new ObjectId();
const [ann, ben, cat, ann2, ghost] = [id(), id(), id(), id(), id()];
const [p1, p2, p3, p4, p5, pOrphan] = [id(), id(), id(), id(), id(), id()];
const [conv1, conv1b, conv2, convGone] = [id(), id(), id(), id()];
const m = Array.from({ length: 10 }, id);
const at = (minute: number) => new Date(Date.UTC(2024, 0, 1, 0, minute));

let cloud: Awaited<ReturnType<typeof startFakeCloudinary>>;
let links: HttpServer;
let linkBase = "";
let env: Record<string, string>;

function run(...args: string[]) {
  return new Promise<{ code: number; out: string }>((resolve) => {
    const child = spawn(process.execPath, ["--import", "tsx", "server/migrate.ts", ...args], { env: { PATH: process.env.PATH!, ...env } });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("exit", (code) => resolve({ code: code ?? 1, out }));
  });
}

const snapshot = () =>
  withDb(target, async (db) => {
    const result: Record<string, number> = {};
    for (const name of ["users", "posts", "likes", "comments", "follows", "conversations", "messages"]) result[name] = await db.collection(name).countDocuments();
    return result;
  });
const sourceSnapshot = () =>
  withDb(source, async (db) => {
    const all: unknown[] = [];
    for (const name of ["users", "posts", "comments", "conversations", "messages"]) all.push(await db.collection(name).find().sort({ _id: 1 }).toArray());
    return JSON.stringify(all);
  });

beforeAll(async () => {
  cloud = await startFakeCloudinary();
  links = createServer((req, res) => {
    res.writeHead(req.url!.startsWith("/dead") ? 404 : 200, { "content-type": "image/png" });
    res.end(req.url!.includes("oldghost") ? "the old default picture" : "");
  });
  await new Promise<void>((resolve) => links.listen(0, "127.0.0.1", resolve));
  linkBase = `http://127.0.0.1:${(links.address() as { port: number }).port}`;
  env = {
    ...cloud.env,
    MONGODB_URI: inject("mongoUri"),
    MONGODB_DB: target,
    LEGACY_DB: source,
    LEGACY_DEFAULT_AVATAR_SHA256: createHash("sha256").update("the old default picture").digest("hex"),
  };

  const password = await bcrypt.hash("oldpw1", 10);
  const hex = (v: ObjectId) => v.toHexString();
  await withDb(source, async (db) => {
    const user = (_id: ObjectId, email: string, username: string, extra: object) => ({ _id, email, username, password, isAdmin: false, favorites: [], createdAt: at(1), updatedAt: at(1), ...extra });
    await db.collection("users").insertMany([
      user(ann, "aNn@Example.com", "ann", { isAdmin: true, displayName: "Ann A", about: "hello", age: null, avaUrl: INLINE, followings: [hex(ben)], followers: [42, "junk", hex(cat)] }),
      user(ben, "ben@example.com", "ben", { avaUrl: `${linkBase}/fake-cloud/image/upload/v1/benface.png`, cloudinaryId: "benface", age: 30, followings: [hex(ghost)], followers: [hex(ann)] }),
      user(cat, "cat@example.com", "cat", { avaUrl: "https://cdn.pagefly.io/images/custom/cutechibighostcharacter.webp", followings: [hex(ann), hex(cat)], followers: [], avatar: "x", profilePicture: "" }),
      user(ann2, "ann@example.com", "ann_two", { followings: [], followers: [], createdAt: at(2), avaUrl: `${linkBase}/fake-cloud/image/upload/v1/oldghost.png`, cloudinaryId: "oldghost" }),
    ]);
    const post = (_id: ObjectId, userId: ObjectId, extra: object) => ({ _id, userId: hex(userId), username: "old", userEmail: "old@example.com", avaUrl: "", description: "text", likerIds: [], comments: 99, createdAt: at(3), updatedAt: at(3), ...extra });
    await db.collection("posts").insertMany([
      post(p1, ann, { imageUrl: `${linkBase}/fake-cloud/image/upload/v1/pic1.png`, cloudinaryId: "pic1", aspectRatio: 2, likerIds: [hex(ben), hex(ben), hex(cat), hex(ghost)] }),
      post(p2, ben, { imageUrl: INLINE, createdAt: at(4) }),
      post(p3, cat, { imageUrl: "undefined", createdAt: at(5) }),
      post(p4, cat, { imageUrl: null, description: "", createdAt: at(6) }),
      post(p5, ben, { imageUrl: `${linkBase}/dead/x.png`, createdAt: at(7) }),
      post(pOrphan, ghost, {}),
    ]);
    const comment = (postId: ObjectId, ownerId: ObjectId, content: string) => ({ _id: id(), postId: hex(postId), ownerId: hex(ownerId), content, username: "x", avaUrl: "", createdAt: at(8), updatedAt: at(8) });
    await db.collection("comments").insertMany([comment(p1, ben, "nice"), comment(p1, cat, "wow"), comment(pOrphan, ann, "orphan post"), comment(p1, ghost, "orphan owner")]);
    const conversation = (_id: ObjectId, a: ObjectId, b: ObjectId, extra: object) => ({ _id, members: [hex(a), hex(b)], messageCount: 0, createdAt: at(9), updatedAt: at(9), ...extra });
    await db.collection("conversations").insertMany([
      conversation(conv1, ann, ben, { color: "#af4e91", usersRead: [hex(ann)], messageRead: { [hex(ben)]: hex(m[1]!) }, updatedAt: at(40) }),
      conversation(conv1b, ben, ann, { usersRead: [], updatedAt: at(10) }),
      conversation(conv2, ann, cat, { color: "not-a-color", usersRead: [hex(ann), hex(cat)] }),
      conversation(convGone, ann, ghost, {}),
    ]);
    const message = (i: number, conversationId: ObjectId | string, sender: ObjectId, extra: object) => ({ _id: m[i]!, conversationId: String(conversationId), sender: hex(sender), text: `m${i}`, createdAt: at(20 + i), updatedAt: at(20 + i), ...extra });
    await db.collection("messages").insertMany([
      message(0, conv1b, ben, {}),
      message(1, conv1, ann, { img: { width: 40, height: 20, url: `${linkBase}/i/alive.png`, aspectRatio: 2, uid: "u1" } }),
      message(2, conv1, ben, { img: `${linkBase}/i/string.png` }),
      message(3, conv1, ann, { img: INLINE, text: "" }),
      message(4, conv1, ben, { img: `${linkBase}/dead/gone.png`, text: "" }),
      message(5, conv1, ben, { img: `${linkBase}/dead/gone2.png` }),
      message(6, "[object Object]", ben, {}),
      message(7, conv2, cat, {}),
      message(8, convGone, ann, {}),
      message(9, conv2, ben, {}),
    ]);
  });
});
afterAll(async () => {
  await cloud.stop();
  links.close();
});

describe("migration", () => {
  let server: Server;
  let before = "";

  it("counts in a dry run without writing or uploading anything", async () => {
    before = await sourceSnapshot();
    const { code, out } = await run("--dry-run");
    expect(out).toContain("DRY RUN");
    expect(code).toBe(0);
    expect(await withDb(target, (db) => db.listCollections().toArray())).toEqual([]);
    expect(cloud.log).toEqual([]);
    expect(out).toContain("Accounts that had isAdmin=true in the old data: 1");
    expect(out).not.toMatch(/@example\.com|hello|nice|m0\b/);
  });

  it("copies everything that is sound", async () => {
    const { code, out } = await run();
    expect(out).toContain("Done.");
    expect(code).toBe(0);
    expect(out).not.toMatch(/@example\.com/);
    expect(await snapshot()).toEqual({ users: 4, posts: 4, likes: 2, comments: 2, follows: 2, conversations: 2, messages: 6 });
    // inline avatar, inline post picture, inline chat picture
    expect(cloud.log.filter((entry: any) => entry.action === "upload")).toHaveLength(3);
    expect(await sourceSnapshot()).toBe(before);
  });

  it("keeps ids, times and recounted numbers", async () => {
    await withDb(target, async (db) => {
      const a = (await db.collection("users").findOne({ _id: ann }))!;
      expect(a).toMatchObject({ email: "aNn@Example.com", isAdmin: false, about: "hello", followerCount: 1, followingCount: 1, createdAt: at(1) });
      expect(a.avatar.publicId).toContain(`/avatar/${ann}/legacy-${ann}`);
      // Two accounts with the same address in different letters are both kept and stay distinct.
      // Its picture was a stored copy of the old default, so it gets the new initial avatar.
      expect(await db.collection("users").findOne({ _id: ann2 })).toMatchObject({ email: "ann@example.com", avatar: null });
      expect(await db.collection("users").findOne({ _id: cat })).toMatchObject({ avatar: null, followingCount: 1, followerCount: 0 });
      expect(await db.collection("users").findOne({ _id: ben })).toMatchObject({ followerCount: 1, avatar: { publicId: "benface" } });
      expect(await db.collection("posts").findOne({ _id: p1 })).toMatchObject({ likeCount: 2, commentCount: 2, createdAt: at(3), image: { publicId: "pic1", width: 1000, height: 500 } });
      expect((await db.collection("posts").findOne({ _id: p3 }))!.image).toBeNull();
      expect((await db.collection("posts").findOne({ _id: p5 }))!.image).toBeNull();

      const conversation = (await db.collection("conversations").findOne({ members: { $all: [ann, ben] } }))!;
      expect(conversation).toMatchObject({ _id: conv1, color: "#af4e91", seq: 5 });
      const messages = await db.collection("messages").find({ conversationId: conv1 }).sort({ seq: 1 }).toArray();
      expect(messages.map((x) => [x.seq, String(x._id)])).toEqual([0, 1, 2, 3, 5].map((i, n) => [n + 1, String(m[i])]));
      expect(messages[1]!.image).toMatchObject({ url: `${linkBase}/i/alive.png`, width: 40, height: 20 });
      expect(messages[4]!.image).toBeNull();
      // Ann was on the "read" list; Ben had seen up to m1 and sent the last message himself.
      expect(conversation.read).toEqual({ [String(ann)]: 5, [String(ben)]: 5 });
      expect(await db.collection("conversations").findOne({ _id: conv2 })).toMatchObject({ color: "#3797f0", seq: 1 });
    });
  });

  it("can run again: nothing doubled, nothing deleted comes back, new old data is added", async () => {
    await withDb(target, (db) => db.collection("comments").deleteOne({ content: "wow" }));
    const counted = await snapshot();
    const uploads = cloud.log.length;
    expect((await run()).code).toBe(0);
    expect(await snapshot()).toEqual(counted);
    expect(cloud.log.length).toBe(uploads);

    await withDb(source, (db) => db.collection("messages").insertOne({ _id: id(), conversationId: String(conv1), sender: String(ben), text: "late arrival", createdAt: at(50), updatedAt: at(50) }));
    expect((await run()).code).toBe(0);
    expect(await snapshot()).toEqual({ ...counted, messages: counted.messages! + 1 });
    await withDb(target, async (db) => {
      expect(await db.collection("conversations").findOne({ _id: conv1 })).toMatchObject({ seq: 6, lastMessage: { text: "late arrival", seq: 6 } });
      expect((await db.collection("posts").findOne({ _id: p1 }))!.commentCount).toBe(1);
    });
  });

  it("lets people sign in with their old password and see their old data", async () => {
    server = await startServer(target, cloud.env);
    try {
      const user = new Client(server.url);
      const login = await user.post("/api/auth/login", { email: "aNn@Example.com", password: "oldpw1" });
      expect(login.status).toBe(200);
      expect(login.body.user.id).toBe(String(ann));
      const stored = await withDb(target, (db) => db.collection("users").findOne({ _id: new ObjectId(login.body.user.id) }));
      expect(stored!.passwordHash).toMatch(/^scrypt\$/);
      // Again with the upgraded hash, typed with a capital first letter as a phone keyboard would.
      const again = await new Client(server.url).post("/api/auth/login", { email: "ANn@Example.com", password: "oldpw1" });
      expect(again.body.user?.id).toBe(String(ann));

      // The look-alike account is still reachable by its own spelling.
      const other = await new Client(server.url).post("/api/auth/login", { email: "ann@example.com", password: "oldpw1" });
      expect(other.body.user.id).toBe(String(ann2));

      const feed = (await user.get("/api/posts")).body.items;
      expect(feed.map((post: any) => post.id)).toEqual([p5, p3, p2, p1].map(String));
      const chats = (await user.get("/api/conversations")).body.items;
      expect(chats).toHaveLength(2);
      const history = (await user.get(`/api/conversations/with/${ben}/messages`)).body;
      expect(history.items.at(-1).text).toBe("late arrival");
      const sent = await user.post(`/api/conversations/with/${ben}/messages`, { clientId: uid(), text: "after the move" });
      expect(sent.body.message.seq).toBe(7);
      expect((await user.get(`/api/posts/${p1}/comments`)).body.items.map((c: any) => c.content)).toEqual(["nice"]);
    } finally {
      await server.stop();
    }
  });

  it("refuses to write into the old database", async () => {
    const result = await new Promise<number>((resolve) => {
      spawn(process.execPath, ["--import", "tsx", "server/migrate.ts"], { env: { PATH: process.env.PATH!, ...env, MONGODB_DB: source } }).on("exit", (code) => resolve(code ?? 1));
    });
    expect(result).toBe(1);
  });
});
