// What a visitor meets around a deployment: missing files, and a tab that still runs the old build.
import { expect, test } from "@playwright/test";

test.use({ baseURL: "http://localhost:3008" });

test("missing files are 404 and never kept, real routes still open the app", async ({ request }) => {
  const page = await request.get("/login");
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(await page.text())[1];
  const real = await request.get(script);
  expect([real.status(), real.headers()["cache-control"]]).toEqual([200, "public, max-age=31536000, immutable"]);

  for (const path of ["/assets/gone-abc123.js", "/assets/gone.css", "/assets/", "/gone.svg", "/gone/deeper.webmanifest"]) {
    const missing = await request.get(path);
    expect([path, missing.status(), missing.headers()["cache-control"]]).toEqual([path, 404, "no-store"]);
    expect(await missing.text()).not.toContain("<div id=\"root\">");
  }
  for (const path of ["/", "/login", "/login/factor-one", "/register", "/user?id=0123456789abcdef01234567", "/message?receiverId=0123456789abcdef01234567", "/search"]) {
    const route = await request.get(path);
    expect([path, route.status(), route.headers()["content-type"]]).toEqual([path, 200, expect.stringContaining("text/html")]);
    expect(route.headers()["cache-control"]).not.toContain("immutable");
    expect(route.headers()["content-security-policy"]).toContain("default-src 'self'");
  }
  for (const path of ["/favicon.svg", "/site.webmanifest", "/icon-192.png"]) expect((await request.get(path)).status()).toBe(200);
});

/** Signs in on a fresh page and counts how often the document is loaded. */
async function signedIn(context) {
  const email = `build-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const headers = { "x-requested-with": "connectify" };
  await context.request.post("/api/auth/register", { headers, data: { email, username: "builder", password: "correct horse battery" } });
  await context.request.post("/api/auth/login", { headers, data: { email, password: "correct horse battery" } });
  const page = await context.newPage();
  const loads = { count: 0 };
  page.on("load", () => (loads.count += 1));
  await page.goto("/");
  await expect(page.getByText("What are you thinking?")).toBeVisible();
  return { page, loads };
}

const openSearch = (page) => page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Search" }).click();

test("a tab on the old build reloads once and carries on", async ({ context }) => {
  const { page, loads } = await signedIn(context);
  // The screen's file is gone, as after a deployment; the reloaded page gets the new one.
  let asked = 0;
  await context.route("**/assets/SearchScreen.*.js", (route) => (asked++ ? route.fallback() : route.fulfill({ status: 404, body: "NOT_FOUND" })));
  await openSearch(page);
  await expect(page.getByLabel("Search people")).toBeVisible();
  await expect(page).toHaveURL(/\/search$/);
  expect(loads.count).toBe(2);
});

test("a file that stays broken reloads only once, then says so", async ({ context }) => {
  const { page, loads } = await signedIn(context);
  await context.route("**/assets/SearchScreen.*.js", (route) => route.fulfill({ status: 404, body: "NOT_FOUND" }));
  await openSearch(page);
  await expect(page.getByText("Something went wrong on this screen.")).toBeVisible();
  await expect.poll(() => loads.count).toBe(2);
  await page.waitForTimeout(2_500);
  expect(loads.count).toBe(2);
  // The rest of the app still works.
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Home" }).click();
  await expect(page.getByText("What are you thinking?")).toBeVisible();
});

test("offline nothing reloads and the app stays on screen", async ({ context }) => {
  const { page, loads } = await signedIn(context);
  await context.setOffline(true);
  await openSearch(page);
  await expect(page.getByText("Something went wrong on this screen.")).toBeVisible();
  // A dialog whose code was never downloaded closes with a message instead of blanking the app.
  await page.getByRole("button", { name: "New post" }).click();
  await expect(page.getByText("This couldn't be opened.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(loads.count).toBe(1);
});
