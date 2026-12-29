// Sign-in through Clerk: check the token the browser got from Clerk, then find or create our account.
import { createClerkClient, verifyToken, type User } from "@clerk/backend";
import { ObjectId } from "mongodb";
import { config } from "../config.js";
import { database, type UserDoc } from "../db.js";
import { HttpError, isDuplicate } from "../http/errors.js";

export interface ClerkIdentity {
  clerkId: string;
  clerkSessionId: string;
}

const options = () => {
  const { secretKey, apiUrl } = config.clerk;
  if (!secretKey) throw new HttpError(503, "SIGN_IN_NOT_CONFIGURED", "Sign-in is not set up yet: CLERK_SECRET_KEY is missing.");
  return { secretKey, ...(apiUrl && { apiUrl }) };
};

/** Throws 401 unless the token is signed by our Clerk instance, current, and issued to this site. */
export async function readClerkToken(token: string, origins: string[]): Promise<ClerkIdentity> {
  const settings = options();
  try {
    const claims = await verifyToken(token, { ...settings, authorizedParties: origins });
    if (!claims.sub || !claims.sid) throw new Error("not a session token");
    return { clerkId: claims.sub, clerkSessionId: claims.sid };
  } catch (error) {
    console.warn("clerk token refused:", (error as { reason?: string }).reason ?? (error instanceof Error ? error.message : error));
    throw new HttpError(401, "UNAUTHORIZED", "Your sign-in has expired. Please sign in again.");
  }
}

const api = () => createClerkClient(options()).users;

/** null when Clerk no longer knows the user. */
async function clerkUser(id: string): Promise<User | null> {
  try {
    return await api().getUser(id);
  } catch (error) {
    if ((error as { status?: number }).status === 404) return null;
    console.error("clerk user lookup failed:", (error as { status?: number }).status ?? error);
    throw new HttpError(503, "SIGN_IN_UNAVAILABLE", "The sign-in service is not reachable. Please try again.");
  }
}

/** Only addresses Clerk has proven the person owns, the primary one first. */
function verifiedEmails(user: User) {
  const verified = user.emailAddresses.filter((address) => address.verification?.status === "verified");
  verified.sort((a) => (a.id === user.primaryEmailAddressId ? -1 : 0));
  return [...new Set(verified.map((address) => address.emailAddress.trim().toLowerCase()))];
}

async function freeUsername(wanted: string) {
  const { c } = await database();
  const base = wanted.replace(/[^\p{L}\p{N}_ ]/gu, "").replace(/\s+/g, " ").trim().slice(0, 24) || "user";
  for (let attempt = 0; attempt < 50; attempt++) {
    const name = attempt === 0 ? base : `${base}${attempt < 10 ? attempt + 1 : Math.floor(Math.random() * 100_000)}`;
    if (!(await c.users.countDocuments({ usernameLower: name.toLowerCase() }, { limit: 1 }))) return name;
  }
  return `user${new ObjectId().toHexString().slice(-8)}`;
}

/**
 * The old account with this address, if it may be taken over. Older data can hold the same address
 * in different letter case; the lower-case spelling wins.
 */
async function accountFor(email: string) {
  const { c } = await database();
  const exact = await c.users.findOne({ email });
  if (exact) return exact;
  return c.users.findOne({ email }, { collation: { locale: "en", strength: 2 }, sort: { createdAt: 1 } });
}

export async function accountForClerk(clerkId: string): Promise<UserDoc> {
  const { c } = await database();
  const linked = await c.users.findOne({ clerkId });
  if (linked) return linked;

  const person = await clerkUser(clerkId);
  if (!person) throw new HttpError(401, "UNAUTHORIZED", "This sign-in no longer exists.");
  const emails = verifiedEmails(person);
  // Without a proven address anyone could claim an old account by typing its owner's e-mail.
  if (!emails.length) throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Verify your e-mail address first, then sign in again.");

  for (const email of emails) {
    const account = await accountFor(email);
    if (!account) continue;
    // Another tab of the same person got here first.
    if (account.clerkId === clerkId) return account;
    // The address was linked before. Only take it over if that sign-in has since been removed.
    if (account.clerkId && (await clerkUser(account.clerkId))) {
      throw new HttpError(409, "EMAIL_LINKED_ELSEWHERE", "This e-mail already belongs to another sign-in.");
    }
    const taken = await c.users.findOneAndUpdate(
      { _id: account._id, clerkId: account.clerkId ?? { $exists: false } },
      { $set: { clerkId } },
      { returnDocument: "after" },
    );
    return taken ?? accountForClerk(clerkId);
  }

  const name = person.username || [person.firstName, person.lastName].filter(Boolean).join(" ") || emails[0]!.split("@")[0]!;
  const username = await freeUsername(name);
  const account: UserDoc = {
    _id: new ObjectId(),
    clerkId,
    email: emails[0]!,
    username,
    usernameLower: username.toLowerCase(),
    passwordHash: "",
    about: "I'm a new user",
    avatar: person.hasImage && person.imageUrl ? { publicId: null, url: person.imageUrl, width: 0, height: 0 } : null,
    followerCount: 0,
    followingCount: 0,
    createdAt: new Date(),
  };
  try {
    await c.users.insertOne(account);
  } catch (error) {
    // Two tabs signing in for the first time at once: the other one created it.
    if (isDuplicate(error)) return accountForClerk(clerkId);
    throw error;
  }
  return account;
}
