import { create } from "zustand";
import { api, query } from "../lib/api";
import { notifyError, notifySuccess } from "../lib/notify";

export const useUsers = create(() => ({
  byId: {},
  /** Everyone but me, newest first. */
  all: { ids: [], cursor: null, status: "idle" },
}));

export const putUsers = (users) =>
  useUsers.setState((state) => ({
    byId: { ...state.byId, ...Object.fromEntries(users.map((user) => [user.id, { ...state.byId[user.id], ...user }])) },
  }));

export async function loadAllUsers({ more = false } = {}) {
  const { all } = useUsers.getState();
  if (all.status === "loading" || (more && !all.cursor)) return;
  useUsers.setState({ all: { ...all, status: "loading" } });
  try {
    const page = await api(`/users${query({ cursor: more && all.cursor, limit: 20 })}`);
    putUsers(page.items);
    const ids = page.items.map((user) => user.id);
    useUsers.setState({ all: { ids: more ? [...new Set([...all.ids, ...ids])] : ids, cursor: page.nextCursor, status: "ready" } });
  } catch (error) {
    useUsers.setState({ all: { ...all, status: "error" } });
    notifyError(error);
  }
}

export async function searchUsers(q) {
  const page = await api(`/users${query({ q, limit: 20 })}`);
  putUsers(page.items);
  return page.items.map((user) => user.id);
}

export async function loadUser(id) {
  const { user } = await api(`/users/${encodeURIComponent(id)}`);
  putUsers([user]);
  return user;
}

const following = new Set();

export async function toggleFollow(id) {
  const before = useUsers.getState().byId[id];
  if (!before || following.has(id)) return;
  following.add(id);
  const next = !before.isFollowing;
  putUsers([{ id, isFollowing: next, followerCount: before.followerCount + (next ? 1 : -1) }]);
  try {
    const result = await api(`/users/${id}/follow`, { method: next ? "PUT" : "DELETE" });
    putUsers([{ id, ...result }]);
    notifySuccess(next ? "Followed" : "Unfollowed");
  } catch (error) {
    putUsers([before]);
    notifyError(error);
  } finally {
    following.delete(id);
  }
}
