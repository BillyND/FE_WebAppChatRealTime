import { Router } from "express";
import { ObjectId, type ClientSession, type Filter } from "mongodb";
import { z } from "zod";
import { auth, requireAuth } from "../auth/session.js";
import { database, type ConversationDoc, type MessageDoc } from "../db.js";
import { badRequest, isDuplicate, notFound } from "../http/errors.js";
import { rateLimit } from "../http/rate-limit.js";
import { clientId, imageRef, objectId, pageLimit, parse } from "../http/validate.js";
import { notify, publish } from "../realtime/events.js";
import { acceptUpload } from "../services/cloudinary.js";
import * as view from "../services/serialize.js";

export const conversations = Router();
conversations.use(requireAuth);

export const COLORS = [
  "#3797f0",
  "rgb(186, 73, 73)",
  "rgb(56 133 138)",
  "rgb(57 112 151)",
  "rgb(155, 130, 56)",
  "rgb(125 83 162)",
  "#af4e91",
  "rgb(81 138 88)",
  "#545764",
] as const;

const pairKey = (a: ObjectId, b: ObjectId) => [String(a), String(b)].sort().join(":");

const newConversation = (me: ObjectId, peer: ObjectId) => ({
  members: [me, peer],
  lastMessage: null,
  read: {},
  createdAt: new Date(),
});

/** The other person in the URL: must exist and must not be the viewer. */
async function findPeer(param: unknown, viewer: ObjectId) {
  const id = objectId(param, "User");
  if (id.equals(viewer)) throw badRequest("You can't start a conversation with yourself.");
  const { c } = await database();
  const peer = await c.users.findOne({ _id: id }, { projection: view.USER_CARD });
  if (!peer) throw notFound("User");
  return { id, card: view.userCard(peer, String(id)) };
}

conversations.get("/", async (req, res) => {
  const viewer = auth(res).userId;
  const query = parse(z.object({ cursor: z.string().optional(), limit: pageLimit(50, 30) }), req.query);
  const { c } = await database();
  const filter: Filter<ConversationDoc> = { members: viewer, seq: { $gt: 0 } };
  if (query.cursor) {
    const match = /^(\d{1,15})_([a-f0-9]{24})$/.exec(query.cursor);
    if (!match) throw badRequest("Invalid cursor.");
    const activityAt = new Date(Number(match[1]));
    filter.$or = [{ activityAt: { $lt: activityAt } }, { activityAt, _id: { $lt: new ObjectId(match[2]) } }];
  }
  const found = await c.conversations.find(filter).sort({ activityAt: -1, _id: -1 }).limit(query.limit + 1).toArray();
  const page = found.slice(0, query.limit);
  const peerIds = page.map((doc) => doc.members.find((member) => !member.equals(viewer))!);
  const peers = await c.users.find({ _id: { $in: peerIds } }, { projection: view.USER_CARD }).toArray();
  const byId = new Map(peers.map((peer) => [String(peer._id), peer]));
  const last = page.at(-1);
  res.json({
    items: page.map((doc, i) => ({ ...view.conversation(doc), peer: view.userCard(byId.get(String(peerIds[i])), String(peerIds[i])) })),
    nextCursor: found.length > query.limit && last ? `${last.activityAt.getTime()}_${last._id}` : null,
  });
});

// The open chat: the other person, the conversation if any, and a page of messages ending before `before`.
conversations.get("/with/:userId/messages", async (req, res) => {
  const viewer = auth(res).userId;
  const peer = await findPeer(req.params.userId, viewer);
  const query = parse(z.object({ before: z.coerce.number().int().positive().optional(), limit: pageLimit(100, 30) }), req.query);
  const { c } = await database();
  const conversation = await c.conversations.findOne({ key: pairKey(viewer, peer.id) });
  const found = conversation
    ? await c.messages
        .find({ conversationId: conversation._id, ...(query.before && { seq: { $lt: query.before } }) })
        .sort({ seq: -1 })
        .limit(query.limit + 1)
        .toArray()
    : [];
  const page = found.slice(0, query.limit).reverse();
  res.json({
    peer: peer.card,
    conversation: conversation && view.conversation(conversation),
    items: page.map(view.message),
    nextBefore: found.length > query.limit ? page[0]!.seq : null,
  });
});

const sendInput = z.object({ clientId, text: z.string().trim().max(16000).default(""), image: imageRef.optional() });

conversations.post("/with/:userId/messages", async (req, res) => {
  const viewer = auth(res).userId;
  await rateLimit(res, "message", String(viewer), 120, 60);
  const peer = await findPeer(req.params.userId, viewer);
  const input = parse(sendInput, req.body);
  if (!input.text && !input.image) throw badRequest("Message is empty.");
  const image = input.image ? acceptUpload("message", String(viewer), input.image) : null;
  const { c, client } = await database();
  const key = pairKey(viewer, peer.id);

  /** A retried send returns the message stored the first time. */
  const alreadySent = async () => {
    const conversation = await c.conversations.findOne({ key });
    if (!conversation) return null;
    const message = await c.messages.findOne({ conversationId: conversation._id, senderId: viewer, clientId: input.clientId });
    return message && { conversation, message };
  };

  const write = async (session: ClientSession) => {
    // Taking the next number locks the conversation, so numbers match the order messages appear in.
    const now = new Date();
    const conversation = await c.conversations.findOneAndUpdate(
      { key },
      { $inc: { seq: 1 }, $set: { activityAt: now }, $setOnInsert: { ...newConversation(viewer, peer.id), color: COLORS[0] } },
      { upsert: true, returnDocument: "after", session },
    );
    if (!conversation) throw new Error("conversation upsert returned nothing");
    const message: MessageDoc = {
      _id: new ObjectId(),
      conversationId: conversation._id,
      seq: conversation.seq,
      senderId: viewer,
      clientId: input.clientId,
      text: input.text,
      image,
      createdAt: now,
    };
    await c.messages.insertOne(message, { session });
    const lastMessage = { id: message._id, seq: message.seq, senderId: viewer, text: message.text.slice(0, 200), hasImage: Boolean(image), createdAt: now };
    const read = { ...conversation.read, [String(viewer)]: message.seq };
    await c.conversations.updateOne({ _id: conversation._id }, { $set: { lastMessage, [`read.${viewer}`]: message.seq } }, { session });
    const stored: ConversationDoc = { ...conversation, lastMessage, read };

    const sender = await c.users.findOne({ _id: viewer }, { projection: view.USER_CARD, session });
    // Written in the same transaction: a stored message always reaches the other side.
    await publish(
      "message.created",
      {
        message: view.message(message),
        conversation: view.conversation(stored),
        members: [view.userCard(sender ?? undefined, String(viewer)), peer.card],
      },
      [String(viewer), String(peer.id)],
      session,
    );
    return { conversation: stored, message };
  };

  // A repeat is rare, so nothing is looked up in advance: the unique index refuses it.
  const transaction = () => client.withSession((session) => session.withTransaction(write));
  const result = await transaction().catch(async (error) => {
    if (!isDuplicate(error)) throw error;
    // Either this is a retry of a stored message, or two first messages created the conversation at once.
    return (await alreadySent()) ?? transaction();
  });
  res.status(201).json({ message: view.message(result.message), conversation: { ...view.conversation(result.conversation), peer: peer.card } });
});

conversations.put("/with/:userId/color", async (req, res) => {
  const viewer = auth(res).userId;
  await rateLimit(res, "color", String(viewer), 30, 60);
  const peer = await findPeer(req.params.userId, viewer);
  const { color } = parse(z.object({ color: z.enum(COLORS) }), req.body);
  const { c } = await database();
  const upsert = () =>
    c.conversations.findOneAndUpdate(
      { key: pairKey(viewer, peer.id) },
      { $set: { color }, $setOnInsert: { ...newConversation(viewer, peer.id), seq: 0, activityAt: new Date() } },
      { upsert: true, returnDocument: "after" },
    );
  const conversation = await upsert().catch((error) => {
    if (isDuplicate(error)) return upsert();
    throw error;
  });
  await notify("conversation.color", { conversationId: String(conversation!._id), memberIds: conversation!.members.map(String), color }, conversation!.members.map(String));
  res.json({ message: "Updated style for conversation!", conversation: view.conversation(conversation!) });
});

// Typing is frequent and disposable: throttled in memory, no database counter.
const lastTyping = new Map<string, number>();

conversations.post("/with/:userId/typing", async (req, res) => {
  const viewer = auth(res).userId;
  const { typing } = parse(z.object({ typing: z.boolean() }), req.body);
  const peer = objectId(req.params.userId, "User");
  const key = `${viewer}:${peer}`;
  // Start and stop are throttled separately, so a stop right after a start still goes through.
  const slot = `${key}:${typing}`;
  if (Date.now() - (lastTyping.get(slot) ?? 0) < 1_000) return void res.status(204).end();
  if (lastTyping.size > 5_000) lastTyping.clear();
  lastTyping.set(slot, Date.now());
  const { c } = await database();
  // Only within an existing conversation, so strangers cannot be pinged.
  if (await c.conversations.countDocuments({ key: pairKey(viewer, peer) }, { limit: 1 })) {
    await notify("typing", { fromId: String(viewer), typing }, [String(peer)]);
  }
  res.status(204).end();
});

conversations.put("/:id/read", async (req, res) => {
  const viewer = auth(res).userId;
  const { seq } = parse(z.object({ seq: z.number().int().positive() }), req.body);
  const { c } = await database();
  const filter = { _id: objectId(req.params.id, "Conversation"), members: viewer };
  const conversation = await c.conversations.findOne(filter);
  if (!conversation) throw notFound("Conversation");
  const upTo = Math.min(seq, conversation.seq);
  if (upTo > (conversation.read[String(viewer)] ?? 0)) {
    await c.conversations.updateOne(filter, { $max: { [`read.${viewer}`]: upTo } });
    await notify("conversation.read", { conversationId: String(conversation._id), userId: String(viewer), seq: upTo }, conversation.members.map(String));
  }
  res.json({ seq: Math.max(upTo, conversation.read[String(viewer)] ?? 0) });
});
