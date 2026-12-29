import { expect, picture, test, uid } from "./fixtures.js";

const post = (page, text) => page.getByRole("article").filter({ hasText: text }).first();

test("posts, likes and comments, seen live by other people", async ({ person }) => {
  const alice = await person("alice");
  const bob = await person("bob", { phone: true });
  const carol = await person("carol");
  const text = `Sunset ${uid()} https://example.com/page`;

  await bob.page.goto("/");
  await carol.page.goto("/");
  await alice.page.goto("/");

  // Create with a picture.
  await alice.page.getByRole("button", { name: "Post", exact: true }).click();
  const composer = alice.page.getByRole("dialog", { name: "Create post" });
  await expect(composer.getByRole("button", { name: "Post", exact: true })).toBeDisabled();
  await composer.getByLabel("Post text").fill(text + "\n<img src=x onerror=alert(1)>");
  await composer.locator("input[type=file]").setInputFiles(picture());
  await composer.getByRole("button", { name: "Remove picture" }).click();
  await composer.locator("input[type=file]").setInputFiles(picture());
  await composer.getByRole("button", { name: "Post", exact: true }).click();
  await expect(alice.page.getByText("Create post success!")).toBeVisible();

  const mine = post(alice.page, text);
  await expect(mine).toContainText("<img src=x onerror=alert(1)>");
  await expect(mine.getByRole("link", { name: "https://example.com/page" })).toHaveAttribute("rel", /noopener/);
  const image = mine.locator("img.img-post");
  await expect.poll(() => image.evaluate((el) => el.complete && el.naturalWidth > 0)).toBe(true);
  // 2400 px was shrunk to 1600 in the browser before the upload.
  const { uploads } = await (await alice.context.request.get("/__test/stats")).json();
  expect(uploads.filter((u) => u.action === "upload").at(-1)).toMatchObject({ width: 1600, height: 1067 });
  await mine.getByRole("button", { name: "View picture full screen" }).click();
  await expect(alice.page.locator(".ant-image-preview-img")).toBeVisible();
  await alice.page.keyboard.press("Escape");

  await bob.page.reload();
  const seenByBob = post(bob.page, text);
  await expect(seenByBob).toBeVisible();

  // Likes show up live for the author and a third person.
  await seenByBob.getByRole("button", { name: "Like" }).click();
  await expect(seenByBob.getByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "true");
  await expect(mine).toContainText("1 like");
  await carol.page.reload();
  const seenByCarol = post(carol.page, text);
  await seenByCarol.getByRole("button", { name: "Like" }).click();
  await expect(mine).toContainText("2 likes");
  await expect(seenByBob).toContainText("2 likes");
  await seenByCarol.getByRole("button", { name: "Like" }).click();
  await expect(mine).toContainText("1 like");

  // Comments: both have the dialog open.
  await mine.getByRole("button", { name: "Comments" }).click();
  const aliceDialog = alice.page.getByRole("dialog");
  await expect(aliceDialog.getByText("No comments yet.")).toBeVisible();
  await seenByBob.getByRole("button", { name: "Comments" }).click();
  const bobDialog = bob.page.getByRole("dialog");
  await bobDialog.getByLabel("Write a comment").fill("first comment from bob");
  await bobDialog.getByRole("button", { name: "Send" }).click();
  await expect(bobDialog.getByText("first comment from bob")).toBeVisible();
  await expect(aliceDialog.getByText("first comment from bob")).toBeVisible();

  // Alice has no controls on Bob's comment; Bob edits it, cancels once, then deletes it.
  await expect(aliceDialog.getByRole("button", { name: "Edit comment" })).toHaveCount(0);
  await bobDialog.getByRole("button", { name: "Edit comment" }).click();
  await bobDialog.getByLabel("Edit comment").fill("not saved");
  await bobDialog.getByRole("button", { name: "Cancel" }).click();
  await bobDialog.getByRole("button", { name: "Edit comment" }).click();
  await bobDialog.getByLabel("Edit comment").fill("edited by bob");
  await bobDialog.locator(".comment-item").getByRole("button", { name: "Send" }).click();
  await expect(aliceDialog.getByText("edited by bob")).toBeVisible();
  await bobDialog.getByRole("button", { name: "Delete comment" }).click();
  await bob.page.getByRole("dialog", { name: "Delete comments?" }).getByRole("button", { name: "Done" }).click();
  await expect(aliceDialog.getByText("edited by bob")).toHaveCount(0);
  await expect(aliceDialog.getByText("No comments yet.")).toBeVisible();

  // Enter sends from a keyboard.
  await aliceDialog.getByLabel("Write a comment").fill("thanks all");
  await aliceDialog.getByLabel("Write a comment").press("Enter");
  await expect(bobDialog.getByText("thanks all")).toBeVisible();
  await alice.page.keyboard.press("Escape");
  await expect(mine).toContainText("1 comment");
  await mine.getByRole("button", { name: "1 comment" }).click();
  await expect(alice.page.getByRole("dialog").getByText("thanks all")).toBeVisible();
  await alice.page.keyboard.press("Escape");
  await bob.page.keyboard.press("Escape");

  // Edit: Carol sees the new text without reloading; remove the picture too.
  await mine.getByRole("button", { name: "Post options" }).click();
  await alice.page.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = alice.page.getByRole("dialog", { name: "Update post" });
  await expect(editor.getByRole("button", { name: "Update" })).toBeDisabled();
  await editor.getByLabel("Post text").fill(`${text} edited`);
  await editor.getByRole("button", { name: "Remove picture" }).click();
  await editor.getByRole("button", { name: "Update" }).click();
  await expect(alice.page.getByText("Post has been updated")).toBeVisible();
  await expect(seenByCarol).toContainText("edited");
  await expect(seenByCarol.locator("img.img-post")).toHaveCount(0);

  // Hide (only for Bob), then delete (for everyone).
  await seenByBob.getByRole("button", { name: "Post options" }).click();
  await expect(bob.page.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
  await bob.page.getByRole("button", { name: "Hidden" }).click();
  await expect(bob.page.getByText(text)).toHaveCount(0);
  await mine.getByRole("button", { name: "Post options" }).click();
  await alice.page.getByRole("button", { name: "Delete", exact: true }).click();
  await alice.page.getByRole("dialog", { name: "Delete post?" }).getByRole("button", { name: "Done" }).click();
  await expect(alice.page.getByText(text)).toHaveCount(0);
  await expect(carol.page.getByText(text)).toHaveCount(0);
});

test("long feed and long comment lists load page by page", async ({ person }) => {
  const writer = await person("writer");
  const tag = uid();
  for (let i = 1; i <= 24; i++) await writer.api("POST", "/posts", { description: `${tag} number ${i}` });
  await writer.page.goto(`/user?id=${writer.id}`);
  await expect(writer.page.getByRole("article")).toHaveCount(10);
  for (const expected of [20, 24]) {
    await writer.page.locator("#user-screen").evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(writer.page.getByRole("article")).toHaveCount(expected);
  }

  const first = (await writer.api("GET", `/posts?authorId=${writer.id}&limit=1`)).items[0];
  for (let i = 1; i <= 35; i++) await writer.api("POST", `/posts/${first.id}/comments`, { content: `reply ${i}`, clientId: uid() });
  await writer.page.goto(`/user?id=${writer.id}`);
  await writer.page.getByRole("button", { name: "35 comments" }).click();
  const dialog = writer.page.getByRole("dialog");
  await expect(dialog.locator(".comment-item")).toHaveCount(30);
  await dialog.getByRole("button", { name: "View previous comments" }).click();
  await expect(dialog.locator(".comment-item")).toHaveCount(35);
});

test("search people, preview results and follow", async ({ person }) => {
  const seeker = await person("seeker");
  const target = await person("findme", { phone: true });
  await seeker.page.goto("/search");
  const row = seeker.page.locator("#list-all-user").locator(".ant-flex").filter({ hasText: target.username }).first();
  await expect(row).toContainText("0 follower");
  await expect(seeker.page.locator("body")).not.toContainText(target.email);

  const box = seeker.page.getByRole("searchbox").or(seeker.page.getByLabel("Search people"));
  await box.fill(target.username.slice(0, 8));
  const preview = seeker.page.locator(".wrap-preview-search");
  await expect(preview).toContainText(target.username);
  await preview.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(preview.getByRole("button", { name: "Following" })).toBeVisible();
  await expect(preview).toContainText("1 follower");
  await seeker.page.getByRole("button", { name: "Clear search" }).click();
  await expect(preview).toBeHidden();
  await expect(row).toContainText("1 follower");

  // The state survives a reload (the old app lost it).
  await seeker.page.goto(`/user?id=${target.id}`);
  await expect(seeker.page.getByRole("button", { name: "Following" })).toBeVisible();
  await expect(seeker.page.locator("body")).not.toContainText(target.email);
  await expect(seeker.page.getByText("No articles posted yet")).toBeVisible();
  await seeker.page.getByRole("button", { name: "Following" }).click();
  await expect(seeker.page.getByText("Unfollowed")).toBeVisible();
  await expect(seeker.page.locator(".wrap-detail-user")).toContainText("0 follower");
  await seeker.page.getByRole("button", { name: "Message", exact: true }).click();
  await expect(seeker.page).toHaveURL(new RegExp(`/message\\?receiverId=${target.id}`));

  await target.page.goto("/user");
  await target.page.getByRole("button", { name: "Start creating your first post" }).click();
  await expect(target.page.getByRole("dialog", { name: "Create post" })).toBeVisible();
});
