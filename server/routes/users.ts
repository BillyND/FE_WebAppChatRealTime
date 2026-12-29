import { Router } from "express";
import type { Filter, ObjectId } from "mongodb";
import { z } from "zod";
import { auth, requireAuth } from "../auth/session.js";
import { database, type UserDoc } from "../db.js";
import { badRequest, isDuplicate, notFound } from "../http/errors.js";
import { rateLimit } from "../http/rate-limit.js";
import { imageRef, objectId, pageLimit, parse } from "../http/validate.js";
import { acceptUpload, deleteImage } from "../services/cloudinary.js";
import { listedUser, me } from "../services/serialize.js";

export const users = Router();
users.use(requireAuth);

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function followedAmong(viewer: ObjectId, ids: ObjectId[]) {
  const { c } = await database();
  const follows = await c.follows.find({ followerId: viewer, followingId: { $in: ids } }).toArray();
  return new Set(follows.map((follow) => String(follow.followingId)));
}

// Everyone except the viewer, newest first. `q` matches part of a name, or a whole e-mail address.
users.get("/", async (req, res) => {
  const viewer = auth(res).userId;
  const query = parse(z.object({ q: z.string().trim().max(100).default(""), cursor: z.string().optional(), limit: pageLimit(50, 20) }), req.query);
  if (query.q) await rateLimit(res, "search", String(viewer), 120, 60);
  const { c } = await database();
  const filter: Filter<UserDoc> = { _id: { $ne: viewer, ...(query.cursor && { $lt: objectId(query.cursor) }) } };
  if (query.q) {
    const q = query.q.toLowerCase();
    filter.$or = [{ usernameLower: { $regex: escapeRegex(q) } }, { email: q }];
  }
  const found = await c.users.find(filter).sort({ _id: -1 }).limit(query.limit + 1).toArray();
  const page = found.slice(0, query.limit);
  const followed = await followedAmong(viewer, page.map((user) => user._id));
  res.json({
    items: page.map((user) => listedUser(user, followed.has(String(user._id)))),
    nextCursor: found.length > query.limit ? String(page.at(-1)!._id) : null,
  });
});

users.get("/:id", async (req, res) => {
  const viewer = auth(res).userId;
  const id = objectId(req.params.id, "User");
  const { c } = await database();
  const user = await c.users.findOne({ _id: id });
  if (!user) throw notFound("User");
  const followed = await followedAmong(viewer, [id]);
  res.json({
    user: {
      ...listedUser(user, followed.has(String(id))),
      createdAt: user.createdAt,
      // Only its owner ever receives an e-mail address.
      ...(viewer.equals(id) && { email: user.email }),
    },
  });
});

async function setFollow(viewer: ObjectId, targetParam: unknown, follow: boolean) {
  const target = objectId(targetParam, "User");
  if (viewer.equals(target)) throw badRequest("You can't follow yourself.");
  const { c } = await database();
  if (!(await c.users.countDocuments({ _id: target }, { limit: 1 }))) throw notFound("User");

  // The counters move only when the follow record really changed, so double clicks cannot skew them.
  let changed: boolean;
  if (follow) {
    changed = await c.follows.insertOne({ followerId: viewer, followingId: target, createdAt: new Date() }).then(
      () => true,
      (error) => {
        if (isDuplicate(error)) return false;
        throw error;
      },
    );
  } else {
    changed = (await c.follows.deleteOne({ followerId: viewer, followingId: target })).deletedCount === 1;
  }
  if (changed) {
    const step = follow ? 1 : -1;
    await Promise.all([
      c.users.updateOne({ _id: target }, { $inc: { followerCount: step } }),
      c.users.updateOne({ _id: viewer }, { $inc: { followingCount: step } }),
    ]);
  }
  const user = await c.users.findOne({ _id: target }, { projection: { followerCount: 1 } });
  return { isFollowing: follow, followerCount: user?.followerCount ?? 0 };
}

users.put("/:id/follow", async (req, res) => {
  await rateLimit(res, "follow", String(auth(res).userId), 60, 60);
  res.json(await setFollow(auth(res).userId, req.params.id, true));
});
users.delete("/:id/follow", async (req, res) => {
  await rateLimit(res, "follow", String(auth(res).userId), 60, 60);
  res.json(await setFollow(auth(res).userId, req.params.id, false));
});

export const profile = Router();
profile.use(requireAuth);

const profileInput = z.object({
  username: z.string().trim().min(1, "Username is required.").max(50).regex(/^[^\p{Cc}]+$/u),
  about: z.string().trim().max(1000),
  avatar: imageRef.optional(),
});

profile.patch("/", async (req, res) => {
  const { userId } = auth(res);
  await rateLimit(res, "profile", String(userId), 20, 600);
  const input = parse(profileInput, req.body);
  const avatar = input.avatar && acceptUpload("avatar", String(userId), input.avatar);
  const { c } = await database();
  const before = await c.users.findOneAndUpdate(
    { _id: userId },
    { $set: { username: input.username, usernameLower: input.username.toLowerCase(), about: input.about, ...(avatar && { avatar }) } },
    { returnDocument: "before" },
  );
  if (!before) throw notFound("User");
  if (avatar && before.avatar?.publicId !== avatar.publicId) await deleteImage(before.avatar);
  const user = await c.users.findOne({ _id: userId });
  res.json({ message: "Profile updated", user: me(user!) });
});
