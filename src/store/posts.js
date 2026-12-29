import { create } from "zustand";
import { api, newClientId, query } from "../lib/api";
import { notifyError } from "../lib/notify";
import { myId } from "./auth";

/** Feed keys: "home" for everyone, otherwise an author id. */
export const usePosts = create(() => ({
  byId: {},
  feeds: {},
  comments: {},
  /** Posts hidden from view until the page is reloaded. */
  hidden: {},
}));

const set = usePosts.setState;
const get = usePosts.getState;
export const emptyFeed = { ids: [], cursor: null, status: "idle" };

const putPosts = (posts) => set((state) => ({ byId: { ...state.byId, ...Object.fromEntries(posts.map((post) => [post.id, post])) } }));

export const patchPost = (id, patch) =>
  set((state) => (state.byId[id] ? { byId: { ...state.byId, [id]: { ...state.byId[id], ...patch } } } : state));

const setFeed = (key, patch) => set((state) => ({ feeds: { ...state.feeds, [key]: { ...(state.feeds[key] || emptyFeed), ...patch } } }));

export async function loadFeed(key, { more = false } = {}) {
  const feed = get().feeds[key] || emptyFeed;
  if (feed.status === "loading" || (more && !feed.cursor)) return;
  setFeed(key, { status: "loading" });
  try {
    const page = await api(`/posts${query({ authorId: key !== "home" && key, cursor: more && feed.cursor, limit: 10 })}`);
    putPosts(page.items);
    const ids = page.items.map((post) => post.id);
    const current = get().feeds[key].ids;
    setFeed(key, { ids: more ? [...new Set([...current, ...ids])] : ids, cursor: page.nextCursor, status: "ready" });
  } catch {
    setFeed(key, { status: "error" });
  }
}

/** After reconnecting: refresh what is shown without throwing away older pages. */
export async function refreshFeeds() {
  await Promise.all(
    Object.keys(get().feeds).map(async (key) => {
      try {
        const page = await api(`/posts${query({ authorId: key !== "home" && key, limit: 10 })}`);
        putPosts(page.items);
        const fresh = page.items.map((post) => post.id);
        const old = get().feeds[key].ids.filter((id) => !fresh.includes(id));
        setFeed(key, { ids: [...fresh, ...old], ...(!old.length && { cursor: page.nextCursor }) });
      } catch {
        // keep what is on screen
      }
    }),
  );
}

function addToFeeds(post) {
  set((state) => {
    const feeds = { ...state.feeds };
    for (const key of ["home", post.author.id]) {
      if (feeds[key]) feeds[key] = { ...feeds[key], ids: [post.id, ...feeds[key].ids.filter((id) => id !== post.id)] };
    }
    return { feeds };
  });
}

export function removePost(id) {
  set((state) => ({
    feeds: Object.fromEntries(Object.entries(state.feeds).map(([key, feed]) => [key, { ...feed, ids: feed.ids.filter((x) => x !== id) }])),
  }));
}

export async function createPost(description, image) {
  const { post, message } = await api("/posts", { method: "POST", body: { description, ...(image && { image }) } });
  putPosts([post]);
  addToFeeds(post);
  return message;
}

export async function updatePost(id, description, image) {
  const { post, message } = await api(`/posts/${id}`, { method: "PATCH", body: { description, ...(image !== undefined && { image }) } });
  putPosts([post]);
  return message;
}

export async function deletePost(id) {
  await api(`/posts/${id}`, { method: "DELETE" });
  removePost(id);
}

export const hidePost = (id) => set((state) => ({ hidden: { ...state.hidden, [id]: true } }));

// One request per post at a time; the last click wins.
const likeQueue = new Map();

export function toggleLike(id) {
  const post = get().byId[id];
  if (!post) return;
  const liked = !post.liked;
  patchPost(id, { liked, likeCount: post.likeCount + (liked ? 1 : -1) });
  const previous = likeQueue.get(id) || Promise.resolve();
  const next = previous.then(async () => {
    try {
      const result = await api(`/posts/${id}/like`, { method: liked ? "PUT" : "DELETE" });
      if (likeQueue.get(id) === next) patchPost(id, result);
    } catch (error) {
      if (likeQueue.get(id) === next) patchPost(id, { liked: post.liked, likeCount: post.likeCount });
      notifyError(error);
    }
  });
  likeQueue.set(id, next);
}

// ---------------------------------------------------------------- comments

const emptyComments = { items: [], nextBefore: null, status: "idle" };

const setComments = (postId, update) =>
  set((state) => {
    const current = state.comments[postId] || emptyComments;
    return { comments: { ...state.comments, [postId]: { ...current, ...update(current) } } };
  });

const byTime = (a, b) => new Date(a.createdAt) - new Date(b.createdAt) || String(a.id).localeCompare(String(b.id));
const mergeComments = (current, incoming) => {
  const map = new Map(current.map((comment) => [comment.clientId, comment]));
  incoming.forEach((comment) => map.set(comment.clientId, comment));
  return [...map.values()].sort(byTime);
};

export async function loadComments(postId, { older = false } = {}) {
  const current = get().comments[postId] || emptyComments;
  if (current.status === "loading" || (older && !current.nextBefore)) return;
  setComments(postId, () => ({ status: "loading" }));
  try {
    const page = await api(`/posts/${postId}/comments${query({ before: older && current.nextBefore })}`);
    setComments(postId, (now) => ({
      items: mergeComments(older ? now.items : now.items.filter((c) => c.pending), page.items),
      nextBefore: page.nextBefore,
      status: "ready",
    }));
    patchPost(postId, { commentCount: page.commentCount });
  } catch (error) {
    setComments(postId, () => ({ status: "error" }));
    notifyError(error);
  }
}

export async function sendComment(postId, content, clientId = newClientId()) {
  const author = myAuthor();
  const draft = { id: clientId, clientId, postId, author, content, createdAt: new Date().toISOString(), pending: true };
  setComments(postId, (now) => ({ items: mergeComments(now.items, [draft]) }));
  try {
    const result = await api(`/posts/${postId}/comments`, { method: "POST", body: { content, clientId } });
    setComments(postId, (now) => ({ items: mergeComments(now.items, [result.comment]) }));
    patchPost(postId, { commentCount: result.commentCount });
  } catch (error) {
    setComments(postId, (now) => ({ items: mergeComments(now.items, [{ ...draft, pending: false, failed: true }]) }));
    notifyError(error);
  }
}

let authorOfMine = () => null;
/** The auth store is injected to keep this module free of a circular import. */
export const setAuthorSource = (source) => (authorOfMine = source);
const myAuthor = () => authorOfMine() || { id: myId(), username: "", avaUrl: "" };

export async function editComment(comment, content) {
  setComments(comment.postId, (now) => ({ items: now.items.map((c) => (c.id === comment.id ? { ...c, content } : c)) }));
  try {
    await api(`/comments/${comment.id}`, { method: "PATCH", body: { content } });
  } catch (error) {
    setComments(comment.postId, (now) => ({ items: now.items.map((c) => (c.id === comment.id ? comment : c)) }));
    notifyError(error);
  }
}

const dropComment = (postId, match) => setComments(postId, (now) => ({ items: now.items.filter((c) => !match(c)) }));

export async function deleteComment(comment) {
  if (comment.failed) return dropComment(comment.postId, (c) => c.clientId === comment.clientId);
  const { commentCount } = await api(`/comments/${comment.id}`, { method: "DELETE" });
  dropComment(comment.postId, (c) => c.id === comment.id);
  patchPost(comment.postId, { commentCount });
}

// ---------------------------------------------------------------- live events

export function applyPostEvent(event) {
  const loaded = get().comments[event.postId];
  switch (event.type) {
    case "post.updated": {
      const patch = {};
      for (const key of ["likeCount", "commentCount", "description", "image"]) if (event[key] !== undefined) patch[key] = event[key];
      if (event.actorId === myId() && event.liked !== undefined) patch.liked = event.liked;
      // While my own like is still on its way, its answer is the one to trust.
      patchPost(event.postId, patch);
      break;
    }
    case "post.deleted":
      removePost(event.postId);
      break;
    case "comment.created":
    case "comment.updated":
      if (loaded) setComments(event.postId, (now) => ({ items: mergeComments(now.items, [event.comment]) }));
      if (event.commentCount !== undefined) patchPost(event.postId, { commentCount: event.commentCount });
      break;
    case "comment.deleted":
      if (loaded) dropComment(event.postId, (c) => c.id === event.commentId);
      patchPost(event.postId, { commentCount: event.commentCount });
      break;
  }
}
