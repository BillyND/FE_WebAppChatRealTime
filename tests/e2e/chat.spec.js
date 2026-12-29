import { expect, picture, test, uid } from "./fixtures.js";

const log = (page) => page.getByRole("log");
const bubble = (page, text) => log(page).locator(".wrap-message.text-message").filter({ hasText: text });
const composer = (page) => page.getByLabel("Message", { exact: true });
const send = async (page, text) => {
  await composer(page).fill(text);
  await page.locator(".footer-conversation").getByRole("button", { name: "Send" }).click();
};
const openChat = async (from, to) => {
  await from.page.goto(`/message?receiverId=${to.id}`);
  await expect(composer(from.page)).toBeVisible();
};
const streams = async (person) => (await (await person.context.request.get("/__test/stats")).json()).streams;

test("a conversation between a computer and a phone", async ({ person }) => {
  const alice = await person("alice");
  const bob = await person("bob", { phone: true });

  await bob.page.goto("/");
  await alice.page.goto("/message");
  await expect(alice.page.getByText("No conversations yet.")).toBeVisible();
  await expect(alice.page.getByText("Please select a conversation!")).toBeVisible();

  // Find the person from the message screen.
  await alice.page.getByLabel("Search people to message").fill("zzzz-nobody");
  await expect(alice.page.getByText("No results found.")).toBeVisible();
  await alice.page.getByRole("button", { name: "Clear search" }).click();
  await alice.page.getByLabel("Search people to message").fill(bob.username);
  await alice.page.locator(".item-user").filter({ hasText: bob.username }).click();
  await expect(alice.page).toHaveURL(new RegExp(`receiverId=${bob.id}`));

  // Enter sends; Bob, on the home screen, gets a badge and a title count within two seconds.
  await composer(alice.page).fill("hello bob");
  const started = Date.now();
  await composer(alice.page).press("Enter");
  await expect(bubble(alice.page, "hello bob")).toBeVisible();
  await expect(bob.page.getByRole("button", { name: "Messages, 1 unread" })).toBeVisible();
  expect(Date.now() - started).toBeLessThan(2_500);
  await expect(bob.page).toHaveTitle(/^\(1\)/);
  await expect(alice.page.getByText("Sent", { exact: true })).toBeVisible();

  // Bob opens it from the list: it becomes read, and Alice sees his picture under her message.
  await bob.page.getByRole("button", { name: "Messages, 1 unread" }).click();
  const item = bob.page.locator(".item-preview-conversation").filter({ hasText: alice.username });
  await expect(item).toContainText("hello bob");
  await item.click();
  await expect(bubble(bob.page, "hello bob")).toBeVisible();
  await expect(log(alice.page).getByAltText(`Seen by ${bob.username}`)).toBeVisible();
  await expect(alice.page.locator(".header-conversation")).toContainText("Active now");

  // Typing indicator.
  await composer(bob.page).pressSequentially("typ");
  await expect(alice.page.getByRole("status", { name: "Typing" })).toBeVisible();
  await composer(bob.page).fill("");
  await expect(alice.page.getByRole("status", { name: "Typing" })).toBeHidden();

  // A reply arrives live, in order; Vietnamese and a link are kept as typed.
  const reply = "Chào Alice, xem https://example.com/x nhé";
  await send(bob.page, reply);
  await expect(bubble(alice.page, "Chào Alice")).toBeVisible();
  await expect(bubble(alice.page, "Chào Alice").getByRole("link")).toHaveAttribute("href", "https://example.com/x");
  await expect(alice.page.locator(".item-preview-conversation").first()).toContainText("Chào Alice");

  // Two photos with a caption, one removed before sending a third.
  const pick = alice.page.locator(".footer-conversation input[type=file]");
  await pick.setInputFiles([picture(800, 600, "one.png"), picture(600, 800, "two.png")]);
  await expect(alice.page.locator(".attachments li")).toHaveCount(2);
  await alice.page.getByRole("button", { name: "Remove two.png" }).click();
  await pick.setInputFiles([picture(500, 500, "three.png")]);
  await composer(alice.page).fill("two photos");
  await composer(alice.page).press("Enter");
  await expect(log(bob.page).getByAltText("Photo message")).toHaveCount(2);
  await expect.poll(() => log(bob.page).getByAltText("Photo message").first().evaluate((el) => el.naturalWidth)).toBeGreaterThan(0);
  await expect(bubble(bob.page, "two photos")).toBeVisible();
  await log(bob.page).getByRole("button", { name: "View photo full screen" }).first().click();
  await expect(bob.page.locator(".ant-image-preview-img")).toBeVisible();
  await bob.page.keyboard.press("Escape");

  // No more than five at once.
  await pick.setInputFiles(Array.from({ length: 6 }, (_, i) => picture(50, 50, `p${i}.png`)));
  await expect(alice.page.locator(".attachments li")).toHaveCount(5);
  await expect(alice.page.getByText("The photo limit has been reached.")).toBeVisible();
  await expect(alice.page.getByRole("button", { name: "Add photos" })).toBeDisabled();
  for (let i = 0; i < 5; i++) await alice.page.locator(".attachment-remove").first().click();

  // Drag and drop.
  const transfer = await alice.page.evaluateHandle(async () => {
    const data = new DataTransfer();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve));
    data.items.add(new File([blob], "dropped.png", { type: "image/png" }));
    return data;
  });
  await log(alice.page).dispatchEvent("dragenter", { dataTransfer: transfer });
  await expect(alice.page.getByText("Drop your photos here to upload")).toBeVisible();
  await log(alice.page).dispatchEvent("drop", { dataTransfer: transfer });
  await expect(alice.page.locator(".attachments li")).toHaveCount(1);
  await alice.page.getByRole("button", { name: "Remove dropped.png" }).click();

  // Colour, changed by one side, applies to both.
  await alice.page.getByRole("button", { name: "Conversation color" }).click();
  const colors = alice.page.getByRole("dialog", { name: "Pick a color for conversation" });
  await colors.getByRole("button", { name: "Color 7" }).click();
  await colors.getByRole("button", { name: "Done" }).click();
  await expect(bubble(bob.page, "Chào Alice")).toHaveCSS("background-color", /.+/);
  await expect(log(bob.page).locator(".text-message.sender").first()).toHaveCSS("background-color", "rgb(175, 78, 145)");

  // Profile shortcuts and the back button on the phone.
  await expect(log(alice.page).getByRole("link", { name: "View profile" })).toBeVisible();
  await bob.page.getByRole("button", { name: "Back to conversations" }).click();
  await expect(bob.page).toHaveURL(/\/message$/);
  await expect(bob.page.locator(".item-preview-conversation")).toHaveCount(1);
});

test("several tabs share one connection; offline, failed sends and retry", async ({ person }) => {
  const alice = await person("tabs");
  const bob = await person("peer");
  const other = await streams(alice);

  await openChat(alice, bob);
  const second = await alice.context.newPage();
  await second.goto(`/message?receiverId=${bob.id}`);
  await openChat(bob, alice);
  // Two people, three tabs, two connections.
  await expect.poll(() => streams(alice)).toBe(other + 2);

  await send(bob.page, "to both tabs");
  await expect(bubble(alice.page, "to both tabs")).toBeVisible();
  await expect(bubble(second, "to both tabs")).toBeVisible();
  // What one tab sends appears in the other.
  await send(second, "from the second tab");
  await expect(bubble(alice.page, "from the second tab")).toBeVisible();
  await expect(bubble(bob.page, "from the second tab")).toBeVisible();

  // Closing the tab that holds the connection hands it over.
  await alice.page.close();
  await send(bob.page, "after the first tab closed");
  await expect(bubble(second, "after the first tab closed")).toBeVisible();
  await expect.poll(() => streams(bob)).toBe(other + 2);

  // Offline: the send fails, can be retried, and nothing is doubled.
  await bob.context.setOffline(true);
  await expect(bob.page.getByRole("status").filter({ hasText: "You're offline" })).toBeVisible();
  await send(bob.page, "sent while offline");
  await expect(log(bob.page).getByText("Not sent.")).toBeVisible();
  await send(second, "missed while bob was offline");
  await bob.context.setOffline(false);
  await expect(bubble(bob.page, "missed while bob was offline")).toBeVisible({ timeout: 15_000 });
  await log(bob.page).getByRole("button", { name: "Retry" }).click();
  await expect(bubble(second, "sent while offline")).toBeVisible();
  await expect(log(bob.page).getByText("Not sent.")).toHaveCount(0);
  await expect(bubble(bob.page, "sent while offline")).toHaveCount(1);
  await expect(bubble(second, "sent while offline")).toHaveCount(1);
});

test("a long history scrolls back page by page", async ({ person }) => {
  const alice = await person("hist", { phone: true });
  const bob = await person("hist2");
  for (let i = 1; i <= 75; i++) await (i % 2 ? alice : bob).api("POST", `/conversations/with/${i % 2 ? bob.id : alice.id}/messages`, { clientId: uid(), text: `line ${i}.` });
  await openChat(alice, bob);
  const rows = log(alice.page).locator(".text-message");
  await expect(rows).toHaveCount(30);
  await expect(bubble(alice.page, "line 75.")).toBeInViewport();
  for (const expected of [60, 75]) {
    await log(alice.page).evaluate((el) => el.scrollTo(0, -el.scrollHeight));
    await expect(rows).toHaveCount(expected);
  }
  await expect(log(alice.page).getByRole("link", { name: "View profile" })).toBeVisible();
  const texts = await rows.locator(".message-text").allTextContents();
  expect(texts).toEqual(Array.from({ length: 75 }, (_, i) => `line ${i + 1}.`));
  await alice.page.getByRole("button", { name: "Back to the latest message" }).click();
  await expect(bubble(alice.page, "line 75.")).toBeInViewport();
});

test("a tab left hidden or idle disconnects, and catches up on return", async ({ person }) => {
  const alice = await person("away");
  const bob = await person("here");
  const base = await streams(alice);
  await alice.page.clock.install();
  await openChat(alice, bob);
  await expect.poll(() => streams(alice)).toBe(base + 1);

  const visibility = (state) =>
    alice.page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);

  await visibility("hidden");
  await alice.page.clock.fastForward("01:20");
  await expect.poll(() => streams(alice)).toBe(base);
  await bob.api("POST", `/conversations/with/${alice.id}/messages`, { clientId: uid(), text: "while you were away" });
  await visibility("visible");
  await expect.poll(() => streams(alice)).toBe(base + 1);
  await expect(bubble(alice.page, "while you were away")).toBeVisible();

  // Visible but untouched for long: disconnect too, until there is input again.
  await alice.page.clock.fastForward("11:00");
  await expect.poll(() => streams(alice)).toBe(base);
  await alice.page.mouse.move(200, 200);
  await alice.page.mouse.move(220, 220);
  await expect.poll(() => streams(alice)).toBe(base + 1);
});

test("when streaming fails repeatedly it falls back to asking", async ({ person }) => {
  const alice = await person("poll");
  const bob = await person("poll2");
  await alice.context.route("**/api/events?*", (route) => route.abort());
  await alice.context.route("**/api/events", (route) => route.abort());
  await openChat(alice, bob);
  const polled = alice.page.waitForResponse(/\/api\/events\/poll/, { timeout: 30_000 });
  await polled;
  await bob.api("POST", `/conversations/with/${alice.id}/messages`, { clientId: uid(), text: "arrives by polling" });
  await expect(bubble(alice.page, "arrives by polling")).toBeVisible({ timeout: 30_000 });
});
