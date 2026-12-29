import { create } from "zustand";
import { api, newClientId, query } from "../lib/api";
import { compressImage, uploadImage } from "../lib/images";
import { notifyError } from "../lib/notify";
import { myId } from "./auth";

export const useChat = create(() => ({
  list: [],
  listCursor: null,
  listStatus: "idle",
  /** peerId -> { peer, conversation, items, nextBefore, status } */
  threads: {},
  typing: {},
  /** The chat currently on screen, if any. */
  activePeer: null,
}));

const set = useChat.setState;
const get = useChat.getState;
export const emptyThread = { peer: null, conversation: null, items: [], nextBefore: null, status: "idle" };

export const isUnread = (conversation, me) =>
  Boolean(conversation.lastMessage) && conversation.lastMessage.senderId !== me && (conversation.read?.[me] || 0) < conversation.lastMessage.seq;

const setThread = (peerId, update) =>
  set((state) => {
    const current = state.threads[peerId] || emptyThread;
    return { threads: { ...state.threads, [peerId]: { ...current, ...update(current) } } };
  });

const newestFirst = (a, b) => new Date(b.activityAt) - new Date(a.activityAt);

/** Read marks only move forward, whatever order the updates arrive in. */
const mergeRead = (a = {}, b = {}) => {
  const read = { ...a };
  Object.entries(b).forEach(([id, seq]) => (read[id] = Math.max(read[id] || 0, seq)));
  return read;
};

const mergeConversation = (old, next) => {
  if (!old) return next;
  const newer = (next.seq || 0) >= (old.seq || 0);
  return { ...old, ...(newer ? next : {}), read: mergeRead(old.read, next.read) };
};

function putConversation(conversation) {
  const peerId = conversation.peer.id;
  set((state) => {
    const old = state.list.find((c) => c.id === conversation.id);
    const merged = mergeConversation(old, conversation);
    const list = merged.lastMessage ? [merged, ...state.list.filter((c) => c.id !== conversation.id)].sort(newestFirst) : state.list;
    const thread = state.threads[peerId];
    return {
      list,
      ...(thread && { threads: { ...state.threads, [peerId]: { ...thread, peer: conversation.peer, conversation: mergeConversation(thread.conversation, merged) } } }),
    };
  });
}

/** Stored messages by number, then the ones still being sent in the order they were typed. */
export function mergeMessages(current, incoming) {
  const map = new Map(current.map((message) => [message.clientId, message]));
  incoming.forEach((message) => {
    const old = map.get(message.clientId);
    // Keep the local preview so the picture does not flicker when the stored copy arrives.
    map.set(message.clientId, old?.preview ? { ...message, preview: old.preview } : message);
  });
  return [...map.values()].sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity) || (a.order || 0) - (b.order || 0));
}

export async function loadConversations({ more = false } = {}) {
  const { listStatus, listCursor } = get();
  if (listStatus === "loading" || (more && !listCursor)) return;
  set({ listStatus: "loading" });
  try {
    const page = await api(`/conversations${query({ cursor: more && listCursor })}`);
    set((state) => {
      const ids = new Set(page.items.map((c) => c.id));
      const kept = state.list.filter((c) => !ids.has(c.id));
      const items = page.items.map((c) => mergeConversation(state.list.find((x) => x.id === c.id), c));
      return {
        list: [...(more ? kept : kept.filter((c) => c.lastMessage)), ...items].sort(newestFirst),
        listCursor: more || !state.list.length ? page.nextCursor : state.listCursor,
        listStatus: "ready",
      };
    });
  } catch (error) {
    set({ listStatus: "error" });
    notifyError(error);
  }
}

export async function loadThread(peerId) {
  const current = get().threads[peerId];
  setThread(peerId, () => ({ status: current?.items.length ? "ready" : "loading" }));
  try {
    const page = await api(`/conversations/with/${peerId}/messages?limit=30`);
    setThread(peerId, (now) => {
      // If more arrived than one page while away, older pages are dropped to leave no hole.
      const newestKnown = Math.max(0, ...now.items.map((m) => m.seq || 0));
      const gap = now.items.length && page.items.length && page.items[0].seq > newestKnown + 1;
      const kept = gap ? now.items.filter((m) => !m.seq) : now.items;
      return {
        peer: page.peer,
        conversation: page.conversation && mergeConversation(now.conversation, { ...page.conversation, peer: page.peer }),
        items: mergeMessages(kept, page.items),
        nextBefore: !now.items.length || gap ? page.nextBefore : now.nextBefore,
        status: "ready",
      };
    });
  } catch (error) {
    setThread(peerId, () => ({ status: error.status === 404 || error.status === 400 ? "missing" : "error" }));
    if (error.status !== 404) notifyError(error);
  }
}

export async function loadOlder(peerId) {
  const thread = get().threads[peerId];
  if (!thread?.nextBefore || thread.loadingOlder) return;
  setThread(peerId, () => ({ loadingOlder: true }));
  try {
    const page = await api(`/conversations/with/${peerId}/messages?limit=30&before=${thread.nextBefore}`);
    setThread(peerId, (now) => ({ items: mergeMessages(now.items, page.items), nextBefore: page.nextBefore, loadingOlder: false }));
  } catch (error) {
    setThread(peerId, () => ({ loadingOlder: false }));
    notifyError(error);
  }
}

// ---------------------------------------------------------------- sending

/** Messages to one person go out one after another, so they are stored in the order typed. */
const queues = new Map();
const pendingFiles = new Map();
let order = 0;

async function deliver(peerId, clientId) {
  const draft = get().threads[peerId]?.items.find((m) => m.clientId === clientId);
  if (!draft) return;
  const patch = (changes) => setThread(peerId, (now) => ({ items: now.items.map((m) => (m.clientId === clientId ? { ...m, ...changes } : m)) }));
  patch({ status: "sending" });
  try {
    const files = pendingFiles.get(clientId);
    let image;
    if (files) {
      // An upload that already succeeded is not repeated on retry.
      files.ref ??= await uploadImage("message", (await compressImage(files.file)).blob);
      image = files.ref;
    }
    const result = await api(`/conversations/with/${peerId}/messages`, { method: "POST", body: { clientId, text: draft.text, ...(image && { image }) } });
    pendingFiles.delete(clientId);
    setThread(peerId, (now) => ({ items: mergeMessages(now.items, [result.message]) }));
    putConversation(result.conversation);
  } catch (error) {
    patch({ status: "failed", error: error.message });
    notifyError(error);
  }
}

function enqueue(peerId, clientId) {
  const next = (queues.get(peerId) || Promise.resolve()).then(() => deliver(peerId, clientId));
  queues.set(peerId, next);
}

export function sendMessage(peerId, { text = "", file, preview, width, height }) {
  const clientId = newClientId();
  if (file) pendingFiles.set(clientId, { file });
  const draft = {
    id: clientId,
    clientId,
    senderId: myId(),
    text,
    image: preview ? { url: preview, width, height } : null,
    preview,
    createdAt: new Date().toISOString(),
    status: "sending",
    order: ++order,
  };
  setThread(peerId, (now) => ({ items: mergeMessages(now.items, [draft]) }));
  enqueue(peerId, clientId);
}

export function retryMessage(peerId, clientId) {
  setThread(peerId, (now) => ({ items: now.items.map((m) => (m.clientId === clientId ? { ...m, status: "sending", order: ++order } : m)) }));
  enqueue(peerId, clientId);
}

export async function markRead(peerId) {
  const conversation = get().threads[peerId]?.conversation;
  const me = myId();
  const last = conversation?.lastMessage;
  if (!conversation || !last || last.senderId === me || (conversation.read?.[me] || 0) >= last.seq) return;
  putConversation({ ...conversation, peer: get().threads[peerId].peer, read: { ...conversation.read, [me]: last.seq } });
  await api(`/conversations/${conversation.id}/read`, { method: "PUT", body: { seq: last.seq } }).catch(() => {});
}

export async function setColor(peerId, color) {
  const before = get().threads[peerId]?.conversation?.color;
  setThread(peerId, (now) => ({ conversation: { ...(now.conversation || { read: {}, seq: 0 }), color } }));
  try {
    const { conversation } = await api(`/conversations/with/${peerId}/color`, { method: "PUT", body: { color } });
    setThread(peerId, (now) => ({ conversation: { ...now.conversation, ...conversation } }));
  } catch (error) {
    setThread(peerId, (now) => ({ conversation: { ...now.conversation, color: before } }));
    notifyError(error);
  }
}

export const sendTyping = (peerId, typing) => api(`/conversations/with/${peerId}/typing`, { method: "POST", body: { typing } }).catch(() => {});

// ---------------------------------------------------------------- live events

const typingTimers = new Map();
function showTyping(peerId, typing) {
  clearTimeout(typingTimers.get(peerId));
  set((state) => ({ typing: { ...state.typing, [peerId]: typing } }));
  // A lost "stopped typing" must not leave the dots forever.
  if (typing) typingTimers.set(peerId, setTimeout(() => showTyping(peerId, false), 6_000));
}

/** Returns true when the event is a new message from someone else (to play the sound). */
export function applyChatEvent(event) {
  const me = myId();
  if (event.type === "message.created") {
    const peer = event.members.find((member) => member.id !== me);
    if (!peer) return false;
    const known = get().threads[peer.id]?.items.some((m) => m.clientId === event.message.clientId && m.seq);
    if (get().threads[peer.id]) setThread(peer.id, (now) => ({ items: mergeMessages(now.items, [event.message]) }));
    putConversation({ ...event.conversation, peer });
    if (event.message.senderId !== me) showTyping(peer.id, false);
    return !known && event.message.senderId !== me;
  }
  if (event.type === "typing") showTyping(event.fromId, event.typing);
  if (event.type === "conversation.read" || event.type === "conversation.color") {
    const apply = (conversation) => {
      if (conversation?.id !== event.conversationId) return conversation;
      if (event.type === "conversation.color") return { ...conversation, color: event.color };
      return { ...conversation, read: mergeRead(conversation.read, { [event.userId]: event.seq }) };
    };
    set((state) => ({
      list: state.list.map(apply),
      threads: Object.fromEntries(Object.entries(state.threads).map(([id, thread]) => [id, { ...thread, conversation: apply(thread.conversation) }])),
    }));
    // A chat whose color was set before any message is not in the list yet.
    if (event.type === "conversation.color") {
      const peerId = event.memberIds.find((id) => id !== me);
      if (get().threads[peerId] && !get().threads[peerId].conversation) loadThread(peerId);
    }
  }
  return false;
}
