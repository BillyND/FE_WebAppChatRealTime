// A deployment removes the previous build's files. A tab still running that build then fails to load
// its next screen; reloading once brings it up to date.
const KEY = "sc-reloaded";
const AGAIN_AFTER = 60_000;
const LOAD_ERROR = /dynamically imported module|module script failed|unable to preload/i;

export const isLoadError = (error) => LOAD_ERROR.test(String(error?.message));

let checking = false;

export async function reloadForNewBuild() {
  if (checking) return;
  checking = true;
  try {
    // At most once for this build, and never twice in a minute. Without storage there is no way to
    // tell, so nothing is reloaded rather than risking a loop.
    const last = JSON.parse(sessionStorage.getItem(KEY));
    if (last && (last.build === import.meta.url || Date.now() - last.at < AGAIN_AFTER)) return;
    // Offline, a reload would swap the running app for the browser's error page.
    const page = await fetch("/index.html", { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (!page.ok) return;
    sessionStorage.setItem(KEY, JSON.stringify({ build: import.meta.url, at: Date.now() }));
    location.reload();
  } catch {
    // unreachable or no storage: the screen shows its own message
  } finally {
    checking = false;
  }
}
