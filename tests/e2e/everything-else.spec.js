import { PASSWORD, expect, test, uid } from "./fixtures.js";

const say = (from, to, text) => from.api("POST", `/conversations/with/${to.id}/messages`, { clientId: uid(), text });

test("menu buttons, profile links, sound and presence", async ({ person }) => {
  const alice = await person("menu");
  const bob = await person("bell");
  // Count how often a sound is asked for.
  await alice.page.addInitScript(() => {
    window.__rings = 0;
    HTMLMediaElement.prototype.play = function () {
      window.__rings += 1;
      return Promise.resolve();
    };
  });
  for (let i = 0; i < 12; i++) await bob.api("POST", "/posts", { description: `menu filler ${i} ${uid()}` });

  await alice.page.goto("/");
  await expect(alice.page.getByRole("article").first()).toBeVisible();
  const home = alice.page.locator("#home-screen");
  for (const name of ["Home", "logo"]) {
    await home.evaluate((el) => el.scrollTo(0, 600));
    if (name === "logo") await alice.page.locator(".icon-logo").click();
    else await alice.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Home" }).click();
    await expect.poll(() => home.evaluate((el) => el.scrollTop)).toBe(0);
  }

  // Bob is not online yet; he appears and later disappears.
  const bobPost = alice.page.getByRole("article").filter({ hasText: bob.username }).first();
  await expect(bobPost.getByTitle("Active now")).toHaveCount(0);
  await bob.page.goto("/");
  await expect(bobPost.getByTitle("Active now")).toBeVisible();

  await say(bob, alice, "ding");
  await expect(alice.page.getByRole("button", { name: "Messages, 1 unread" })).toBeVisible();
  await expect.poll(() => alice.page.evaluate(() => window.__rings)).toBe(1);
  await expect(alice.page).toHaveTitle("(1) Social Connectify");

  await alice.page.getByRole("button", { name: "New post" }).click();
  await expect(alice.page.getByRole("dialog", { name: "Create post" })).toBeVisible();
  await alice.page.keyboard.press("Escape");
  await expect(alice.page.getByRole("dialog")).toHaveCount(0);

  await bobPost.getByRole("link", { name: bob.username }).click();
  await expect(alice.page).toHaveURL(new RegExp(`/user\\?id=${bob.id}`));
  await alice.page.getByRole("button", { name: "Profile" }).click();
  await expect(alice.page.getByRole("button", { name: "Edit profile" })).toBeVisible();

  await bob.page.close();
  await alice.page.goto("/message");
  await expect(alice.page.locator(".item-preview-conversation").getByTitle("Active now")).toHaveCount(0, { timeout: 15_000 });
});

test("two devices of one account stay in step, and signing out reaches every tab", async ({ person, browser, baseURL }) => {
  const alice = await person("multi");
  const bob = await person("friend");
  await say(bob, alice, "read me somewhere");

  const phone = await browser.newContext({ baseURL, viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const phonePage = await phone.newPage();
  await phonePage.goto("/login");
  await phonePage.getByLabel("Email").fill(alice.email);
  await phonePage.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await phonePage.getByRole("button", { name: "SIGN IN" }).tap();
  await expect(phonePage.getByRole("button", { name: "Messages, 1 unread" })).toBeVisible();

  await alice.page.goto("/");
  await expect(alice.page.getByRole("button", { name: "Messages, 1 unread" })).toBeVisible();
  await phonePage.goto(`/message?receiverId=${bob.id}`);
  await expect(phonePage.getByRole("log")).toContainText("read me somewhere");
  await expect(alice.page.getByRole("button", { name: "Messages", exact: true })).toBeVisible();
  await expect(alice.page).toHaveTitle("Social Connectify");

  // On the phone the back arrow counts other unread chats.
  const carl = await person("carl");
  await say(carl, alice, "another one");
  await expect(phonePage.getByRole("button", { name: "Back to conversations" })).toContainText("1");

  // Same browser, second tab: signing out in one signs the other out.
  const second = await alice.context.newPage();
  await second.goto("/search");
  await alice.page.goto("/logout");
  await expect(alice.page).toHaveURL(/\/login$/);
  await expect(second).toHaveURL(/\/login$/);
  // The phone has its own session and stays in.
  await phonePage.reload();
  await expect(phonePage.getByRole("log")).toBeVisible();
  await phone.close();
});

test("a password reset throws every signed-in screen back to sign in", async ({ person }) => {
  const alice = await person("kicked");
  const other = await person("resetter", { signedIn: false });
  await alice.page.goto("/");
  await expect(alice.page.getByText("What are you thinking?")).toBeVisible();
  await other.api("POST", "/auth/forgot-password", { email: alice.email });
  let token;
  await expect
    .poll(async () => {
      const mails = await (await other.context.request.get("/__test/mail")).json();
      token = mails.find((m) => m.to.includes(alice.email))?.raw.match(/#token=([\w-]+)/)?.[1];
      return token;
    })
    .toBeTruthy();
  await other.api("POST", "/auth/reset-password", { token, password: "completely different" });
  await expect(alice.page).toHaveURL(/\/login$/, { timeout: 15_000 });
});

test("a failed load says so and can be retried", async ({ person }) => {
  const alice = await person("flaky");
  await alice.context.route("**/api/posts?*", (route) => route.abort("internetdisconnected"));
  await alice.context.route("**/api/conversations?*", (route) => route.abort("internetdisconnected"));
  await alice.context.route("**/api/conversations", (route) => route.abort("internetdisconnected"));
  await alice.page.goto("/");
  await expect(alice.page.getByText("Could not load posts.")).toBeVisible();
  await alice.context.unroute("**/api/posts?*");
  await alice.page.getByRole("button", { name: "Try again" }).click();
  await expect(alice.page.getByText("Could not load posts.")).toHaveCount(0);
  await alice.page.goto("/message");
  await expect(alice.page.getByText("Could not load conversations.")).toBeVisible();
  await alice.page.goto("/user?id=000000000000000000000000");
  await expect(alice.page.getByText("This person does not exist.")).toBeVisible();
  await alice.page.goto("/message?receiverId=000000000000000000000000");
  await expect(alice.page).toHaveURL(/\/message$/);
});
