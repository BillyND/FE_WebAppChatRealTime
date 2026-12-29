import { PASSWORD, expect, picture, test } from "./fixtures.js";

test("sign up, sign in, wrong password, redirects and sign out", async ({ person }) => {
  const { page, context } = await person("seed", { signedIn: false });
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("link", { name: /Register now/ }).click();
  await expect(page).toHaveURL(/\/register$/);

  const email = `new-${Date.now()}@example.com`;
  await page.getByRole("button", { name: "SIGN UP" }).click();
  await expect(page.getByText("Please enter a valid email address.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Username").fill("new_person");
  await page.getByLabel("Password", { exact: true }).fill("short");
  await page.getByRole("button", { name: "SIGN UP" }).click();
  await expect(page.getByText("Password must be at least 8 characters.")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  // Enter submits the form.
  await page.getByLabel("Password", { exact: true }).press("Enter");
  await expect(page.getByText("Registration successful!")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  await page.getByRole("button", { name: "SIGN IN" }).click();
  await expect(page.getByText("Incorrect email or password!")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "SIGN IN" }).click();
  await expect(page.getByText("What are you thinking?")).toBeVisible();

  const cookie = (await context.cookies()).find((c) => c.name === "sid");
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect(await page.evaluate(() => document.cookie + JSON.stringify(localStorage))).not.toContain(cookie.value);

  await page.goto("/login");
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/message");
  await expect(page).toHaveURL(/\/login$/);
});

test("forgot password: the mailed link sets a new password", async ({ person }) => {
  const { page, email, context } = await person("forgot", { signedIn: false });
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Forgot password" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "SEND RESET LINK" }).click();
  await expect(page.getByRole("status").filter({ hasText: "reset link is on its way" })).toBeVisible();

  let link;
  await expect
    .poll(async () => {
      const mails = await (await context.request.get("/__test/mail")).json();
      link = mails.find((m) => m.to.includes(email))?.raw.match(/http:\/\/localhost:\d+\/reset-password#token=[\w-]+/)?.[0];
      return link;
    })
    .toBeTruthy();
  await page.goto(link);
  await page.getByLabel("Password", { exact: true }).fill("a fresh new password");
  await page.getByRole("button", { name: "SAVE PASSWORD" }).click();
  await expect(page.getByText("Password changed. Please sign in.")).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("a fresh new password");
  await page.getByRole("button", { name: "SIGN IN" }).click();
  await expect(page.getByText("What are you thinking?")).toBeVisible();
});

test("theme, report problem and keyboard use", async ({ person }) => {
  const { page } = await person("prefs");
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("switch", { name: "Light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Report problem" }).click();
  const dialog = page.getByRole("dialog", { name: "What's your problem?" });
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Detail problem cannot be left blank!")).toBeVisible();
  await dialog.getByLabel("Describe your problem").fill("the thing is broken");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Thanks for your information!")).toBeVisible();
  await expect(dialog).toBeHidden();

  // Navigation works with the keyboard alone.
  await page.getByRole("button", { name: "Search", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/search$/);
  await expect(page).toHaveTitle("Search");
});

test("edit profile with a new picture, see the info card", async ({ person }) => {
  const { page, email, context } = await person("prof", { phone: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole("button", { name: "Edit profile" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input[type=file]").setInputFiles(picture(900, 1400));
  await expect(dialog.locator("img.avatar")).toHaveAttribute("src", /^blob:/);
  await dialog.getByLabel("User name").fill("Renamed Person");
  await dialog.getByLabel("Story").fill("my new story");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Profile updated")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Renamed Person");
  await expect(page.getByText("my new story")).toBeVisible();
  await expect(page.locator(".wrap-detail-user img.avatar")).toHaveAttribute("src", /\/avatar\//);

  // The browser shrank the picture before uploading it straight to the image host.
  const { uploads } = await (await context.request.get("/__test/stats")).json();
  const upload = uploads.filter((u) => u.action === "upload").at(-1);
  expect(Math.max(upload.width, upload.height)).toBeLessThanOrEqual(512);

  await page.getByRole("button", { name: "Renamed Person" }).click();
  await expect(page.getByRole("dialog").getByText("Time to join")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "View picture full screen" }).click();
  await expect(page.locator(".ant-image-preview-img")).toBeVisible();
  await page.keyboard.press("Escape");
});
