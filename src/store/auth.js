import { create } from "zustand";
import { api, onUnauthorized } from "../lib/api";
import { USES_CLERK } from "../lib/auth-config";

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

/** Set while Clerk is in charge: how to renew our session and how to sign out there. */
let provider = null;
let providerArrived = () => {};
const providerReady = new Promise((resolve) => (providerArrived = resolve));
export const setSignInProvider = (value) => {
  provider = value;
  if (value) providerArrived();
};

/** Leaving the account reloads the page, so nothing of it stays in memory. */
export function leave() {
  localStorage.removeItem(KEY);
  location.replace("/login");
}

export function forget() {
  localStorage.removeItem(KEY);
  useAuth.setState({ user: null, checking: false, error: null });
}

export async function loadSession() {
  localStorage.removeItem("infoUser"); // tokens kept by the previous version
  try {
    const { user } = await api("/auth/me");
    if (user) return useAuth.getState().setUser(user);
    // With Clerk, a sign-in may still be there to renew from: it decides.
    if (!USES_CLERK) forget();
    else if (useAuth.getState().user) useAuth.setState({ user: null });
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
  // Signing out before Clerk has loaded would leave its session, which signs the person straight back in.
  if (USES_CLERK && !provider) await Promise.race([providerReady, new Promise((resolve) => setTimeout(resolve, 8_000))]);
  await api("/auth/logout", { method: "POST", body: {} }).catch((error) => {
    if (error.status !== 401) throw error;
  });
  await provider?.signOut();
  channel?.postMessage("changed");
  leave();
}

// Another tab signed in or out: start over with the current cookie.
channel?.addEventListener("message", () => location.reload());

let renewing = null;
/** Renews the session from Clerk, or gives up on it and goes to the sign-in screen. */
async function recover() {
  if (!useAuth.getState().user) return false;
  renewing ??= (provider?.refresh() ?? Promise.resolve(false)).finally(() => (renewing = null));
  const renewed = await renewing;
  if (renewed === false) leave();
  return renewed === true;
}

onUnauthorized(recover);

/** Used when the live connection fails: has the session ended? */
export async function checkSession() {
  const { user } = await api("/auth/me").catch(() => ({}));
  if (user === null) await recover();
}
