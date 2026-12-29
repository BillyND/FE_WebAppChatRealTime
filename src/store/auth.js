import { create } from "zustand";
import { api, onUnauthorized } from "../lib/api";

// The profile is cached only to paint the first screen at once; the cookie decides what is allowed.
const KEY = "sc-user";
const cached = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
};

const channel = "BroadcastChannel" in window ? new BroadcastChannel("sc-auth") : null;

export const useAuth = create((set) => ({
  user: cached(),
  /** True until the server has confirmed or rejected the cached session. */
  checking: true,
  error: null,
  setUser(user) {
    localStorage.setItem(KEY, JSON.stringify(user));
    set({ user, checking: false, error: null });
  },
}));

export const myId = () => useAuth.getState().user?.id;

/** Leaving the account reloads the page, so nothing of it stays in memory. */
export function leave() {
  localStorage.removeItem(KEY);
  location.replace("/login");
}

export async function loadSession() {
  localStorage.removeItem("infoUser"); // tokens kept by the previous version
  try {
    const { user } = await api("/auth/me");
    if (user) return useAuth.getState().setUser(user);
    localStorage.removeItem(KEY);
    useAuth.setState({ user: null, checking: false, error: null });
  } catch (error) {
    useAuth.setState({ checking: false, error: error.message });
  }
}

export async function signIn(email, password) {
  const { user, message } = await api("/auth/login", { method: "POST", body: { email, password } });
  useAuth.getState().setUser(user);
  channel?.postMessage("changed");
  return message;
}

export async function signOut() {
  await api("/auth/logout", { method: "POST", body: {} }).catch((error) => {
    if (error.status !== 401) throw error;
  });
  channel?.postMessage("changed");
  leave();
}

// Another tab signed in or out: start over with the current cookie.
channel?.addEventListener("message", () => location.reload());

onUnauthorized(() => {
  if (useAuth.getState().user) leave();
});

/** Used when the live connection fails: has the session ended? */
export async function checkSession() {
  const { user } = await api("/auth/me").catch(() => ({}));
  if (user === null && useAuth.getState().user) leave();
}
