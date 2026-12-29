import type { Request, Response } from "express";
import { config, onVercel } from "../config.js";
import { database } from "../db.js";
import { HttpError, isDuplicate } from "./errors.js";

/** Vercel sets x-real-ip itself; elsewhere headers can be forged, so the socket address is used. */
export function clientIp(req: Request) {
  const forwarded = onVercel ? req.headers["x-real-ip"] : undefined;
  return (typeof forwarded === "string" && forwarded) || req.socket.remoteAddress || "unknown";
}

/**
 * Fixed window counter kept in the database, because function instances share no memory.
 * Throws 429 once `key` has been used more than `max` times in the window.
 */
export async function rateLimit(res: Response, bucket: string, key: string, max: number, windowSeconds: number) {
  const { c } = await database();
  const window = Math.floor(Date.now() / (windowSeconds * 1000));
  const end = (window + 1) * windowSeconds * 1000;
  const increment = () =>
    c.rates.findOneAndUpdate(
      { _id: `${bucket}:${key}:${window}` },
      { $inc: { n: 1 }, $setOnInsert: { expiresAt: new Date(end) } },
      { upsert: true, returnDocument: "after" },
    );
  // Two first hits at the same moment can both try to insert; the second attempt then updates.
  const doc = await increment().catch((error) => {
    if (isDuplicate(error)) return increment();
    throw error;
  });
  if (doc && doc.n > max * config.rateFactor) {
    res.setHeader("Retry-After", String(Math.ceil((end - Date.now()) / 1000)));
    throw new HttpError(429, "RATE_LIMITED", "Too many attempts. Please try again later.");
  }
}
