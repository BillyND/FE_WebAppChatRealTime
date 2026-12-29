// The only places where database documents become API responses. Nothing else is sent to a browser,
// so a password hash or another person's e-mail cannot leak by accident.
import type { CommentDoc, ConversationDoc, ImageDoc, MessageDoc, PostDoc, UserDoc } from "../db.js";
import { imageUrl } from "./cloudinary.js";

export const image = (doc: ImageDoc | null) => (doc ? { url: imageUrl(doc), width: doc.width, height: doc.height } : null);

export type PublicUserDoc = Pick<UserDoc, "_id" | "username" | "avatar">;
export const USER_CARD = { username: 1, avatar: 1 } as const;

export const userCard = (user: PublicUserDoc | undefined, id: string) => ({
  id,
  username: user?.username ?? "Deleted user",
  avaUrl: user?.avatar ? imageUrl(user.avatar) : "",
});

export const listedUser = (user: UserDoc, isFollowing: boolean) => ({
  ...userCard(user, String(user._id)),
  about: user.about,
  followerCount: user.followerCount,
  isFollowing,
});

export const me = (user: UserDoc) => ({
  ...userCard(user, String(user._id)),
  email: user.email,
  about: user.about,
  followerCount: user.followerCount,
  followingCount: user.followingCount,
  createdAt: user.createdAt,
});

export const post = (doc: PostDoc, author: PublicUserDoc | undefined, liked: boolean) => ({
  id: String(doc._id),
  author: userCard(author, String(doc.authorId)),
  description: doc.description,
  image: image(doc.image),
  likeCount: doc.likeCount,
  commentCount: doc.commentCount,
  liked,
  createdAt: doc.createdAt,
});

export const comment = (doc: CommentDoc, author: PublicUserDoc | undefined) => ({
  id: String(doc._id),
  postId: String(doc.postId),
  clientId: doc.clientId,
  author: userCard(author, String(doc.authorId)),
  content: doc.content,
  createdAt: doc.createdAt,
});

export const message = (doc: MessageDoc) => ({
  id: String(doc._id),
  conversationId: String(doc.conversationId),
  seq: doc.seq,
  senderId: String(doc.senderId),
  clientId: doc.clientId,
  text: doc.text,
  image: image(doc.image),
  createdAt: doc.createdAt,
});

export const conversation = (doc: ConversationDoc) => ({
  id: String(doc._id),
  memberIds: doc.members.map(String),
  color: doc.color,
  seq: doc.seq,
  lastMessage: doc.lastMessage && {
    id: String(doc.lastMessage.id),
    seq: doc.lastMessage.seq,
    senderId: String(doc.lastMessage.senderId),
    text: doc.lastMessage.text,
    hasImage: doc.lastMessage.hasImage,
    createdAt: doc.lastMessage.createdAt,
  },
  read: doc.read,
  activityAt: doc.activityAt,
});
