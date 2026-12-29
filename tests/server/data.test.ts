import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, PNG_1X1, newDbName, signUp, startServer, uid, withDb, type Server } from "./helpers.js";
// @ts-expect-error plain JavaScript helper shared with the e2e tests
import { startFakeCloudinary } from "../../scripts/fake-cloudinary.mjs";

const db = newDbName();
let server: Server;
let cloud: Awaited<ReturnType<typeof startFakeCloudinary>>;
let alice: Client, bob: Client, carol: Client;

beforeAll(async () => {
  cloud = await startFakeCloudinary();
  server = await startServer(db, cloud.env);
  [alice, bob, carol] = [await signUp(server.url, "alice"), await signUp(server.url, "bob"), await signUp(server.url, "carol")];
});
afterAll(async () => {
  await server.stop();
  await cloud.stop();
});

async function upload(client: Client, kind: "post" | "avatar" | "message") {
  const ticket = (await client.post("/api/uploads/sign", { kind })).body;
  const form = new FormData();
  for (const [key, value] of Object.entries(ticket.fields)) form.set(key, String(value));
  form.set("file", new Blob([PNG_1X1], { type: "image/png" }), "pixel.png");
  const result = (await (await fetch(ticket.url, { method: "POST", body: form })).json()) as any;
  return { publicId: result.public_id, version: result.version, signature: result.signature, format: result.format, width: result.width, height: result.height };
}

const newPost = async (client: Client, description = "hello") => (await client.post("/api/posts", { description })).body.post;

describe("other people's data", () => {
  it("never exposes e-mails or password hashes", async () => {
    await newPost(bob);
    const responses = await Promise.all([
      alice.get("/api/users"),
      alice.get(`/api/users/${bob.id}`),
      alice.get(`/api/users?q=${encodeURIComponent(bob.username)}`),
      alice.get("/api/posts"),
      alice.get(`/api/conversations/with/${bob.id}/messages`),
    ]);
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(bob.email);
      expect(JSON.stringify(res.body)).not.toMatch(/scrypt|passwordHash/);
    }
    expect((await bob.get(`/api/users/${bob.id}`)).body.user.email).toBe(bob.email);
  });

  it("finds by name or exact e-mail only, and treats search text literally", async () => {
    const byMail = await alice.get(`/api/users?q=${encodeURIComponent(bob.email)}`);
    expect(byMail.body.items.map((u: any) => u.id)).toEqual([bob.id]);
    expect((await alice.get("/api/users?q=example.com")).body.items).toEqual([]);
    for (const q of [".*", "(a+)+$", "[", "\\"]) expect((await alice.get(`/api/users?q=${encodeURIComponent(q)}`)).body.items).toEqual([]);
    expect((await alice.get("/api/users?q[$ne]=x")).status).toBeLessThan(500);
  });

  it("only lets the author edit or delete a post", async () => {
    const post = await newPost(alice, "mine");
    expect((await bob.patch(`/api/posts/${post.id}`, { description: "stolen" })).status).toBe(403);
    expect((await bob.del(`/api/posts/${post.id}`)).status).toBe(403);
    // Extra fields are ignored, so ownership and counters cannot be rewritten.
    const edited = await alice.patch(`/api/posts/${post.id}`, { description: "edited", authorId: bob.id, likeCount: 500 });
    expect(edited.body.post).toMatchObject({ description: "edited", likeCount: 0, author: { id: alice.id } });
    expect((await alice.del(`/api/posts/${post.id}`)).status).toBe(200);
    expect((await alice.get(`/api/posts/${post.id}`)).status).toBe(404);
  });

  it("only lets the author edit or delete a comment", async () => {
    const post = await newPost(alice);
    const { comment } = (await bob.post(`/api/posts/${post.id}/comments`, { content: "by bob", clientId: uid() })).body;
    expect((await alice.patch(`/api/comments/${comment.id}`, { content: "x" })).status).toBe(403);
    expect((await carol.del(`/api/comments/${comment.id}`)).status).toBe(403);
    expect((await bob.patch(`/api/comments/${comment.id}`, { content: "edited" })).body.comment.content).toBe("edited");
    expect((await bob.del(`/api/comments/${comment.id}`)).body.commentCount).toBe(0);
  });

  it("keeps a conversation private to its two members", async () => {
    const sent = await alice.post(`/api/conversations/with/${bob.id}/messages`, { clientId: uid(), text: "secret for bob" });
    expect(sent.status).toBe(201);
    const id = sent.body.conversation.id;
    expect(JSON.stringify((await carol.get("/api/conversations")).body)).not.toContain("secret for bob");
    // Carol asking about Alice or Bob only ever sees her own (empty) chat with them.
    expect((await carol.get(`/api/conversations/with/${alice.id}/messages`)).body.items).toEqual([]);
    expect((await carol.get(`/api/conversations/with/${bob.id}/messages`)).body.items).toEqual([]);
    expect((await carol.put(`/api/conversations/${id}/read`, { seq: 1 })).status).toBe(404);
    expect((await bob.get("/api/conversations")).body.items[0]).toMatchObject({ id, peer: { id: alice.id } });
  });
});

describe("counts under concurrency", () => {
  it("counts each like once however often it is repeated", async () => {
    const post = await newPost(alice);
    const fans = [alice, bob, carol];
    await Promise.all(fans.flatMap((fan) => Array.from({ length: 6 }, () => fan.put(`/api/posts/${post.id}/like`))));
    expect((await alice.get(`/api/posts/${post.id}`)).body.post.likeCount).toBe(3);
    await Promise.all(Array.from({ length: 6 }, () => bob.del(`/api/posts/${post.id}/like`)));
    const after = (await bob.get(`/api/posts/${post.id}`)).body.post;
    expect(after).toMatchObject({ likeCount: 2, liked: false });
  });

  it("counts parallel comments and ignores a retried one", async () => {
    const post = await newPost(alice);
    await Promise.all(Array.from({ length: 12 }, (_, i) => [alice, bob, carol][i % 3]!.post(`/api/posts/${post.id}/comments`, { content: `c${i}`, clientId: uid() })));
    const clientId = uid();
    const [first, second] = await Promise.all([1, 2].map(() => bob.post(`/api/posts/${post.id}/comments`, { content: "once", clientId })));
    expect(first!.body.comment.id).toBe(second!.body.comment.id);
    expect((await alice.get(`/api/posts/${post.id}`)).body.post.commentCount).toBe(13);
  });

  it("counts followers correctly and refuses self-follow", async () => {
    await Promise.all(Array.from({ length: 5 }, () => bob.put(`/api/users/${carol.id}/follow`)));
    await alice.put(`/api/users/${carol.id}/follow`);
    const seen = (await bob.get(`/api/users/${carol.id}`)).body.user;
    expect(seen).toMatchObject({ followerCount: 2, isFollowing: true });
    expect((await carol.get("/api/auth/me")).body.user).toMatchObject({ followerCount: 2, followingCount: 0 });
    await Promise.all(Array.from({ length: 5 }, () => bob.del(`/api/users/${carol.id}/follow`)));
    expect((await bob.get(`/api/users/${carol.id}`)).body.user).toMatchObject({ followerCount: 1, isFollowing: false });
    expect((await bob.put(`/api/users/${bob.id}/follow`)).status).toBe(400);
  });
});

describe("pagination", () => {
  it("walks posts and comments without gaps or repeats", async () => {
    const author = await signUp(server.url, "pager");
    for (let i = 0; i < 7; i++) await newPost(author, `p${i}`);
    const seen: string[] = [];
    let cursor = "";
    do {
      const page = (await author.get(`/api/posts?authorId=${author.id}&limit=3${cursor && `&cursor=${cursor}`}`)).body;
      seen.push(...page.items.map((p: any) => p.description));
      cursor = page.nextCursor ?? "";
    } while (cursor);
    expect(seen).toEqual(["p6", "p5", "p4", "p3", "p2", "p1", "p0"]);

    const post = await newPost(author, "talk");
    for (let i = 0; i < 5; i++) await author.post(`/api/posts/${post.id}/comments`, { content: `c${i}`, clientId: uid() });
    const latest = (await author.get(`/api/posts/${post.id}/comments?limit=2`)).body;
    expect(latest.items.map((c: any) => c.content)).toEqual(["c3", "c4"]);
    const older = (await author.get(`/api/posts/${post.id}/comments?limit=10&before=${latest.nextBefore}`)).body;
    expect(older.items.map((c: any) => c.content)).toEqual(["c0", "c1", "c2"]);
    expect(older.nextBefore).toBeNull();
  });
});

describe("messages", () => {
  it("numbers concurrent messages without gaps and never duplicates a retry", async () => {
    const [x, y] = [await signUp(server.url, "x"), await signUp(server.url, "y")];
    // Both sides start the conversation at the same moment.
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => (i % 2 ? x : y).post(`/api/conversations/with/${i % 2 ? y.id : x.id}/messages`, { clientId: uid(), text: `m${i}` })),
    );
    expect(results.map((r) => r.status)).toEqual(Array(10).fill(201));
    const clientId = uid();
    const twice = await Promise.all([1, 2, 3].map(() => x.post(`/api/conversations/with/${y.id}/messages`, { clientId, text: "retry" })));
    expect(new Set(twice.map((r) => r.body.message.id)).size).toBe(1);
    const history = (await y.get(`/api/conversations/with/${x.id}/messages?limit=100`)).body;
    expect(history.items.map((m: any) => m.seq)).toEqual(Array.from({ length: 11 }, (_, i) => i + 1));
    expect(await withDb(db, (d) => d.collection("conversations").countDocuments({ members: { $size: 2 }, seq: 11 }))).toBe(1);

    const page = (await y.get(`/api/conversations/with/${x.id}/messages?limit=4`)).body;
    expect(page.items.map((m: any) => m.seq)).toEqual([8, 9, 10, 11]);
    expect((await y.get(`/api/conversations/with/${x.id}/messages?limit=4&before=${page.nextBefore}`)).body.items.map((m: any) => m.seq)).toEqual([4, 5, 6, 7]);
  });

  it("tracks what each side has read", async () => {
    const [x, y] = [await signUp(server.url, "r"), await signUp(server.url, "s")];
    const sent = (await x.post(`/api/conversations/with/${y.id}/messages`, { clientId: uid(), text: "read me" })).body;
    expect((await y.get("/api/conversations")).body.items[0].read).toEqual({ [x.id]: 1 });
    expect((await y.put(`/api/conversations/${sent.conversation.id}/read`, { seq: 99 })).body.seq).toBe(1);
    expect((await x.get("/api/conversations")).body.items[0].read).toEqual({ [x.id]: 1, [y.id]: 1 });
  });

  it("saves a color before the first message and rejects unknown colors", async () => {
    const [x, y] = [await signUp(server.url, "c"), await signUp(server.url, "d")];
    expect((await x.put(`/api/conversations/with/${y.id}/color`, { color: "#545764" })).status).toBe(200);
    expect((await x.put(`/api/conversations/with/${y.id}/color`, { color: "url(javascript:1)" })).status).toBe(400);
    expect((await y.get("/api/conversations")).body.items).toEqual([]);
    expect((await y.get(`/api/conversations/with/${x.id}/messages`)).body.conversation.color).toBe("#545764");
  });
});

describe("images", () => {
  it("accepts only uploads signed for this user and removes replaced files", async () => {
    const image = await upload(alice, "post");
    expect((await bob.post("/api/posts", { description: "", image })).status).toBe(400);
    expect((await alice.post("/api/posts", { description: "", image: { ...image, signature: "0".repeat(40) } })).status).toBe(400);
    expect((await alice.post("/api/posts", { description: "", image: { ...image, publicId: image.publicId + "x" } })).status).toBe(400);
    const { post } = (await alice.post("/api/posts", { description: "", image })).body;
    expect(post.image.url).toContain(image.publicId);
    expect((await fetch(post.image.url)).status).toBe(200);

    const replacement = await upload(alice, "post");
    await alice.patch(`/api/posts/${post.id}`, { description: "new", image: replacement });
    expect(cloud.files.has(image.publicId)).toBe(false);
    await alice.patch(`/api/posts/${post.id}`, { description: "text only now", image: null });
    expect(cloud.files.has(replacement.publicId)).toBe(false);
  });

  it("updates the avatar everywhere it is shown", async () => {
    await newPost(carol, "avatar check");
    const first = await upload(carol, "avatar");
    expect((await carol.patch("/api/me", { username: "carol_new", about: "hi", avatar: first })).body.user.avaUrl).toContain(first.publicId);
    const posts = (await alice.get(`/api/posts?authorId=${carol.id}`)).body.items;
    expect(posts[0].author).toMatchObject({ username: "carol_new" });
    expect(posts[0].author.avaUrl).toContain(first.publicId);
    const second = await upload(carol, "avatar");
    await carol.patch("/api/me", { username: "carol_new", about: "hi", avatar: second });
    expect(cloud.files.has(first.publicId)).toBe(false);
  });

  it("refuses base64 bodies", async () => {
    const res = await alice.post("/api/posts", { description: "x", image: "data:image/png;base64," + "A".repeat(200_000) });
    expect(res.status).toBe(413);
  });
});

describe("reports", () => {
  it("stores the report", async () => {
    expect((await alice.post("/api/reports", { detail: "  " })).status).toBe(400);
    expect((await alice.post("/api/reports", { detail: "something broke" })).status).toBe(201);
    expect(await withDb(db, (d) => d.collection("reports").countDocuments({ detail: "something broke" }))).toBe(1);
  });
});
