import type { Request, Response } from "express";
import { config } from "../config.js";
import type { EventDoc } from "../db.js";
import { auth } from "../auth/session.js";
import { rateLimit } from "../http/rate-limit.js";
import { formatCursor, missedEvents, parseCursor, toWire } from "./events.js";
import { hubCursor, limitStreams, onlineUsers, subscribe, touchPresence, unsubscribe, type Subscriber } from "./hub.js";

export async function streamEvents(req: Request, res: Response) {
  const { userId: id, sessionId } = auth(res);
  const userId = String(id);
  await rateLimit(res, "events", userId, 60, 60);
  const cursor = parseCursor(req.headers["last-event-id"] ?? req.query.lastEventId);

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-store, no-transform",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 2000\n\n");

  const timers: NodeJS.Timeout[] = [];
  const sent = new Set<string>();
  let pending: EventDoc[] | null = [];
  let lastOnline = "";
  let closed = false;

  const write = (event: string, data: unknown, eventId?: string) => {
    if (closed) return;
    res.write(`${eventId ? `id: ${eventId}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    // A reader that stopped consuming is cut off instead of buffering without bound.
    if (res.writableLength > 512 * 1024) res.destroy();
  };
  const send = (event: EventDoc) => {
    const eid = String(event._id);
    if (sent.has(eid)) return;
    sent.add(eid);
    if (sent.size > 1_000) sent.delete(sent.values().next().value as string);
    write("update", toWire(event), formatCursor(event.ts));
  };
  const cleanup = () => {
    closed = true;
    timers.forEach(clearTimeout);
    unsubscribe(subscriber);
  };
  const end = () => {
    if (closed) return;
    write("bye", {}, pending === null ? hubCursor() : undefined);
    cleanup();
    res.end();
  };
  const subscriber: Subscriber = {
    userId,
    sessionId,
    deliver: (event) => (pending ? pending.push(event) : send(event)),
    presence: (online) => {
      const next = online.join(",");
      if (next !== lastOnline) write("presence", { online });
      lastOnline = next;
    },
    close: end,
  };
  res.on("close", cleanup);
  req.on("error", cleanup);

  try {
    limitStreams(userId, 6);
    await subscribe(subscriber);
    if (closed) return unsubscribe(subscriber);

    const missed = cursor ? await missedEvents(userId, cursor) : null;
    // Without a full replay the browser must refetch what is on screen.
    write("ready", { resumed: missed !== null }, missed !== null && cursor ? formatCursor(cursor) : hubCursor());
    missed?.forEach(send);
    const buffered: EventDoc[] = pending ?? [];
    pending = null;
    buffered.forEach(send);

    await touchPresence(userId);
    subscriber.presence(await onlineUsers());

    timers.push(setInterval(() => write("ping", {}, hubCursor()), config.realtime.heartbeatMs));
    timers.push(setTimeout(end, config.realtime.lifetimeMs));
    if (closed) timers.forEach(clearTimeout);
  } catch (error) {
    console.error("event stream failed:", error instanceof Error ? error.message : error);
    cleanup();
    res.end();
  }
}
