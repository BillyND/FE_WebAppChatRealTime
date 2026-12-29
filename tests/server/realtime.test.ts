// Two separate server processes stand for two function instances sharing one database.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, newDbName, openStream, signUp, sleep, startServer, uid, withDb, type Server } from "./helpers.js";

const modes: { name: string; env: Record<string, string> }[] = [
  { name: "change stream", env: {} },
  { name: "polling fallback", env: { REALTIME_MODE: "poll" } },
];

describe.each(modes)("realtime over $name", ({ env }) => {
  const db = newDbName();
  let one: Server, two: Server;
  let alice: Client, bob: Client, carol: Client;

  beforeAll(async () => {
    const options = { PRESENCE_MS: "1000", ...env };
    one = await startServer(db, options);
    two = await startServer(db, options);
    alice = await signUp(one.url, "alice");
    bob = (await signUp(one.url, "bob")).on(two.url);
    carol = (await signUp(one.url, "carol")).on(two.url);
  });
  afterAll(async () => {
    await one.stop();
    await two.stop();
  });

  const say = (from: Client, to: Client, text: string) => from.post(`/api/conversations/with/${to.id}/messages`, { clientId: uid(), text });

  it("delivers a message across instances within two seconds, and only to the members", async () => {
    const toBob = await openStream(bob);
    const toCarol = await openStream(carol);
    await toBob.waitFor((e) => e.event === "ready");
    await toCarol.waitFor((e) => e.event === "ready");
    const started = Date.now();
    await say(alice, bob, "across instances");
    const event = await toBob.update("message.created");
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(event.data.message.text).toBe("across instances");
    expect(JSON.stringify(event.data)).not.toContain(alice.email);
    await sleep(1_500);
    expect(JSON.stringify(toCarol.updates())).not.toContain("across instances");
    await toBob.close();
    await toCarol.close();
  });

  it("replays exactly what was missed after a disconnect", async () => {
    const first = await openStream(bob);
    await first.waitFor((e) => e.event === "ready");
    await say(alice, bob, "before drop");
    await first.update("message.created");
    const cursor = first.lastId();
    await first.close();
    for (let i = 0; i < 3; i++) await say(alice, bob, `while away ${i}`);

    const seen = new Set(first.updates().map((e) => e.eid));
    const second = await openStream(bob, "", { "last-event-id": cursor });
    const ready = await second.waitFor((e) => e.event === "ready");
    expect(ready.data.resumed).toBe(true);
    await second.waitFor((e) => e.data.message?.text === "while away 2");
    await say(alice, bob, "live again");
    await second.waitFor((e) => e.data.message?.text === "live again");
    await sleep(1_500);
    const all = second.updates().filter((e) => e.type === "message.created");
    expect(new Set(all.map((e) => e.eid)).size).toBe(all.length);
    // The replay overlaps on purpose; after dropping known ids nothing is missing or doubled.
    // (Messages from earlier tests can sit inside that overlap too.)
    const fresh = all.filter((e) => !seen.has(e.eid) && e.message.text !== "across instances").map((e) => e.message.text);
    expect(fresh).toEqual(["while away 0", "while away 1", "while away 2", "live again"]);
    await second.close();
  });

  it("keeps order when many messages are sent at once", async () => {
    const stream = await openStream(bob);
    await stream.waitFor((e) => e.event === "ready");
    await Promise.all(Array.from({ length: 15 }, (_, i) => say(alice, bob, `burst ${i}`)));
    await stream.waitFor(() => stream.updates().filter((e) => e.message?.text.startsWith("burst")).length === 15);
    const seqs = stream.updates().filter((e) => e.message?.text.startsWith("burst")).map((e) => e.message.seq);
    expect(new Set(seqs).size).toBe(15);
    expect(Math.max(...seqs) - Math.min(...seqs)).toBe(14);
    await stream.close();
  });

  it("broadcasts likes, comments, read receipts, typing, color and presence", async () => {
    const toAlice = await openStream(alice);
    await toAlice.waitFor((e) => e.event === "ready");
    const toBob = await openStream(bob);
    await toBob.waitFor((e) => e.event === "ready");
    await toAlice.waitFor((e) => e.event === "presence" && e.data.online.includes(bob.id) || e.data.userId === bob.id);

    const { post } = (await alice.post("/api/posts", { description: "live" })).body;
    await bob.put(`/api/posts/${post.id}/like`);
    expect((await toAlice.update("post.updated")).data).toMatchObject({ postId: post.id, likeCount: 1, actorId: bob.id });
    const { comment } = (await bob.post(`/api/posts/${post.id}/comments`, { content: "hi", clientId: uid() })).body;
    await toAlice.update("comment.created");
    await bob.patch(`/api/comments/${comment.id}`, { content: "hi!" });
    expect((await toAlice.update("comment.updated")).data.comment.content).toBe("hi!");
    await bob.del(`/api/comments/${comment.id}`);
    await toAlice.update("comment.deleted");

    const sent = (await say(alice, bob, "read me")).body;
    await bob.put(`/api/conversations/${sent.conversation.id}/read`, { seq: sent.message.seq });
    expect((await toAlice.update("conversation.read")).data).toMatchObject({ userId: bob.id, seq: sent.message.seq });
    await bob.post(`/api/conversations/with/${alice.id}/typing`, { typing: true });
    expect((await toAlice.update("typing")).data).toMatchObject({ fromId: bob.id, typing: true });
    await bob.put(`/api/conversations/with/${alice.id}/color`, { color: "#af4e91" });
    expect((await toAlice.update("conversation.color")).data.color).toBe("#af4e91");

    await toBob.close();
    await toAlice.waitFor((e) => e.event === "presence" && e === toAlice.events.filter((x) => x.event === "presence").at(-1) && !e.data.online.includes(bob.id), 12_000);
    await toAlice.close();
  });

  it("answers the polling fallback with what was missed", async () => {
    const start = (await bob.get("/api/events/poll")).body;
    expect(start.reset).toBe(true);
    await say(alice, bob, "for the poller");
    const next = (await bob.get(`/api/events/poll?after=${start.cursor}`)).body;
    expect(next.reset).toBe(false);
    expect(next.events.map((e: any) => e.message?.text)).toContain("for the poller");
  });

  it("asks the browser to refetch when the cursor is too old", async () => {
    const stream = await openStream(bob, "?lastEventId=1000-1");
    expect((await stream.waitFor((e) => e.event === "ready")).data.resumed).toBe(false);
    await stream.close();
  });

  it("closes the stream when that session logs out", async () => {
    const dave = await signUp(one.url, "dave");
    const stream = await openStream(dave.on(two.url));
    await stream.waitFor((e) => e.event === "ready");
    await dave.post("/api/auth/logout");
    await stream.waitFor((e) => e.event === "bye");
    await stream.done;
  });
});

describe("stream lifetime and database load", () => {
  const db = newDbName();
  let server: Server;
  beforeAll(async () => {
    server = await startServer(db, { SSE_LIFETIME_MS: "1500", SSE_HEARTBEAT_MS: "300" });
  });
  afterAll(() => server.stop());

  it("ends cleanly before the limit and resumes without loss", async () => {
    const [a, b] = [await signUp(server.url, "a"), await signUp(server.url, "b")];
    const texts: string[] = [];
    const eids = new Set<string>();
    let cursor = "";
    let sending = true;
    const sender = (async () => {
      for (let i = 0; i < 16; i++) {
        await a.post(`/api/conversations/with/${b.id}/messages`, { clientId: uid(), text: `n${i}` });
        await sleep(300);
      }
      sending = false;
    })();
    let connections = 0;
    const take = async () => {
      const stream = await openStream(b, cursor && `?lastEventId=${cursor}`);
      connections++;
      await stream.done;
      expect(stream.events.at(-1)!.event).toBe("bye");
      for (const event of stream.updates()) {
        if (event.type !== "message.created" || eids.has(event.eid)) continue;
        eids.add(event.eid);
        texts.push(event.message.text);
      }
      cursor = stream.lastId();
    };
    const first = take();
    await first;
    while (sending) await take();
    await sender;
    await take();
    expect(connections).toBeGreaterThan(2);
    expect(texts).toEqual(Array.from({ length: 16 }, (_, i) => `n${i}`).slice(16 - texts.length));
    expect(texts.length).toBeGreaterThanOrEqual(15);
  });

  it("uses one database watcher however many people are connected", async () => {
    const people = await Promise.all(Array.from({ length: 8 }, (_, i) => signUp(server.url, `m${i}`)));
    const count = () =>
      withDb(db, async (d) => {
        const ops = await d.admin().command({ currentOp: 1, idleCursors: true, allUsers: true });
        return ops.inprog.filter((op: any) => op.ns === `${db}.events` && /changeStream/.test(JSON.stringify(op.cursor?.originatingCommand ?? {}))).length;
      });
    const streams = [];
    for (const person of people) streams.push(await openStream(person));
    await sleep(500);
    expect(await count()).toBeLessThanOrEqual(1);
    for (const stream of streams) await stream.close();
  });
});
