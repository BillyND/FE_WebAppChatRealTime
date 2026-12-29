import { waitUntil } from "@vercel/functions";
import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { fakeVerify, hashPassword, needsRehash, verifyPassword } from "../auth/password.js";
import { auth, createSession, destroySession, newToken, optionalAuth, requireAuth, sha256 } from "../auth/session.js";
import { config } from "../config.js";
import { database, type UserDoc } from "../db.js";
import { HttpError, badRequest, isDuplicate } from "../http/errors.js";
import { clientIp, rateLimit } from "../http/rate-limit.js";
import { email, parse, password } from "../http/validate.js";
import { notify } from "../realtime/events.js";
import { mailEnabled, sendMail } from "../services/mail.js";
import { me } from "../services/serialize.js";

export const authRoutes = Router();

const newUsername = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_]{1,15}$/, "Username must be 1 to 15 letters, numbers or underscores.");

authRoutes.post("/register", async (req, res) => {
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

authRoutes.post("/login", async (req, res) => {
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

const RESET_MINUTES = 30;

authRoutes.post("/forgot-password", async (req, res) => {
  if (!mailEnabled()) throw new HttpError(503, "MAIL_DISABLED", "Password reset by e-mail is not set up yet. Please contact the administrator.");
  await rateLimit(res, "forgot-ip", clientIp(req), 5, 3600);
  const input = parse(z.object({ email }), req.body);
  await rateLimit(res, "forgot-email", sha256(input.email), 3, 3600);

  const deliver = async () => {
    const { c } = await database();
    const user = await c.users.findOne({ email: input.email });
    if (!user) return;
    const token = newToken();
    await c.resets.deleteMany({ userId: user._id });
    await c.resets.insertOne({ _id: sha256(token), userId: user._id, expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) });
    // The token sits after "#", which browsers never send to a server or a log.
    await sendMail(
      user.email,
      "Reset your Social Connectify password",
      `Hi ${user.username},\n\nOpen this link to choose a new password (valid for ${RESET_MINUTES} minutes):\n${config.appUrl}/reset-password#token=${token}\n\nIf you did not ask for this, you can ignore this e-mail.`,
    );
  };
  // Sent after the answer, so response time is the same whether or not the account exists.
  waitUntil(deliver().catch((error) => console.error("reset mail failed:", error instanceof Error ? error.message : error)));
  res.json({ message: "If that e-mail has an account, a reset link is on its way." });
});

authRoutes.post("/reset-password", async (req, res) => {
  await rateLimit(res, "reset-ip", clientIp(req), 10, 3600);
  const input = parse(z.object({ token: z.string().min(20).max(100), password }), req.body);
  const { c } = await database();
  const reset = await c.resets.findOneAndDelete({ _id: sha256(input.token), expiresAt: { $gt: new Date() } });
  if (!reset) throw badRequest("This reset link is invalid or has expired.");
  await c.users.updateOne({ _id: reset.userId }, { $set: { passwordHash: await hashPassword(input.password) } });
  await c.sessions.deleteMany({ userId: reset.userId });
  await notify("session.revoked", { userId: String(reset.userId) }, [String(reset.userId)]);
  res.json({ message: "Password changed. Please sign in." });
});
