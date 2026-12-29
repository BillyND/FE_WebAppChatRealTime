// Every screen at 360 px and on a computer, light and dark: nothing overflows sideways and an
// automated accessibility scan finds nothing serious.
import AxeBuilder from "@axe-core/playwright";
import { expect, picture, test, uid } from "./fixtures.js";

const LONG = "A very long word " + "x".repeat(140);

for (const phone of [true, false]) {
  for (const theme of ["light", "dark"]) {
    test(`${phone ? "360 px phone" : "computer"}, ${theme}: layout and accessibility`, async ({ person }) => {
      const me = await person("look", { phone });
      const friend = await person("friend_with_name");
      await friend.api("PATCH", "/me", { username: "A rather long display name for one person", about: LONG });
      const { post } = await friend.api("POST", "/posts", { description: `${LONG} https://example.com/${"y".repeat(120)}` });
      await friend.api("POST", `/posts/${post.id}/comments`, { content: LONG, clientId: uid() });
      await friend.api("POST", `/conversations/with/${me.id}/messages`, { clientId: uid(), text: LONG });
      await me.api("POST", `/conversations/with/${friend.id}/messages`, { clientId: uid(), text: "short answer" });
      await me.page.addInitScript((value) => localStorage.setItem("sc-theme", value), theme);

      const findings = [];
      const check = async (name) => {
        await me.page.waitForTimeout(400);
        const overflow = await me.page.evaluate(() => {
          const wide = [...document.querySelectorAll("#root *, .ant-modal *")].filter((el) => {
            if (el.closest(".attachments, .ant-image, .connection-banner")) return false;
            const box = el.getBoundingClientRect();
            return box.width > 0 && box.right > window.innerWidth + 1;
          });
          return wide.slice(0, 3).map((el) => `${el.tagName}.${String(el.className).slice(0, 60)}`);
        });
        if (overflow.length) findings.push(`${name}: wider than the screen: ${overflow.join(", ")}`);
        const scan = await new AxeBuilder({ page: me.page }).withTags(["wcag2a", "wcag2aa"]).analyze();
        for (const violation of scan.violations.filter((v) => ["serious", "critical"].includes(v.impact))) {
          findings.push(`${name}: ${violation.id} (${violation.nodes.length}) ${violation.nodes[0].target.join(" ")} :: ${violation.nodes[0].failureSummary.split("\n")[1]?.trim()}`);
        }
      };

      await me.page.goto("/");
      await expect(me.page.getByRole("article").first()).toBeVisible();
      await check("home");
      await me.page.getByRole("button", { name: "Settings" }).click();
      await check("settings menu");
      await me.page.mouse.click(5, 300);
      await me.page.getByRole("article").first().getByRole("button", { name: "Comments" }).click();
      await expect(me.page.getByRole("dialog")).toBeVisible();
      await check("comments");
      await me.page.keyboard.press("Escape");
      await me.page.getByRole("button", { name: "New post" }).click();
      await me.page.getByRole("dialog").locator("input[type=file]").setInputFiles(picture(1200, 500));
      await check("new post");
      await me.page.keyboard.press("Escape");
      await me.page.goto("/search");
      await expect(me.page.getByText(/follower/).first()).toBeVisible();
      await check("search");
      await me.page.getByLabel("Search people").fill("rather long");
      await expect(me.page.locator(".wrap-preview-search").getByText(/follower/).first()).toBeVisible();
      await check("search preview");
      await me.page.goto(`/user?id=${friend.id}`);
      await expect(me.page.getByRole("article").first()).toBeVisible();
      await check("other profile");
      await me.page.goto("/user");
      await me.page.getByRole("button", { name: "Edit profile" }).click();
      await check("edit profile");
      await me.page.goto("/message");
      await expect(me.page.locator(".item-preview-conversation").first()).toBeVisible();
      await check("conversation list");
      await me.page.goto(`/message?receiverId=${friend.id}`);
      await expect(me.page.getByRole("log")).toContainText("short answer");
      await check("chat");
      await me.page.getByRole("button", { name: "Conversation color" }).click();
      await check("colors");

      expect(findings).toEqual([]);
    });
  }
}

test("sign-in screens: layout, accessibility and what the first visit downloads", async ({ person }) => {
  const guest = await person("guest", { phone: true, signedIn: false });
  const sizes = {};
  guest.page.on("requestfinished", async (request) => {
    const { responseBodySize } = await request.sizes();
    const type = request.resourceType();
    sizes[type] = (sizes[type] || 0) + responseBodySize;
  });
  for (const path of ["/login", "/register", "/forgot-password", "/reset-password"]) {
    await guest.page.goto(path);
    await expect(guest.page.getByRole("heading", { level: 1 })).toBeVisible();
    const scan = await new AxeBuilder({ page: guest.page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(scan.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${path} ${v.id} ${v.nodes[0].target}`)).toEqual([]);
    expect(await guest.page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
  console.log("bytes downloaded by type, four sign-in screens, uncompressed server:", JSON.stringify(sizes));
});

test("empty states sit inside the page margins on a phone", async ({ person }) => {
  const me = await person("empty", { phone: true });
  await me.page.goto("/user");
  const box = await me.page.getByRole("button", { name: "Start creating your first post" }).boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(16);
  expect(Math.abs(box.x + box.width / 2 - 180)).toBeLessThanOrEqual(2);
});
