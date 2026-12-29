// The event log that carries changes between function instances.
import { ObjectId, Timestamp, type ClientSession, type Filter } from "mongodb";
import { EVENT_TTL_SECONDS, database, type EventDoc } from "../db.js";

export type EventType =
  | "message.created"
  | "conversation.read"
  | "conversation.color"
  | "typing"
  | "post.updated"
  | "post.deleted"
  | "comment.created"
  | "comment.updated"
  | "comment.deleted"
  | "presence.join"
  | "session.revoked";

/** `to` is a list of user ids, or null for everyone. The database stamps the order (`ts`). */
export async function publish(type: EventType, data: Record<string, unknown>, to: string[] | null, session?: ClientSession) {
  const { c } = await database();
  await c.events.updateOne(
    { _id: new ObjectId() },
    { $setOnInsert: { to, type, data }, $currentDate: { ts: { $type: "timestamp" }, at: true } },
    { upsert: true, ...(session && { session }) },
  );
}

/** For follow-up notifications: the change itself is saved, so a failed notice must not fail the request. */
export async function notify(type: EventType, data: Record<string, unknown>, to: string[] | null = null) {
  try {
    await publish(type, data, to);
  } catch (error) {
    console.error("publish failed:", type, error instanceof Error ? error.message : error);
  }
}

export const formatCursor = (ts: Timestamp) => `${ts.t}-${ts.i}`;

export function parseCursor(value: unknown): Timestamp | null {
  const match = typeof value === "string" && /^(\d{1,10})-(\d{1,10})$/.exec(value);
  return match ? new Timestamp({ t: Number(match[1]), i: Number(match[2]) }) : null;
}

/** The database's current position: everything written from now on sorts after it. */
export async function currentPosition(): Promise<Timestamp> {
  const { db } = await database();
  const reply = await db.command({ ping: 1 });
  return (reply.operationTime as Timestamp | undefined) ?? new Timestamp({ t: Math.floor(Date.now() / 1000), i: 0 });
}

/**
 * Writes on different instances can become visible slightly out of order, so a replay starts a few
 * seconds before the cursor. Events carry an id and the browser drops the ones it already has.
 */
const OVERLAP_SECONDS = 10;
const REPLAY_LIMIT = 500;

export const toWire = (event: EventDoc) => ({ eid: String(event._id), type: event.type, ...event.data });

/** Events a user missed since `cursor`, or null when they can no longer all be replayed. */
export async function missedEvents(userId: string, cursor: Timestamp): Promise<EventDoc[] | null> {
  if (Date.now() / 1000 - cursor.t > EVENT_TTL_SECONDS - 60) return null;
  const { c } = await database();
  const filter: Filter<EventDoc> = {
    ts: { $gte: new Timestamp({ t: Math.max(0, cursor.t - OVERLAP_SECONDS), i: 0 }) },
    $or: [{ to: userId }, { to: null }],
  };
  const events = await c.events.find(filter).sort({ ts: 1 }).limit(REPLAY_LIMIT + 1).toArray();
  if (events.length > REPLAY_LIMIT) return null;
  const now = Date.now();
  return events.filter((event) => event.type !== "session.revoked" && !(event.type === "typing" && now - event.at.getTime() > 6_000));
}
