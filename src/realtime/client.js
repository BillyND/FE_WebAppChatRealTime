// Live updates. Among all tabs of one account a single "leader" holds the connection and passes
// events to the others. It connects only while some tab is visible and in use; when the stream
// keeps failing it falls back to asking now and then. Nothing is lost in between: the last position
// is remembered and replayed, and if that is no longer possible the screen is refetched.

const HIDDEN_GRACE = 60_000;
const IDLE_LIMIT = 10 * 60_000;
const POLL_EVERY = 20_000;
const SSE_RETRY_AFTER = 120_000;
/** No byte for this long means a dead connection (the server pings every 15 s). */
const SILENCE_LIMIT = 45_000;

export function startRealtime({ userId, onEvent, onPresence, onResync, onStatus, checkSession }) {
  const cursorKey = `sc-cursor:${userId}`;
  const channel = "BroadcastChannel" in window ? new BroadcastChannel(`sc-live:${userId}`) : null;
  const seen = new Set();
  let stopped = false;
  let leading = false;
  let release = null;
  let lockWait = null;
  let source = null;
  let failures = 0;
  let timers = {};
  let hiddenAt = document.visibilityState === "hidden" ? Date.now() : 0;
  let activeAt = Date.now();
  let lastOnline = null;

  const share = (message) => channel?.postMessage(message);
  const clear = (name) => {
    clearTimeout(timers[name]);
    delete timers[name];
  };
  const saveCursor = (cursor) => cursor && localStorage.setItem(cursorKey, cursor);

  function accept(event) {
    if (seen.has(event.eid)) return;
    seen.add(event.eid);
    if (seen.size > 2_000) seen.delete(seen.values().next().value);
    onEvent(event, leading);
  }
  const handlers = {
    update: (data) => accept(data),
    presence: (data) => {
      lastOnline = data.online;
      onPresence(data.online);
    },
    resync: () => onResync(),
    status: (data) => onStatus(data.value),
  };
  const emit = (kind, data) => {
    handlers[kind](data);
    share({ kind, data });
  };

  // ---------------- leader: the actual connection

  function watchSilence() {
    clear("silence");
    timers.silence = setTimeout(() => reconnect(true), SILENCE_LIMIT);
  }

  function closeSource() {
    source?.close();
    source = null;
    clear("silence");
  }

  function reconnect(failed) {
    closeSource();
    clear("retry");
    if (!leading) return;
    if (failed) failures += 1;
    if (failures >= 3) return startPolling();
    if (failures) emit("status", { value: "connecting" });
    timers.retry = setTimeout(connect, failed ? Math.min(1_000 * 2 ** failures, 10_000) : 0);
  }

  function connect() {
    if (!leading || source || !navigator.onLine) return;
    const cursor = localStorage.getItem(cursorKey);
    source = new EventSource(`/api/events${cursor ? `?lastEventId=${encodeURIComponent(cursor)}` : ""}`);
    const on = (name, handle) =>
      source.addEventListener(name, (message) => {
        watchSilence();
        handle(JSON.parse(message.data), message.lastEventId);
      });
    on("ready", (data, id) => {
      failures = 0;
      clear("poll");
      clear("sseRetry");
      saveCursor(id);
      emit("status", { value: "live" });
      if (!data.resumed) emit("resync");
    });
    on("update", (data, id) => {
      emit("update", data);
      saveCursor(id);
    });
    on("presence", (data) => emit("presence", data));
    on("ping", (_data, id) => saveCursor(id));
    // The server ends the stream before the platform limit: reconnect at once.
    on("bye", (_data, id) => {
      saveCursor(id);
      reconnect(false);
    });
    source.onerror = () => {
      // EventSource hides the status code; an expired session is found by asking.
      checkSession();
      reconnect(true);
    };
    watchSilence();
  }

  function startPolling() {
    emit("status", { value: "polling" });
    const tick = async () => {
      if (!leading) return;
      try {
        const cursor = localStorage.getItem(cursorKey);
        const response = await fetch(`/api/events/poll${cursor ? `?after=${encodeURIComponent(cursor)}` : ""}`, { signal: AbortSignal.timeout(15_000) });
        if (response.status === 401) checkSession();
        if (response.ok) {
          const data = await response.json();
          if (data.reset) emit("resync");
          data.events.forEach((event) => emit("update", event));
          emit("presence", { online: data.online });
          saveCursor(data.cursor);
        }
      } catch {
        // try again next time
      }
      clear("poll");
      if (leading) timers.poll = setTimeout(tick, POLL_EVERY);
    };
    clear("poll");
    tick();
    clear("sseRetry");
    timers.sseRetry = setTimeout(() => {
      failures = 2;
      clear("poll");
      connect();
    }, SSE_RETRY_AFTER);
  }

  // ---------------- leadership

  const isActive = () => (!hiddenAt || Date.now() - hiddenAt < HIDDEN_GRACE) && Date.now() - activeAt < IDLE_LIMIT;

  function lead() {
    leading = true;
    failures = 0;
    connect();
  }

  function stepDown() {
    leading = false;
    closeSource();
    Object.keys(timers).filter((name) => name !== "activity").forEach(clear);
  }

  function update() {
    if (stopped) return;
    const wanted = isActive();
    if (!navigator.locks || !channel) {
      // Very old browser: every tab connects by itself.
      if (wanted && !leading) lead();
      else if (!wanted && leading) stepDown();
      return;
    }
    if (wanted && !leading && !lockWait) {
      lockWait = new AbortController();
      navigator.locks
        .request(`sc-live:${userId}`, { signal: lockWait.signal }, () => {
          lockWait = null;
          if (stopped || !isActive()) return;
          lead();
          return new Promise((resolve) => (release = resolve));
        })
        .catch(() => {});
    } else if (!wanted) {
      lockWait?.abort();
      lockWait = null;
      if (leading) {
        stepDown();
        release?.();
      }
    }
  }

  const schedule = () => {
    clear("activity");
    timers.activity = setTimeout(() => {
      update();
      schedule();
    }, 10_000);
  };

  function onVisibility() {
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      return;
    }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    activeAt = Date.now();
    update();
    // A tab left in the background may have been frozen: fetch what is on screen again.
    if (away > HIDDEN_GRACE) onResync();
  }

  function onInput() {
    const idle = Date.now() - activeAt > IDLE_LIMIT;
    activeAt = Date.now();
    if (idle) {
      update();
      onResync();
    }
  }

  const onOnline = () => {
    failures = 0;
    if (leading) reconnect(false);
    else update();
    onResync();
  };
  const onOffline = () => leading && closeSource();

  if (channel) {
    channel.onmessage = ({ data: { kind, data } }) => {
      if (kind === "hello") {
        // A new tab asks who is online.
        if (leading && lastOnline) share({ kind: "presence", data: { online: lastOnline } });
        return;
      }
      handlers[kind]?.(data);
    };
    share({ kind: "hello" });
  }

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  const inputs = ["pointerdown", "keydown", "pointermove", "wheel", "touchstart"];
  inputs.forEach((name) => window.addEventListener(name, onInput, { passive: true }));
  update();
  schedule();

  return function stop() {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    inputs.forEach((name) => window.removeEventListener(name, onInput));
    lockWait?.abort();
    stepDown();
    release?.();
    clear("activity");
    channel?.close();
  };
}
