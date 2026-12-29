import { database } from "./db.js";

export type Status = "pass" | "warn" | "fail";

export interface DatabaseCheck {
  time: string;
  ms: number;
  /** Did the database answer, and how fast. */
  response: Status;
  /** Is the health record recent, that is, can we still write. */
  write: Status;
  writes?: number;
  writtenAt?: string;
}

const SLOW = 1_000;
/** The first connection of a new instance gets longer, so a cold start is not reported as down. */
const FIRST_CONNECT = 5_000;
const ANSWER = 2_000;
/** A result is reused for this long: a burst of calls asks the database once. */
const KEEP = 5_000;
const WRITE_EVERY = 30_000;

class Late extends Error {}

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Late("database did not answer in time")), Math.max(0, ms))));
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const fresh = (doc: { t: Date } | null, now: number) => doc !== null && now - doc.t.getTime() < WRITE_EVERY;

/** Reads the single health record, rewrites it when older than WRITE_EVERY. Never throws. */
async function inspect(): Promise<DatabaseCheck> {
  const time = new Date().toISOString();
  let started = Date.now();
  let doc: { t: Date; n: number } | null = null;
  let response: Status = "fail";
  let write: Status = "fail";
  try {
    const { c } = await within(database(), FIRST_CONNECT);
    started = Date.now();
    const deadline = started + ANSWER;
    const read = () => within(c.health.findOne({ _id: "web" }), deadline - Date.now());
    doc = await read();
    response = "pass";
    const now = Date.now();
    if (!fresh(doc, now)) {
      // The age condition is part of the write, so concurrent instances write once; losers hit the duplicate _id.
      await within(
        c.health.updateOne({ _id: "web", t: { $lte: new Date(now - WRITE_EVERY) } }, { $set: { t: new Date(now) }, $inc: { n: 1 } }, { upsert: true }),
        deadline - now,
      ).catch((error: { code?: number }) => {
        if (error.code !== 11000) throw error;
      });
      doc = await read();
      if (!fresh(doc, now)) throw new Error("health record was written but not read back");
    }
    write = "pass";
  } catch (error) {
    if (error instanceof Late) response = "fail";
    console.error("health check failed:", error instanceof Error ? error.message : error);
  }
  const ms = Date.now() - started;
  if (response === "pass" && ms >= SLOW) response = "warn";
  return { time, ms, response, write, ...(doc && { writes: doc.n, writtenAt: doc.t.toISOString() }) };
}

let shared: { result: Promise<DatabaseCheck>; until: number } | undefined;

export function checkDatabase() {
  if (!shared || Date.now() >= shared.until) {
    const entry = { result: inspect(), until: Infinity };
    void entry.result.then(() => (entry.until = Date.now() + KEEP));
    shared = entry;
  }
  return shared.result;
}

const RANK: Record<Status, number> = { pass: 0, warn: 1, fail: 2 };
const STARTED = Date.now() - process.uptime() * 1000;

/** IETF draft "Health Check Response Format for HTTP APIs". */
export async function healthReport(version: string) {
  const db = await checkDatabase();
  const status = RANK[db.response] >= RANK[db.write] ? db.response : db.write;
  const commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.COMMIT_SHA || null;
  return {
    status,
    version,
    ...(commit && { releaseId: commit }),
    ...(status !== "pass" && { output: `The database check reports ${status}.` }),
    checks: {
      "database:responseTime": [{ componentType: "datastore", observedValue: db.ms, observedUnit: "ms", status: db.response, time: db.time }],
      "database:lastWrite": [
        {
          componentType: "datastore",
          ...(db.writes !== undefined && { observedValue: db.writes }),
          observedUnit: "writes",
          status: db.write,
          ...(db.writtenAt && { time: db.writtenAt }),
        },
      ],
    },
    commit,
    commitSource: commit ? "env" : "unknown",
    builtAt: process.env.BUILT_AT || null,
    startedAt: new Date(STARTED).toISOString(),
    uptime: Math.floor((Date.now() - STARTED) / 1000),
  };
}
