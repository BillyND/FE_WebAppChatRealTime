import { attachDatabasePool } from "@vercel/functions";
import { MongoClient, ObjectId, type Collection, type Db, type Timestamp } from "mongodb";
import { config, onVercel } from "./config.js";

export interface UserDoc {
  _id: ObjectId;
  /** The Clerk user that signs in to this account, once linked. */
  clerkId?: string;
  email: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  about: string;
  avatar: ImageDoc | null;
  followerCount: number;
  followingCount: number;
  createdAt: Date;
}
export interface ImageDoc {
  /** Set when the file is in our Cloudinary account and may be deleted with its owner. */
  publicId: string | null;
  version?: number;
  format?: string;
  /** Pictures carried over from the old app keep their original address. */
  url?: string;
  /** 0 when unknown (old data). */
  width: number;
  height: number;
}
export interface SessionDoc {
  _id: string;
  userId: ObjectId;
  /** Set for sign-ins through Clerk: these are short and renewed with a fresh Clerk token. */
  clerkSessionId?: string;
  createdAt: Date;
  expiresAt: Date;
}
export interface PostDoc {
  _id: ObjectId;
  authorId: ObjectId;
  description: string;
  image: ImageDoc | null;
  likeCount: number;
  commentCount: number;
  createdAt: Date;
  updatedAt: Date;
}
export interface LikeDoc {
  postId: ObjectId;
  userId: ObjectId;
  createdAt: Date;
}
export interface CommentDoc {
  _id: ObjectId;
  postId: ObjectId;
  authorId: ObjectId;
  clientId: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface FollowDoc {
  followerId: ObjectId;
  followingId: ObjectId;
  createdAt: Date;
}
export interface LastMessage {
  id: ObjectId;
  seq: number;
  senderId: ObjectId;
  text: string;
  hasImage: boolean;
  createdAt: Date;
}
export interface ConversationDoc {
  _id: ObjectId;
  /** Both member ids sorted and joined: one conversation per pair. */
  key: string;
  members: ObjectId[];
  seq: number;
  color: string;
  lastMessage: LastMessage | null;
  /** userId -> highest message seq that user has read. */
  read: Record<string, number>;
  activityAt: Date;
  createdAt: Date;
}
export interface MessageDoc {
  _id: ObjectId;
  conversationId: ObjectId;
  seq: number;
  senderId: ObjectId;
  clientId: string;
  text: string;
  image: ImageDoc | null;
  createdAt: Date;
}
export interface EventDoc {
  _id: ObjectId;
  /** Recipient user ids, or null for everyone who is signed in. */
  to: string[] | null;
  type: string;
  data: Record<string, unknown>;
  ts: Timestamp;
  at: Date;
}
export interface PresenceDoc {
  _id: string;
  seenAt: Date;
}
export interface ReportDoc {
  userId: ObjectId;
  detail: string;
  createdAt: Date;
}
export interface RateDoc {
  _id: string;
  n: number;
  expiresAt: Date;
}
export interface HealthDoc {
  _id: "web";
  t: Date;
  n: number;
}

/** Events are only kept long enough to replay a short disconnect; older clients refetch. */
export const EVENT_TTL_SECONDS = 3600;

function collections(db: Db) {
  return {
    users: db.collection<UserDoc>("users"),
    sessions: db.collection<SessionDoc>("sessions"),
    posts: db.collection<PostDoc>("posts"),
    likes: db.collection<LikeDoc>("likes"),
    comments: db.collection<CommentDoc>("comments"),
    follows: db.collection<FollowDoc>("follows"),
    conversations: db.collection<ConversationDoc>("conversations"),
    messages: db.collection<MessageDoc>("messages"),
    events: db.collection<EventDoc>("events"),
    presence: db.collection<PresenceDoc>("presence"),
    reports: db.collection<ReportDoc>("reports"),
    rates: db.collection<RateDoc>("rate_limits"),
    health: db.collection<HealthDoc>("healthcheck"),
  };
}

export type Collections = { [K in keyof ReturnType<typeof collections>]: ReturnType<typeof collections>[K] };

async function ensureIndexes(c: Collections) {
  const ttl = { expireAfterSeconds: 0 };
  const index = <T extends object>(col: Collection<T>, specs: Parameters<Collection<T>["createIndexes"]>[0]) => col.createIndexes(specs);
  await Promise.all([
    index(c.users, [
      { key: { email: 1 }, unique: true },
      { key: { usernameLower: 1 } },
      { key: { clerkId: 1 }, unique: true, partialFilterExpression: { clerkId: { $type: "string" } } },
    ]),
    index(c.sessions, [{ key: { userId: 1 } }, { key: { expiresAt: 1 }, ...ttl }]),
    index(c.posts, [{ key: { createdAt: -1, _id: -1 } }, { key: { authorId: 1, createdAt: -1, _id: -1 } }]),
    index(c.likes, [{ key: { postId: 1, userId: 1 }, unique: true }]),
    index(c.comments, [{ key: { postId: 1, _id: -1 } }, { key: { authorId: 1, clientId: 1 }, unique: true }]),
    index(c.follows, [{ key: { followerId: 1, followingId: 1 }, unique: true }]),
    index(c.conversations, [{ key: { key: 1 }, unique: true }, { key: { members: 1, activityAt: -1, _id: -1 } }]),
    index(c.messages, [{ key: { conversationId: 1, seq: -1 }, unique: true }, { key: { conversationId: 1, senderId: 1, clientId: 1 }, unique: true }]),
    index(c.events, [{ key: { ts: 1 } }, { key: { at: 1 }, expireAfterSeconds: EVENT_TTL_SECONDS }]),
    index(c.presence, [{ key: { seenAt: 1 }, expireAfterSeconds: 120 }]),
    index(c.rates, [{ key: { expiresAt: 1 }, ...ttl }]),
  ]);
}

export interface Database {
  client: MongoClient;
  db: Db;
  c: Collections;
}

let shared: Promise<Database> | undefined;

async function connect(): Promise<Database> {
  // One small pool per function instance: the free cluster allows 500 connections in total.
  const client = new MongoClient(config.mongoUri, {
    appName: "social-connectify",
    maxPoolSize: 10,
    minPoolSize: 0,
    maxIdleTimeMS: 60_000,
    serverSelectionTimeoutMS: 5_000,
  });
  try {
    await client.connect();
    if (onVercel) attachDatabasePool(client);
    const db = client.db(config.mongoDb);
    const c = collections(db);
    await ensureIndexes(c);
    return { client, db, c };
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}

export function database(): Promise<Database> {
  shared ??= connect().catch((error) => {
    shared = undefined;
    throw error;
  });
  return shared;
}

export async function closeDatabase() {
  const current = shared;
  shared = undefined;
  if (current) await (await current).client.close();
}
