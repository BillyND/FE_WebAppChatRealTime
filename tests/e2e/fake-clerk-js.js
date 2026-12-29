// Served in the browser in place of Clerk's own script, with the small part of its API the app uses.
// Sign-ins are shared between tabs through localStorage, like the real one does through its cookie.
(() => {
  const KEY = "fake-clerk";
  const listeners = new Set();
  const statusListeners = new Set();
  let options = {};
  const read = () => JSON.parse(localStorage.getItem(KEY) || "null");
  let current = read();

  const post = (path, body) => fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  const resources = () => {
    const session = current && {
      id: current.sessionId,
      status: "active",
      factorVerificationAge: null,
      lastActiveToken: { jwt: { claims: { sid: current.sessionId, sub: current.userId } } },
      async getToken() {
        const response = await post("/__test/clerk/token", { sessionId: current?.sessionId });
        // Like Clerk: a session that no longer exists signs this browser out.
        if (!response.ok) {
          set(null);
          return null;
        }
        return (await response.json()).token;
      },
    };
    return { client: { sessions: session ? [session] : [] }, session, user: current && { id: current.userId, organizationMemberships: [] }, organization: null };
  };

  function emit() {
    const state = resources();
    Object.assign(Clerk, { session: state.session, user: state.user, client: state.client });
    Clerk.__internal_lastEmittedResources = state;
    listeners.forEach((listener) => listener(state));
  }

  function set(value) {
    current = value;
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
    emit();
  }

  function form(node, label) {
    node.innerHTML = `<form style="display:grid;gap:8px;background:#fff;color:#111;padding:20px;border-radius:12px">
      <strong>${label}</strong>
      <label>Email address <input name="email" type="email" required></label>
      <button type="submit">Continue</button>
    </form>`;
    node.querySelector("form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const response = await post("/__test/clerk/sign-in", { email: event.target.email.value });
      set(await response.json());
      options.routerPush?.("/");
    });
  }

  const Clerk = {
    loaded: false,
    status: "loading",
    version: "fake",
    instanceType: "development",
    isStandardBrowser: true,
    frontendApi: "fake.clerk.accounts.dev",
    async load(given) {
      options = given || {};
      Clerk.loaded = true;
      Clerk.status = "ready";
      emit();
      statusListeners.forEach((listener) => listener("ready"));
    },
    addListener(listener, opts) {
      listeners.add(listener);
      if (Clerk.loaded && !opts?.skipInitialEmit) listener(resources());
      return () => listeners.delete(listener);
    },
    on(name, handler, opts) {
      if (name !== "status") return;
      statusListeners.add(handler);
      if (opts?.notify) handler(Clerk.status);
    },
    off(name, handler) {
      statusListeners.delete(handler);
    },
    mountSignIn: (node) => form(node, "Sign in"),
    unmountSignIn: (node) => (node.innerHTML = ""),
    mountSignUp: (node) => form(node, "Sign up"),
    unmountSignUp: (node) => (node.innerHTML = ""),
    __internal_updateProps() {},
    __internal_getOption: (key) => options[key],
    async signOut() {
      if (current) await post("/__test/clerk/revoke", { sessionId: current.sessionId });
      set(null);
    },
  };

  window.addEventListener("storage", (event) => {
    if (event.key !== KEY) return;
    current = read();
    emit();
  });

  window.Clerk = Clerk;
})();
