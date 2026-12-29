// Sign-in through Clerk in the browser. Clerk's script is replaced by a small stand-in; the server
// verifies its tokens with the official library exactly as it does with the real service.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const BASE = "http://localhost:3009";
test.use({ baseURL: BASE });

const fakeClerk = async (context) => {
  await context.route("https://fake.clerk.accounts.dev/**", (route) => {
    const url = route.request().url();
    const headers = { "access-control-allow-origin": "*" };
    if (url.includes("/clerk.browser.js")) return route.fulfill({ path: "tests/e2e/fake-clerk-js.js", contentType: "text/javascript", headers });
    if (url.includes("/ui.browser.js")) return route.fulfill({ body: "window.__internal_ClerkUICtor = class {};", contentType: "text/javascript", headers });
    return route.abort();
  });
};

let problems;
let contexts;
test.beforeEach(() => {
  problems = [];
  contexts = [];
});
test.afterEach(async () => {
  await Promise.all(contexts.map((context) => context.close()));
  // Includes Content Security Policy violations.
  expect(problems).toEqual([]);
});

async function browserFor(browser, { phone = false, clerk = true } = {}) {
  const context = await browser.newContext({ baseURL: BASE, ...(phone ? { viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }) });
  contexts.push(context);
  if (clerk) await fakeClerk(context);
  context.on("page", (page) => {
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => message.type() === "error" && !/Failed to load resource/.test(message.text()) && problems.push(message.text()));
  });
  return { context, page: await context.newPage() };
}

async function signIn(page, email) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
}

const home = (page) => page.getByText("What are you thinking?");
const unique = (name) => `${name}-${Date.now()}@example.com`;

test("a new person signs in, keeps the session across reloads and signs out everywhere", async ({ browser }) => {
  const { page, context } = await browserFor(browser, { phone: true });
  const email = unique("newcomer");
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Used it before?")).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(scan.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id)).toEqual([]);

  await signIn(page, email);
  await expect(home(page)).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === "sid");
  expect(cookie).toMatchObject({ httpOnly: true });
  // The cookie is short: five minutes.
  expect(cookie.expires - Date.now() / 1000).toBeLessThanOrEqual(301);
  await page.reload();
  await expect(home(page)).toBeVisible();

  const second = await context.newPage();
  await second.goto("/search");
  await expect(second.getByLabel("Search people")).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(second).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Email address")).toBeVisible();
  expect((await context.cookies()).filter((c) => c.name === "sid" && c.value)).toEqual([]);
});

test("someone who used the old app gets their account back, and live updates work", async ({ browser }) => {
  const friend = await browserFor(browser);
  const email = unique("oldtimer");
  await signIn(friend.page, unique("friend"));
  await expect(home(friend.page)).toBeVisible();

  // The old account exists before this person ever meets Clerk.
  const old = await browserFor(browser);
  const headers = { "x-requested-with": "connectify" };
  const created = await old.context.request.post("/__test/legacy", { headers, data: { email, username: "old_timer", post: `written long ago by ${email}` } });
  expect(created.ok()).toBeTruthy();

  await signIn(old.page, email);
  await expect(old.page.getByRole("article").filter({ hasText: `written long ago by ${email}` })).toContainText("old_timer");

  // A message from the friend arrives live over the stream opened with the exchanged cookie.
  const { id } = await created.json();
  await old.page.goto("/message");
  await expect(old.page.getByText("No conversations yet.")).toBeVisible();
  await friend.page.goto(`/message?receiverId=${id}`);
  await friend.page.getByLabel("Message", { exact: true }).fill("welcome back");
  await friend.page.getByLabel("Message", { exact: true }).press("Enter");
  await expect(old.page.locator(".item-preview-conversation")).toContainText("welcome back");
});

test("an unverified e-mail is told why and can sign out", async ({ browser }) => {
  const { page } = await browserFor(browser);
  await signIn(page, unique("unverified"));
  await expect(page.getByRole("alert")).toContainText("Verify your e-mail address first");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("a session ended at Clerk ends here too", async ({ browser }) => {
  const { page, context } = await browserFor(browser);
  const email = unique("revoked");
  await signIn(page, email);
  await expect(home(page)).toBeVisible();
  await context.request.post("/__test/clerk/end-all", { data: { email } });
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("an expired cookie is renewed from Clerk without the person noticing", async ({ browser }) => {
  const { page, context } = await browserFor(browser);
  await signIn(page, unique("renew"));
  await expect(home(page)).toBeVisible();
  await context.clearCookies({ name: "sid" });
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByLabel("Search people")).toBeVisible();
  await expect(page.locator("#list-all-user").getByText(/follower/).first()).toBeVisible();
  await expect(page).toHaveURL(/\/search$/);
});

test("switching to another account in the same browser replaces everything", async ({ browser }) => {
  const { page, context } = await browserFor(browser);
  await signIn(page, unique("first"));
  await expect(home(page)).toBeVisible();
  const other = unique("second");
  // Another tab changes who is signed in at Clerk while this one has a live stream open.
  const tab = await context.newPage();
  await tab.goto("/");
  await expect(home(tab)).toBeVisible();
  // The first tab notices and reloads itself as the other account.
  const reloaded = page.waitForEvent("load");
  await tab.evaluate(async (email) => {
    const signedIn = await (await fetch("/__test/clerk/sign-in", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) })).json();
    localStorage.setItem("fake-clerk", JSON.stringify(signedIn));
  }, other);
  await reloaded;
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByText(other)).toBeVisible();
});

test("when Clerk cannot be reached the screen says so", async ({ browser }) => {
  const { page, context } = await browserFor(browser, { clerk: false });
  await context.route("https://fake.clerk.accounts.dev/**", (route) => route.abort());
  await page.goto("/login");
  await expect(page.getByRole("alert")).toContainText("could not be reached", { timeout: 30_000 });
  problems = [];
});

test("signing out while Clerk is still loading really signs out", async ({ browser }) => {
  const { page, context } = await browserFor(browser);
  await signIn(page, unique("early"));
  await expect(home(page)).toBeVisible();
  // Clerk's script now takes a while, and the sign-out address is opened right away.
  await context.route("**/clerk.browser.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    await route.fallback();
  });
  await page.goto("/logout");
  await expect(page).toHaveURL(/\/login$/, { timeout: 20_000 });
  await expect(page.getByLabel("Email address")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Email address")).toBeVisible();
});
