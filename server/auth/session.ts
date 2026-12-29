import { createHash, randomBytes } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import type { ObjectId } from "mongodb";
import { onVercel } from "../config.js";
import { database } from "../db.js";
import { unauthorized } from "../http/errors.js";

const DAY = 86_400_000;
const LIFETIME = 30 * DAY;
// __Host- cookies require HTTPS, which local development does not have.
const COOKIE = onVercel ? "__Host-sid" : "sid";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

function readCookie(req: Request) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === COOKIE) return value.join("=");
  }
  return "";
}

function setCookie(res: Response, value: string, maxAgeMs: number) {
  const attributes = [`${COOKIE}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
  if (onVercel) attributes.push("Secure");
  res.setHeader("Set-Cookie", attributes.join("; "));
}

export async function createSession(res: Response, userId: ObjectId) {
  const { c } = await database();
  const token = newToken();
  await c.sessions.insertOne({ _id: sha256(token), userId, createdAt: new Date(), expiresAt: new Date(Date.now() + LIFETIME) });
  setCookie(res, token, LIFETIME);
}

export async function destroySession(req: Request, res: Response) {
  const token = readCookie(req);
  if (token) {
    const { c } = await database();
    await c.sessions.deleteOne({ _id: sha256(token) });
  }
  setCookie(res, "", 0);
}

export interface Auth {
  userId: ObjectId;
  sessionId: string;
}

async function authenticate(req: Request, res: Response): Promise<Auth | null> {
  const token = readCookie(req);
  if (!token) return null;
  const { c } = await database();
  const sessionId = sha256(token);
  const session = await c.sessions.findOne({ _id: sessionId, expiresAt: { $gt: new Date() } });
  if (!session) return null;
  // Sliding expiry, written at most once a day.
  if (session.expiresAt.getTime() - Date.now() < LIFETIME - DAY) {
    await c.sessions.updateOne({ _id: sessionId }, { $set: { expiresAt: new Date(Date.now() + LIFETIME) } });
    setCookie(res, token, LIFETIME);
  }
  return { userId: session.userId, sessionId };
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const auth = await authenticate(req, res);
  if (!auth) throw unauthorized();
  res.locals.auth = auth;
  next();
};

/** For routes that answer signed-in and signed-out visitors alike. */
export const optionalAuth: RequestHandler = async (req, res, next) => {
  res.locals.auth = await authenticate(req, res);
  next();
};

export const auth = (res: Response) => res.locals.auth as Auth;
