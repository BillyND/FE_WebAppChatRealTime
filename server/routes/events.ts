import { Router } from "express";
import { auth, requireAuth } from "../auth/session.js";
import { rateLimit } from "../http/rate-limit.js";
import { currentPosition, formatCursor, missedEvents, parseCursor, toWire } from "../realtime/events.js";
import { onlineUsers, touchPresence } from "../realtime/hub.js";
import { streamEvents } from "../realtime/sse.js";

export const events = Router();
events.use(requireAuth);

events.get("/", streamEvents);

// Fallback for networks that break streaming: the browser asks now and then instead.
events.get("/poll", async (req, res) => {
  const userId = String(auth(res).userId);
  await rateLimit(res, "poll", userId, 30, 60);
  // Read the position before the query, so nothing written in between is skipped.
  const position = await currentPosition();
  const cursor = parseCursor(req.query.after);
  const missed = cursor ? await missedEvents(userId, cursor) : null;
  await touchPresence(userId);
  res.json({
    reset: missed === null,
    events: (missed ?? []).map(toWire),
    cursor: formatCursor(position),
    online: await onlineUsers(),
  });
});
