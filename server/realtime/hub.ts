// One per function instance: a single database watcher shared by every open stream on it.
import { Timestamp, type ChangeStream } from "mongodb";
import { config } from "../config.js";
import { database, type EventDoc } from "../db.js";
import { currentPosition, formatCursor, publish } from "./events.js";

export interface Subscriber {
  userId: string;
  sessionId: string;
  deliver(event: EventDoc): void;
  presence(online: string[]): void;
  /** Ends the response; the browser reconnects and replays what it missed. */
  close(): void;
}

const subscribers = new Set<Subscriber>();
let watcher: Promise<() => Promise<void>> | null = null;
let position = new Timestamp({ t: 0, i: 0 });
let usePolling = config.realtime.forcePolling;
let streamFailures = 0;
let idleTimer: NodeJS.Timeout | undefined;
let presenceTimer: NodeJS.Timeout | undefined;

export const hubCursor = () => formatCursor(position);
export const hubMode = () => (usePolling ? "poll" : "stream");
export const subscriberCount = () => subscribers.size;

function dispatch(event: EventDoc) {
  if (event.ts.greaterThan(position)) position = event.ts;
  if (event.type === "session.revoked") {
    for (const sub of subscribers) {
      const wanted = event.data.sessionId ? sub.sessionId === event.data.sessionId : sub.userId === event.data.userId;
      if (wanted) sub.close();
    }
    return;
  }
  for (const sub of subscribers) {
    if (event.to === null || event.to.includes(sub.userId)) sub.deliver(event);
  }
}

/** Drop everyone: they reconnect with their cursor, so nothing is lost. */
function fail(reason: unknown) {
  console.error("realtime watcher failed:", reason instanceof Error ? reason.message : reason);
  void stopWatcher();
  for (const sub of [...subscribers]) sub.close();
}

async function startStream(from: Timestamp) {
  const { c } = await database();
  const stream: ChangeStream<EventDoc> = c.events.watch([{ $match: { operationType: "insert" } }], {
    startAtOperationTime: from,
    maxAwaitTimeMS: 10_000,
  });
  let closed = false;
  stream.on("change", (change) => {
    streamFailures = 0;
    if (change.operationType === "insert") dispatch(change.fullDocument);
  });
  stream.on("error", (error) => {
    if (closed) return;
    // A cluster that refuses change streams (or keeps breaking them) gets the polling fallback.
    if ((error as { code?: number }).code === 40573 || ++streamFailures >= 3) usePolling = true;
    fail(error);
  });
  return async () => {
    closed = true;
    await stream.close().catch(() => {});
  };
}

async function startPolling(from: Timestamp) {
  const { c } = await database();
  const seen = new Set<string>();
  let timer: NodeJS.Timeout;
  let stopped = false;
  const tick = async () => {
    try {
      const since = new Timestamp({ t: Math.max(from.t, position.t - 3), i: 0 });
      const events = await c.events.find({ ts: { $gte: since } }).sort({ ts: 1 }).limit(1000).toArray();
      for (const event of events) {
        const id = String(event._id);
        if (seen.has(id)) continue;
        seen.add(id);
        if (seen.size > 5_000) seen.delete(seen.values().next().value as string);
        dispatch(event);
      }
    } catch (error) {
      return fail(error);
    }
    if (!stopped) timer = setTimeout(tick, 1_000);
  };
  timer = setTimeout(tick, 1_000);
  return async () => {
    stopped = true;
    clearTimeout(timer);
  };
}

async function startWatcher() {
  const from = await currentPosition();
  if (from.greaterThan(position)) position = from;
  return usePolling ? startPolling(from) : startStream(from);
}

async function stopWatcher() {
  const current = watcher;
  watcher = null;
  clearInterval(presenceTimer);
  presenceTimer = undefined;
  if (current) await current.then((stop) => stop()).catch(() => {});
}

const onlineSince = () => new Date(Date.now() - config.realtime.presenceMs * 3);

export async function onlineUsers() {
  const { c } = await database();
  const docs = await c.presence.find({ seenAt: { $gt: onlineSince() } }).limit(2_000).toArray();
  return docs.map((doc) => doc._id).sort();
}

/** Marks one user as online and tells everyone if they just appeared. */
export async function touchPresence(userId: string) {
  const { c } = await database();
  const before = await c.presence.findOneAndUpdate({ _id: userId }, { $currentDate: { seenAt: true } }, { upsert: true, returnDocument: "before" });
  if (!before || before.seenAt < onlineSince()) await publish("presence.join", { userId }, null);
}

async function refreshPresence() {
  try {
    const { c } = await database();
    const ids = [...new Set([...subscribers].map((sub) => sub.userId))];
    if (!ids.length) return;
    await c.presence.bulkWrite(
      ids.map((id) => ({ updateOne: { filter: { _id: id }, update: { $currentDate: { seenAt: true } }, upsert: true } })),
      { ordered: false },
    );
    const online = await onlineUsers();
    for (const sub of subscribers) sub.presence(online);
  } catch (error) {
    console.error("presence refresh failed:", error instanceof Error ? error.message : error);
  }
}

/** Register first, then make sure the watcher runs: no event can fall between the two. */
export async function subscribe(sub: Subscriber) {
  clearTimeout(idleTimer);
  subscribers.add(sub);
  if (!watcher) {
    watcher = startWatcher().catch((error) => {
      watcher = null;
      throw error;
    });
  }
  presenceTimer ??= setInterval(refreshPresence, config.realtime.presenceMs);
  await watcher;
}

export function unsubscribe(sub: Subscriber) {
  if (!subscribers.delete(sub) || subscribers.size) return;
  // Nobody is listening: stop watching shortly, unless someone reconnects first.
  idleTimer = setTimeout(() => void stopWatcher(), 5_000);
  idleTimer.unref();
}

/** Keeps the number of streams one account can hold on an instance bounded. */
export function limitStreams(userId: string, max: number) {
  const own = [...subscribers].filter((sub) => sub.userId === userId);
  for (const sub of own.slice(0, Math.max(0, own.length - max + 1))) sub.close();
}

export async function shutdownHub() {
  clearTimeout(idleTimer);
  for (const sub of [...subscribers]) sub.close();
  await stopWatcher();
}
