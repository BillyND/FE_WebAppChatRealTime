import { Router } from "express";
import { ObjectId, type Filter } from "mongodb";
import { z } from "zod";
import { auth, requireAuth } from "../auth/session.js";
import { database, type PostDoc } from "../db.js";
import { badRequest, forbidden, isDuplicate, notFound } from "../http/errors.js";
import { rateLimit } from "../http/rate-limit.js";
import { clientId, imageRef, objectId, pageLimit, parse } from "../http/validate.js";
import { notify } from "../realtime/events.js";
import { acceptUpload, deleteImage } from "../services/cloudinary.js";
import * as view from "../services/serialize.js";

export const posts = Router();
posts.use(requireAuth);

async function authorsOf(ids: ObjectId[]) {
  const { c } = await database();
  const users = await c.users.find({ _id: { $in: ids } }, { projection: view.USER_CARD }).toArray();
  return new Map(users.map((user) => [String(user._id), user]));
}

async function present(docs: PostDoc[], viewer: ObjectId) {
  const { c } = await database();
  const [authors, likes] = await Promise.all([
    authorsOf(docs.map((doc) => doc.authorId)),
    c.likes.find({ postId: { $in: docs.map((doc) => doc._id) }, userId: viewer }).toArray(),
  ]);
  const liked = new Set(likes.map((like) => String(like.postId)));
  return docs.map((doc) => view.post(doc, authors.get(String(doc.authorId)), liked.has(String(doc._id))));
}

const encodeCursor = (doc: PostDoc) => `${doc.createdAt.getTime()}_${doc._id}`;

function afterCursor(cursor: string): Filter<PostDoc> {
  const match = /^(\d{1,15})_([a-f0-9]{24})$/.exec(cursor);
  if (!match) throw badRequest("Invalid cursor.");
  const createdAt = new Date(Number(match[1]));
  return { $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: new ObjectId(match[2]) } }] };
}

posts.get("/", async (req, res) => {
  const query = parse(z.object({ authorId: z.string().optional(), cursor: z.string().optional(), limit: pageLimit(30, 10) }), req.query);
  const { c } = await database();
  const filter: Filter<PostDoc> = {
    ...(query.authorId && { authorId: objectId(query.authorId, "User") }),
    ...(query.cursor && afterCursor(query.cursor)),
  };
  const found = await c.posts.find(filter).sort({ createdAt: -1, _id: -1 }).limit(query.limit + 1).toArray();
  const page = found.slice(0, query.limit);
  res.json({ items: await present(page, auth(res).userId), nextCursor: found.length > query.limit ? encodeCursor(page.at(-1)!) : null });
});

async function findPost(id: unknown) {
  const { c } = await database();
  const post = await c.posts.findOne({ _id: objectId(id, "Post") });
  if (!post) throw notFound("Post");
  return post;
}

posts.get("/:id", async (req, res) => {
  const [post] = await present([await findPost(req.params.id)], auth(res).userId);
  res.json({ post });
});

const description = z.string().trim().max(8000);

posts.post("/", async (req, res) => {
  const { userId } = auth(res);
  await rateLimit(res, "post", String(userId), 30, 600);
  const input = parse(z.object({ description: description.default(""), image: imageRef.optional() }), req.body);
  if (!input.description && !input.image) throw badRequest("Write something or add an image.");
  const image = input.image ? acceptUpload("post", String(userId), input.image) : null;
  const { c } = await database();
  const now = new Date();
  const doc: PostDoc = { _id: new ObjectId(), authorId: userId, description: input.description, image, likeCount: 0, commentCount: 0, createdAt: now, updatedAt: now };
  await c.posts.insertOne(doc);
  const [post] = await present([doc], userId);
  res.status(201).json({ message: "Create post success!", post });
});

/** Loads a post and refuses anyone but its author. */
async function ownPost(id: unknown, userId: ObjectId) {
  const post = await findPost(id);
  if (!post.authorId.equals(userId)) throw forbidden();
  return post;
}

posts.patch("/:id", async (req, res) => {
  const { userId } = auth(res);
  await rateLimit(res, "post", String(userId), 30, 600);
  const before = await ownPost(req.params.id, userId);
  // image: absent keeps the current one, null removes it.
  const input = parse(z.object({ description, image: imageRef.nullable().optional() }), req.body);
  const image = input.image === undefined ? before.image : input.image && acceptUpload("post", String(userId), input.image);
  if (!input.description && !image) throw badRequest("Write something or add an image.");
  const { c } = await database();
  const after = await c.posts.findOneAndUpdate(
    { _id: before._id, authorId: userId },
    { $set: { description: input.description, image, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!after) throw notFound("Post");
  if (before.image && before.image.publicId !== image?.publicId) await deleteImage(before.image);
  await notify("post.updated", { postId: String(after._id), description: after.description, image: view.image(after.image) });
  const [post] = await present([after], userId);
  res.json({ message: "Post has been updated", post });
});

posts.delete("/:id", async (req, res) => {
  const post = await ownPost(req.params.id, auth(res).userId);
  const { c } = await database();
  await c.posts.deleteOne({ _id: post._id, authorId: post.authorId });
  await Promise.all([c.comments.deleteMany({ postId: post._id }), c.likes.deleteMany({ postId: post._id }), deleteImage(post.image)]);
  await notify("post.deleted", { postId: String(post._id) });
  res.json({ message: "Delete post successfully" });
});

// PUT likes, DELETE unlikes. Both are safe to repeat, and the count follows the like records.
async function setLike(postParam: unknown, userId: ObjectId, liked: boolean) {
  const post = await findPost(postParam);
  const { c } = await database();
  let changed: boolean;
  if (liked) {
    changed = await c.likes.insertOne({ postId: post._id, userId, createdAt: new Date() }).then(
      () => true,
      (error) => {
        if (isDuplicate(error)) return false;
        throw error;
      },
    );
  } else {
    changed = (await c.likes.deleteOne({ postId: post._id, userId })).deletedCount === 1;
  }
  if (!changed) return { liked, likeCount: post.likeCount };
  const updated = await c.posts.findOneAndUpdate({ _id: post._id }, { $inc: { likeCount: liked ? 1 : -1 } }, { returnDocument: "after" });
  const likeCount = updated?.likeCount ?? 0;
  await notify("post.updated", { postId: String(post._id), likeCount, actorId: String(userId), liked });
  return { liked, likeCount };
}

for (const [method, liked] of [["put", true], ["delete", false]] as const) {
  posts[method]("/:id/like", async (req, res) => {
    const { userId } = auth(res);
    await rateLimit(res, "like", String(userId), 120, 60);
    res.json(await setLike(req.params.id, userId, liked));
  });
}

// The newest comments first page, returned oldest to newest; `before` pages back in time.
posts.get("/:id/comments", async (req, res) => {
  const post = await findPost(req.params.id);
  const query = parse(z.object({ before: z.string().optional(), limit: pageLimit(50, 30) }), req.query);
  const { c } = await database();
  const found = await c.comments
    .find({ postId: post._id, ...(query.before && { _id: { $lt: objectId(query.before) } }) })
    .sort({ _id: -1 })
    .limit(query.limit + 1)
    .toArray();
  const page = found.slice(0, query.limit).reverse();
  const authors = await authorsOf(page.map((doc) => doc.authorId));
  res.json({
    items: page.map((doc) => view.comment(doc, authors.get(String(doc.authorId)))),
    nextBefore: found.length > query.limit ? String(page[0]!._id) : null,
    commentCount: post.commentCount,
  });
});

const content = z.string().trim().min(1, "Comment is empty.").max(8000);

posts.post("/:id/comments", async (req, res) => {
  const { userId } = auth(res);
  await rateLimit(res, "comment", String(userId), 30, 60);
  const post = await findPost(req.params.id);
  const input = parse(z.object({ content, clientId }), req.body);
  const { c } = await database();
  const now = new Date();
  const doc = { _id: new ObjectId(), postId: post._id, authorId: userId, clientId: input.clientId, content: input.content, createdAt: now, updatedAt: now };
  try {
    await c.comments.insertOne(doc);
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    const existing = await c.comments.findOne({ authorId: userId, clientId: input.clientId, postId: post._id });
    if (!existing) throw badRequest("This comment was already sent.");
    const authors = await authorsOf([userId]);
    return void res.json({ comment: view.comment(existing, authors.get(String(userId))), commentCount: post.commentCount });
  }
  const updated = await c.posts.findOneAndUpdate({ _id: post._id }, { $inc: { commentCount: 1 } }, { returnDocument: "after" });
  const authors = await authorsOf([userId]);
  const comment = view.comment(doc, authors.get(String(userId)));
  const commentCount = updated?.commentCount ?? 0;
  await notify("comment.created", { postId: String(post._id), comment, commentCount });
  res.status(201).json({ comment, commentCount });
});

export const comments = Router();
comments.use(requireAuth);

async function ownComment(id: unknown, userId: ObjectId) {
  const { c } = await database();
  const comment = await c.comments.findOne({ _id: objectId(id, "Comment") });
  if (!comment) throw notFound("Comment");
  if (!comment.authorId.equals(userId)) throw forbidden();
  return comment;
}

comments.patch("/:id", async (req, res) => {
  const { userId } = auth(res);
  await rateLimit(res, "comment", String(userId), 30, 60);
  const existing = await ownComment(req.params.id, userId);
  const input = parse(z.object({ content }), req.body);
  const { c } = await database();
  await c.comments.updateOne({ _id: existing._id, authorId: userId }, { $set: { content: input.content, updatedAt: new Date() } });
  const authors = await authorsOf([userId]);
  const comment = view.comment({ ...existing, content: input.content }, authors.get(String(userId)));
  await notify("comment.updated", { postId: comment.postId, comment });
  res.json({ message: "Update comment successfully", comment });
});

comments.delete("/:id", async (req, res) => {
  const existing = await ownComment(req.params.id, auth(res).userId);
  const { c } = await database();
  const { deletedCount } = await c.comments.deleteOne({ _id: existing._id });
  const post = deletedCount
    ? await c.posts.findOneAndUpdate({ _id: existing.postId }, { $inc: { commentCount: -1 } }, { returnDocument: "after" })
    : await c.posts.findOne({ _id: existing.postId });
  const commentCount = post?.commentCount ?? 0;
  await notify("comment.deleted", { postId: String(existing.postId), commentId: String(existing._id), commentCount });
  res.json({ message: "Delete comment successfully", commentCount });
});
