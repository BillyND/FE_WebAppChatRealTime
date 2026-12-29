// Copies the old app's data (database "social-dtb") into the new structure.
//
//   npm run migrate -- --dry-run     count what would happen, write nothing
//   npm run migrate                  copy
//
// Reads MONGODB_URI, MONGODB_DB (the target) and CLOUDINARY_* from the environment or .env.
// The old database is only ever read. Every record keeps its _id; records already copied are
// remembered in the "migrated" collection, so running again adds only what is new and never
// brings back something deleted in the new app. Output holds counts and ids, never content.
import { createHash } from "node:crypto";
import { MongoClient, ObjectId, type AnyBulkWriteOperation, type Db, type Document } from "mongodb";
import { config } from "./config.js";
import { closeDatabase, database, type CommentDoc, type ConversationDoc, type ImageDoc, type MessageDoc, type PostDoc, type UserDoc } from "./db.js";
import { COLORS } from "./routes/conversations.js";
import { uploadInline, type UploadKind } from "./services/cloudinary.js";

const dryRun = process.argv.includes("--dry-run");
const sourceName = process.env.LEGACY_DB || "social-dtb";
const DEFAULT_AVATAR = "cutechibighostcharacter";
/** The same default picture, which the old app copied into Cloudinary when someone saved their profile. */
const DEFAULT_AVATAR_SHA256 = process.env.LEGACY_DEFAULT_AVATAR_SHA256 || "6e13abdb8af2c3de23e0e6679f2adbd4f3e9b43e78780ce88217bd366f48f8e6";

// ---------------------------------------------------------------- report

const counts: Record<string, Record<string, number>> = {};
const skipped: Record<string, string[]> = {};
const count = (kind: string, what: string, by = 1) => {
  counts[kind] ??= {};
  counts[kind][what] = (counts[kind][what] ?? 0) + by;
};
const skip = (kind: string, reason: string, id: unknown) => {
  count(kind, "skipped");
  (skipped[`${kind}: ${reason}`] ??= []).push(String(id));
};
/** skip() for places that must hand back "nothing". */
const drop = (kind: string, reason: string, id: unknown) => {
  skip(kind, reason, id);
  return null;
};
const already = (kind: string) => {
  count(kind, "already copied");
  return null;
};
const note = (title: string, id: unknown) => (skipped[title] ??= []).push(String(id));

// ---------------------------------------------------------------- small readers for loose data

const text = (value: unknown) => (typeof value === "string" ? value : "");
const hex = (value: unknown) => {
  const id = value instanceof ObjectId ? value.toHexString() : text(value);
  return /^[a-f0-9]{24}$/i.test(id) ? id.toLowerCase() : null;
};
const list = (value: unknown) => (Array.isArray(value) ? value : []);
const when = (value: unknown, id: unknown) => {
  const date = value instanceof Date ? value : new Date(text(value) || NaN);
  if (!Number.isNaN(date.getTime())) return date;
  return id instanceof ObjectId ? id.getTimestamp() : new Date(0);
};
const isInline = (value: string) => value.startsWith("data:image/");
const isLink = (value: string) => /^https?:\/\/\S+$/i.test(value);

/** Only a definite "gone" drops a link; a network hiccup must not lose a picture. */
const checked = new Map<string, Promise<boolean>>();
function stillThere(url: string) {
  let result = checked.get(url);
  if (!result) {
    result = fetch(url, { method: "HEAD", signal: AbortSignal.timeout(10_000) }).then(
      (response) => response.status !== 404 && response.status !== 410,
      () => true,
    );
    checked.set(url, result);
  }
  return result;
}

async function sha256Of(url: string) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return null;
    return createHash("sha256").update(Buffer.from(await response.arrayBuffer())).digest("hex");
  } catch {
    return null;
  }
}

/** The file may be deleted later only if the old record's id really is that file, in this account. */
function ownedPublicId(url: string, cloudinaryId: unknown) {
  const id = text(cloudinaryId);
  const cloud = config.cloudinary.cloudName;
  return id && cloud && url.includes(`/${cloud}/`) && url.includes(`/${id}.`) ? id : null;
}

type Picture = { image: ImageDoc | null } | { failed: true };

async function picture(value: unknown, kind: UploadKind, owner: string, docId: string, extra: { cloudinaryId?: unknown; width?: number; height?: number } = {}): Promise<Picture> {
  const source = typeof value === "object" && value !== null ? (value as Document) : { url: value };
  const url = text(source.url).trim();
  const width = Math.round(Number(source.width ?? extra.width) || 0);
  const height = Math.round(Number(source.height ?? extra.height) || 0);
  if (isInline(url)) {
    count("pictures", dryRun ? "inline, would upload" : "inline, uploaded");
    if (dryRun) return { image: { publicId: null, url: "pending", width, height } };
    try {
      return { image: await uploadInline(kind, owner, `legacy-${docId}`, url) };
    } catch (error) {
      console.warn(`upload failed for ${kind} ${docId}:`, error instanceof Error ? error.message : error);
      count("pictures", "inline, uploaded", -1);
      return { failed: true };
    }
  }
  if (!url || url === "null" || url === "undefined") return { image: null };
  if (!isLink(url)) {
    note("pictures: unusable address, dropped", docId);
    return { image: null };
  }
  if (!(await stillThere(url))) {
    note("pictures: link is dead, dropped", docId);
    return { image: null };
  }
  count("pictures", "link kept");
  return { image: { publicId: ownedPublicId(url, extra.cloudinaryId), url, width, height } };
}

/** A few at a time: link checks and uploads are network calls. */
async function mapLimit<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await work(items[index]!);
      }
    }),
  );
  return results;
}

async function write<T extends Document>(db: Db, name: string, operations: AnyBulkWriteOperation<T>[]) {
  for (let i = 0; !dryRun && i < operations.length; i += 500) {
    await db.collection<T>(name).bulkWrite(operations.slice(i, i + 500), { ordered: false });
  }
}

// ---------------------------------------------------------------- migration

async function migrate(source: Db, target: Db) {
  const read = async (name: string) => (await source.collection(name).find().toArray()) as Document[];
  const oldUsers = await read("users");
  const oldPosts = await read("posts");
  const oldComments = await read("comments");
  const oldConversations = await read("conversations");
  const oldMessages = await read("messages");

  type Ledger = { _id: string };
  const done = new Set((await target.collection<Ledger>("migrated").find().toArray()).map((entry) => entry._id));
  const remember = async (keys: string[]) => {
    keys.forEach((key) => done.add(key));
    await write<Ledger>(target, "migrated", keys.map((key) => ({ updateOne: { filter: { _id: key }, update: { $setOnInsert: {} }, upsert: true } })));
  };

  // ---- users
  const existing = await target.collection<UserDoc>("users").find({}, { projection: { email: 1, avatar: 1 } }).toArray();
  const userIds = new Set(existing.map((user) => String(user._id)));
  const emails = new Map(existing.map((user) => [user.email, String(user._id)]));
  const newUsers: UserDoc[] = [];
  const avatarRetries: { id: ObjectId; image: ImageDoc }[] = [];
  const avatarDone: string[] = [];
  let admins = 0;
  // Addresses that some account already spells in lower case: that account gets the lower-case form.
  const spelledLower = new Set(oldUsers.map((old) => text(old.email).trim()).filter((email) => email && email === email.toLowerCase()));

  for (const old of oldUsers.sort((a, b) => when(a.createdAt, a._id).getTime() - when(b.createdAt, b._id).getTime())) {
    count("users", "read");
    const id = hex(old._id);
    if (old.isAdmin === true) admins++;
    if (!id) {
      skip("users", "broken id", old._id);
      continue;
    }
    const avatarSource = [old.avaUrl, old.avatar, old.profilePicture].map(text).find((v) => (isInline(v) || isLink(v)) && !v.includes(DEFAULT_AVATAR));
    const avatar = () => picture(avatarSource, "avatar", id, id, { cloudinaryId: old.cloudinaryId });

    if (done.has(`users:${id}`)) {
      count("users", "already copied");
      // A picture that failed to upload last time is tried again, unless the user has set one since.
      if (avatarSource && !done.has(`avatars:${id}`) && !existing.find((user) => String(user._id) === id)?.avatar) {
        const result = await avatar();
        if ("image" in result) {
          if (result.image) avatarRetries.push({ id: new ObjectId(id), image: result.image });
          avatarDone.push(`avatars:${id}`);
        }
      }
      continue;
    }
    const typed = text(old.email).trim();
    if (!typed) {
      skip("users", "no e-mail", id);
      continue;
    }
    let email = typed.toLowerCase();
    // Two addresses that differ only in letter case: one account keeps its own spelling.
    const taken = (candidate: string) => emails.has(candidate) && emails.get(candidate) !== id;
    if (taken(email) || (typed !== email && spelledLower.has(email))) {
      email = typed;
      note("users: e-mail differs from another only by letter case, spelling kept", id);
    }
    if (taken(email)) {
      skip("users", "e-mail already used by another account (delete that account and run again)", id);
      continue;
    }
    const password = text(old.password);
    if (!/^\$2[aby]\$/.test(password)) note("users: no usable password (use 'Forgot password')", id);
    const username = (text(old.username).trim() || text(old.displayName).trim() || `user_${id.slice(-6)}`).slice(0, 50);

    const result = await avatar();
    if ("image" in result) avatarDone.push(`avatars:${id}`);
    newUsers.push({
      _id: new ObjectId(id),
      email,
      username,
      usernameLower: username.toLowerCase(),
      passwordHash: /^\$2[aby]\$/.test(password) ? password : "",
      about: text(old.about).slice(0, 1000),
      avatar: "image" in result ? result.image : null,
      followerCount: 0,
      followingCount: 0,
      createdAt: when(old.createdAt, old._id),
    });
    emails.set(email, id);
    userIds.add(id);
    count("users", "to copy");
  }
  // isAdmin is written as false for everyone: any user could set it on themselves in the old app.
  await write<Document>(target, "users", newUsers.map((user) => ({ updateOne: { filter: { _id: user._id }, update: { $setOnInsert: { ...user, isAdmin: false } }, upsert: true } })));
  await write<Document>(target, "users", avatarRetries.map(({ id, image }) => ({ updateOne: { filter: { _id: id, avatar: null }, update: { $set: { avatar: image } } } })));
  await remember([...newUsers.map((user) => `users:${user._id}`), ...avatarDone]);

  // ---- copies of the old default picture are dropped, so those people get the new initial avatar.
  // Runs every time, which also cleans a database filled by an earlier run.
  const linked: { id: string; url: string }[] = dryRun
    ? oldUsers.flatMap((old) => (isLink(text(old.avaUrl)) && !text(old.avaUrl).includes(DEFAULT_AVATAR) ? [{ id: String(old._id), url: text(old.avaUrl) }] : []))
    : (await target.collection<UserDoc>("users").find({ "avatar.url": { $type: "string" } }, { projection: { avatar: 1 } }).toArray()).map((user) => ({ id: String(user._id), url: user.avatar!.url! }));
  const copies = (await mapLimit(linked, 6, async (user) => ((await sha256Of(user.url)) === DEFAULT_AVATAR_SHA256 ? user.id : null))).filter((id) => id !== null);
  count("pictures", "copies of the old default avatar, removed", copies.length);
  await write<Document>(target, "users", copies.map((id) => ({ updateOne: { filter: { _id: new ObjectId(id) }, update: { $set: { avatar: null } } } })));

  // ---- follows: both old lists are merged, so a follow recorded on one side only is kept
  const pairs = new Map<string, [string, string]>();
  for (const old of oldUsers) {
    const self = hex(old._id);
    if (!self) continue;
    const edges: [unknown, unknown][] = [...list(old.followings).map((v): [unknown, unknown] => [self, v]), ...list(old.followers).map((v): [unknown, unknown] => [v, self])];
    for (const [from, to] of edges) {
      const follower = hex(from);
      const following = hex(to);
      if (!follower || !following || follower === following || !userIds.has(follower) || !userIds.has(following)) {
        note("follows: entry that points nowhere, ignored (listed by user)", self);
        continue;
      }
      pairs.set(`${follower}:${following}`, [follower, following]);
    }
  }
  const newFollows = [...pairs].filter(([key]) => !done.has(`follows:${key}`));
  count("follows", "found", pairs.size);
  count("follows", "to copy", newFollows.length);
  await write<Document>(
    target,
    "follows",
    newFollows.map(([, [follower, following]]) => ({
      updateOne: {
        filter: { followerId: new ObjectId(follower), followingId: new ObjectId(following) },
        update: { $setOnInsert: { createdAt: new Date() } },
        upsert: true,
      },
    })),
  );
  await remember(newFollows.map(([key]) => `follows:${key}`));

  // ---- posts
  const postIds = new Set((await target.collection("posts").find({}, { projection: { _id: 1 } }).toArray()).map((post) => String(post._id)));
  const newPosts = (
    await mapLimit(oldPosts, 4, async (old): Promise<PostDoc | null> => {
      count("posts", "read");
      const id = hex(old._id);
      const author = hex(old.userId);
      if (!id) return drop("posts", "broken id", old._id);
      if (done.has(`posts:${id}`)) return already("posts");
      if (!author || !userIds.has(author)) return drop("posts", "author does not exist", id);
      const width = Number(old.aspectRatio) > 0 ? 1000 : 0;
      const result = await picture(old.imageUrl, "post", author, id, { cloudinaryId: old.cloudinaryId, width, height: width && Math.round(width / Number(old.aspectRatio)) });
      if ("failed" in result) return drop("posts", "picture upload failed, run again", id);
      const description = text(old.description);
      if (!description.trim() && !result.image) return drop("posts", "empty (no text, no picture)", id);
      const createdAt = when(old.createdAt, old._id);
      return { _id: new ObjectId(id), authorId: new ObjectId(author), description, image: result.image, likeCount: 0, commentCount: 0, createdAt, updatedAt: when(old.updatedAt, createdAt) };
    })
  ).filter((post) => post !== null);
  newPosts.forEach((post) => postIds.add(String(post._id)));
  count("posts", "to copy", newPosts.length);
  await write<Document>(target, "posts", newPosts.map((post) => ({ updateOne: { filter: { _id: post._id }, update: { $setOnInsert: post }, upsert: true } })));
  await remember(newPosts.map((post) => `posts:${post._id}`));

  // ---- likes
  const likes: { postId: string; userId: string; createdAt: Date }[] = [];
  for (const old of oldPosts) {
    const postId = hex(old._id);
    if (!postId || !postIds.has(postId)) continue;
    for (const liker of new Set(list(old.likerIds).map(hex))) {
      if (!liker || !userIds.has(liker)) {
        note("likes: by a user who does not exist, ignored (listed by post)", postId);
        continue;
      }
      count("likes", "found");
      if (!done.has(`likes:${postId}:${liker}`)) likes.push({ postId, userId: liker, createdAt: when(old.createdAt, old._id) });
    }
  }
  count("likes", "to copy", likes.length);
  await write<Document>(
    target,
    "likes",
    likes.map((like) => ({
      updateOne: { filter: { postId: new ObjectId(like.postId), userId: new ObjectId(like.userId) }, update: { $setOnInsert: { createdAt: like.createdAt } }, upsert: true },
    })),
  );
  await remember(likes.map((like) => `likes:${like.postId}:${like.userId}`));

  // ---- comments
  const newComments: CommentDoc[] = [];
  for (const old of oldComments) {
    count("comments", "read");
    const id = hex(old._id);
    const postId = hex(old.postId);
    const author = hex(old.ownerId);
    if (!id) skip("comments", "broken id", old._id);
    else if (done.has(`comments:${id}`)) count("comments", "already copied");
    else if (!postId || !postIds.has(postId)) skip("comments", "post does not exist", id);
    else if (!author || !userIds.has(author)) skip("comments", "author does not exist", id);
    else if (!text(old.content).trim()) skip("comments", "empty", id);
    else {
      const createdAt = when(old.createdAt, old._id);
      newComments.push({ _id: new ObjectId(id), postId: new ObjectId(postId), authorId: new ObjectId(author), clientId: `legacy-${id}`, content: text(old.content), createdAt, updatedAt: when(old.updatedAt, createdAt) });
    }
  }
  count("comments", "to copy", newComments.length);
  await write<Document>(target, "comments", newComments.map((comment) => ({ updateOne: { filter: { _id: comment._id }, update: { $setOnInsert: comment }, upsert: true } })));
  await remember(newComments.map((comment) => `comments:${comment._id}`));

  // ---- conversations and messages
  // The old app could create two conversations for the same two people; they become one.
  const messagesByConversation = new Map<string, Document[]>();
  for (const message of oldMessages) {
    const key = text(message.conversationId).toLowerCase();
    messagesByConversation.set(key, [...(messagesByConversation.get(key) ?? []), message]);
  }
  const groups = new Map<string, { members: [string, string]; conversations: Document[] }>();
  const placed = new Set<string>();
  for (const old of oldConversations) {
    count("conversations", "read");
    const id = hex(old._id);
    const members = [...new Set(list(old.members).map(hex))];
    if (!id || members.length !== 2 || !members.every((member) => member && userIds.has(member))) {
      skip("conversations", "does not have two existing members", id ?? old._id);
      continue;
    }
    placed.add(id);
    const [a, b] = (members as string[]).sort() as [string, string];
    const group = groups.get(`${a}:${b}`) ?? { members: [a, b], conversations: [] };
    group.conversations.push(old);
    groups.set(`${a}:${b}`, group);
  }
  for (const [conversationId, messages] of messagesByConversation) {
    if (placed.has(conversationId)) continue;
    for (const message of messages) {
      count("messages", "read");
      skip("messages", "conversation does not exist", message._id);
    }
  }

  const conversationsInTarget = target.collection<ConversationDoc>("conversations");
  const messagesInTarget = target.collection<MessageDoc>("messages");
  for (const [key, group] of groups) {
    const present = await conversationsInTarget.findOne({ key });
    const size = (conversation: Document) => messagesByConversation.get(String(conversation._id))?.length ?? 0;
    const primary = [...group.conversations].sort((x, y) => size(y) - size(x) || when(y.updatedAt, y._id).getTime() - when(x.updatedAt, x._id).getTime())[0]!;
    const conversationId = present?._id ?? new ObjectId(String(primary._id));
    if (group.conversations.length > 1) count("conversations", "duplicates merged", group.conversations.length - 1);

    const stored = present ? await messagesInTarget.find({ conversationId }, { projection: { seq: 1, clientId: 1, senderId: 1 } }).toArray() : [];
    const seqByClientId = new Map(stored.map((message) => [message.clientId, message.seq]));
    let seq = Math.max(present?.seq ?? 0, ...stored.map((message) => message.seq));

    const old = group.conversations
      .flatMap((conversation) => messagesByConversation.get(String(conversation._id)) ?? [])
      .sort((x, y) => when(x.createdAt, x._id).getTime() - when(y.createdAt, y._id).getTime() || String(x._id).localeCompare(String(y._id)));

    const prepared = await mapLimit(old, 4, async (message) => {
      count("messages", "read");
      const id = hex(message._id);
      const sender = hex(message.sender);
      if (!id) return drop("messages", "broken id", message._id);
      if (done.has(`messages:${id}`)) return already("messages");
      if (!sender || !group.members.includes(sender)) return drop("messages", "sender is not in the conversation", id);
      const result = await picture(message.img, "message", sender, id);
      if ("failed" in result) return drop("messages", "picture upload failed, run again", id);
      const body = text(message.text);
      if (!body.trim() && !result.image) return drop("messages", "empty (no text, no picture)", id);
      return { id, sender, body, image: result.image, createdAt: when(message.createdAt, message._id) };
    });

    const added: MessageDoc[] = prepared
      .filter((message) => message !== null)
      .map((message) => ({
        _id: new ObjectId(message.id),
        conversationId,
        seq: ++seq,
        senderId: new ObjectId(message.sender),
        clientId: `legacy-${message.id}`,
        text: message.body,
        image: message.image,
        createdAt: message.createdAt,
      }));
    added.forEach((message) => seqByClientId.set(message.clientId, message.seq));
    count("messages", "to copy", added.length);

    // What each person has read, from the old "users who read" list and "last message seen".
    const newest = [...group.conversations].sort((x, y) => when(y.updatedAt, y._id).getTime() - when(x.updatedAt, x._id).getTime())[0]!;
    const all = [...stored.map((m) => ({ seq: m.seq, sender: String(m.senderId) })), ...added.map((m) => ({ seq: m.seq, sender: String(m.senderId) }))];
    const read: Record<string, number> = {};
    for (const member of group.members) {
      const seen = group.conversations.map((c) => seqByClientId.get(`legacy-${text(c.messageRead?.[member])}`) ?? 0);
      const own = all.filter((m) => m.sender === member).map((m) => m.seq);
      const everything = list(newest.usersRead).map(String).includes(member) ? seq : 0;
      read[member] = Math.max(0, everything, ...seen, ...own);
    }

    const fresh = !group.conversations.every((c) => done.has(`conversations:${c._id}`));
    if (!fresh && !added.length) {
      count("conversations", "already copied", group.conversations.length);
      continue;
    }
    count("conversations", "to copy");
    if (dryRun) continue;

    if (added.length) {
      await write<Document>(target, "messages", added.map((message) => ({ updateOne: { filter: { _id: message._id }, update: { $setOnInsert: message }, upsert: true } })));
    }
    const last = await messagesInTarget.find({ conversationId }).sort({ seq: -1 }).limit(1).next();
    const color = group.conversations.map((c) => text(c.color)).find((c) => (COLORS as readonly string[]).includes(c)) ?? COLORS[0];
    const createdAt = when(primary.createdAt, primary._id);
    await conversationsInTarget.updateOne(
      { key },
      {
        $setOnInsert: { _id: conversationId, members: group.members.map((member) => new ObjectId(member)), color, createdAt },
        $max: {
          seq,
          activityAt: last?.createdAt ?? when(primary.updatedAt, createdAt),
          ...Object.fromEntries(group.members.map((member) => [`read.${member}`, read[member]!])),
        },
      },
      { upsert: true },
    );
    await conversationsInTarget.updateOne(
      { key },
      {
        $set: {
          lastMessage: last && { id: last._id, seq: last.seq, senderId: last.senderId, text: last.text.slice(0, 200), hasImage: Boolean(last.image), createdAt: last.createdAt },
        },
      },
    );
    await remember([...group.conversations.map((c) => `conversations:${c._id}`), ...added.map((m) => `messages:${m._id}`)]);
  }

  // ---- counters, always recounted from the records themselves
  if (!dryRun) {
    const tally = async (name: string, field: string) => {
      const rows = await target.collection(name).aggregate<{ _id: ObjectId; n: number }>([{ $group: { _id: `$${field}`, n: { $sum: 1 } } }]).toArray();
      return new Map(rows.map((row) => [String(row._id), row.n]));
    };
    const [likeCounts, commentCounts, followers, followings] = [await tally("likes", "postId"), await tally("comments", "postId"), await tally("follows", "followingId"), await tally("follows", "followerId")];
    await write<Document>(
      target,
      "posts",
      [...postIds].map((id) => ({ updateOne: { filter: { _id: new ObjectId(id) }, update: { $set: { likeCount: likeCounts.get(id) ?? 0, commentCount: commentCounts.get(id) ?? 0 } } } })),
    );
    await write<Document>(
      target,
      "users",
      [...userIds].map((id) => ({ updateOne: { filter: { _id: new ObjectId(id) }, update: { $set: { followerCount: followers.get(id) ?? 0, followingCount: followings.get(id) ?? 0 } } } })),
    );
  }

  return admins;
}

// ---------------------------------------------------------------- run

async function main() {
  if (!process.env.MONGODB_DB) throw new Error("Set MONGODB_DB to the database to copy into (for example connectify_preview).");
  if (config.mongoDb === sourceName) throw new Error("MONGODB_DB must not be the old database.");
  console.log(`Copy "${sourceName}" (read only) -> "${config.mongoDb}"${dryRun ? "   DRY RUN, nothing is written" : ""}`);

  const client = await new MongoClient(config.mongoUri, { appName: "social-connectify-migrate" }).connect();
  try {
    const source = client.db(sourceName);
    if (!(await source.collection("users").countDocuments({}, { limit: 1 }))) throw new Error(`No users found in "${sourceName}".`);
    // database() also creates the indexes of the new structure; a dry run must not.
    const target = dryRun ? client.db(config.mongoDb) : (await database()).db;
    const admins = await migrate(source, target);

    console.log("\nSummary");
    console.table(counts);
    console.log(`Accounts that had isAdmin=true in the old data: ${admins} (all copied as ordinary users)`);
    const notes = Object.entries(skipped);
    if (notes.length) {
      console.log("\nSkipped or changed (ids only):");
      for (const [title, ids] of notes) {
        const unique = [...new Set(ids)];
        console.log(`- ${title}: ${ids.length}\n  ${unique.join(" ")}`);
      }
    }
    console.log(dryRun ? "\nDry run finished. Nothing was written." : "\nDone.");
  } finally {
    await client.close();
    await closeDatabase();
  }
}

main().catch((error) => {
  // Database errors can quote the offending document, so only the kind of failure is printed.
  const detail = error?.code ? `database error ${error.code}` : error instanceof Error ? error.message : String(error);
  console.error("Migration failed:", detail);
  process.exit(1);
});
