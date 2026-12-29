import { Router, type RequestHandler } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { fakeVerify, hashPassword, needsRehash, verifyPassword } from "../auth/password.js";
import { accountForClerk, readClerkToken } from "../auth/clerk.js";
import { auth, createSession, currentSession, destroySession, extendClerkSession, optionalAuth, requireAuth, sha256 } from "../auth/session.js";
import { config } from "../config.js";
import { database, type UserDoc } from "../db.js";
import { HttpError, isDuplicate, notFound } from "../http/errors.js";
import { clientIp, rateLimit } from "../http/rate-limit.js";
import { siteOrigins } from "../http/security.js";
import { email, parse, password } from "../http/validate.js";
import { notify } from "../realtime/events.js";
import { me } from "../services/serialize.js";

export const authRoutes = Router();

const newUsername = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_]{1,15}$/, "Username must be 1 to 15 letters, numbers or underscores.");

/** The built-in e-mail and password form is switched off while Clerk handles sign-in. */
const passwordFormOnly: RequestHandler = (_req, _res, next) => {
  if (config.authProvider !== "password") throw notFound("Route");
  next();
};

authRoutes.post("/register", passwordFormOnly, async (req, res) => {
  await rateLimit(res, "register", clientIp(req), 20, 3600);
  const input = parse(z.object({ email, username: newUsername, password }), req.body);
  const { c } = await database();
  try {
    await c.users.insertOne({
      _id: new ObjectId(),
      email: input.email,
      username: input.username,
      usernameLower: input.username.toLowerCase(),
      passwordHash: await hashPassword(input.password),
      about: "I'm a new user",
      avatar: null,
      followerCount: 0,
      followingCount: 0,
      createdAt: new Date(),
    });
  } catch (error) {
    if (isDuplicate(error)) throw new HttpError(409, "ACCOUNT_EXISTS", "Account already exists!");
    throw error;
  }
  res.status(201).json({ message: "Registration successful!" });
});

authRoutes.post("/login", passwordFormOnly, async (req, res) => {
  const ip = clientIp(req);
  await rateLimit(res, "login-ip", ip, 50, 900);
  const input = parse(z.object({ email, password: z.string().min(1).max(128) }), req.body);
  // A few old accounts differ from each other only in letter case, so the address as typed counts too.
  const typed = String(req.body.email).trim();
  await rateLimit(res, "login-account", `${sha256(input.email)}:${ip}`, 10, 900);
  await rateLimit(res, "login-email", sha256(input.email), 50, 900);

  const { c } = await database();
  // The old app lower-cased only the first letter, so that spelling is accepted as well.
  const spellings = [...new Set([input.email, typed, typed.charAt(0).toLowerCase() + typed.slice(1)])];
  const candidates = await c.users.find({ email: { $in: spellings } }).limit(3).toArray();
  let user: UserDoc | undefined;
  // The old app trimmed passwords in the form, so migrated accounts are checked with the trimmed text as well.
  for (const candidate of candidates) {
    const attempts = needsRehash(candidate.passwordHash) ? [...new Set([input.password, input.password.trim()])] : [input.password];
    for (const attempt of attempts) {
      if (await verifyPassword(attempt, candidate.passwordHash)) {
        user = candidate;
        if (needsRehash(candidate.passwordHash)) {
          await c.users.updateOne({ _id: candidate._id }, { $set: { passwordHash: await hashPassword(input.password) } });
        }
        break;
      }
    }
    if (user) break;
  }
  if (!candidates.length) await fakeVerify(input.password);
  // One message for both cases, so the form does not reveal who has an account.
  if (!user) throw new HttpError(401, "BAD_CREDENTIALS", "Incorrect email or password!");

  await createSession(res, user._id);
  res.json({ message: "Login successful!", user: me(user) });
});

authRoutes.post("/logout", requireAuth, async (req, res) => {
  const { sessionId, userId } = auth(res);
  await destroySession(req, res);
  await notify("session.revoked", { sessionId }, [String(userId)]);
  res.json({ message: "Logout successfully" });
});

// Not being signed in is a normal answer here, not an error.
authRoutes.get("/me", optionalAuth, async (_req, res) => {
  const current = auth(res);
  const { c } = await database();
  const user = current && (await c.users.findOne({ _id: current.userId }));
  res.json({ user: user ? me(user) : null });
});

// The browser brings the token Clerk gave it; it gets our own session cookie, which every other
// route and the live stream use. Called again every couple of minutes to renew it.
authRoutes.post("/clerk", async (req, res) => {
  if (config.authProvider !== "clerk") throw notFound("Route");
  await rateLimit(res, "clerk", clientIp(req), 300, 600);
  const { token } = parse(z.object({ token: z.string().min(20).max(8000) }), req.body);
  const identity = await readClerkToken(token, siteOrigins(req));
  const { c } = await database();

  const current = await currentSession(req);
  if (current?.clerkSessionId === identity.clerkSessionId) {
    const user = await c.users.findOne({ _id: current.userId, clerkId: identity.clerkId });
    if (user) {
      await extendClerkSession(res, current);
      return void res.json({ user: me(user) });
    }
  }

  const user = await accountForClerk(identity.clerkId);
  // Someone else's (or an older) session in this browser ends here, along with its live streams.
  if (current) {
    await c.sessions.deleteOne({ _id: current._id });
    await notify("session.revoked", { sessionId: current._id }, [String(current.userId)]);
  }
  await createSession(res, user._id, identity.clerkSessionId);
  res.json({ user: me(user) });
});
