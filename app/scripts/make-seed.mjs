#!/usr/bin/env node
/**
 * Turns your own outfit photos into a closet that ships beside a web build,
 * using the same in-browser models as the app. Photos never enter the repo:
 * the result goes to public/seed (git-ignored).
 *
 *   EXPO_PUBLIC_EXPOSE_STORE=1 node scripts/build-web.mjs
 *   npx serve dist -l 8765 &
 *   node scripts/make-seed.mjs --avatar me.jpg look1.jpg look2.jpg
 *   node scripts/build-web.mjs        # final build, now with public/seed
 *
 * Needs Playwright (npm i -D playwright) and a build made with
 * EXPO_PUBLIC_EXPOSE_STORE=1 served at SEED_URL (default http://localhost:8765).
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(app, "public", "seed");
const url = process.env.SEED_URL || "http://localhost:8765";

const args = process.argv.slice(2);
let avatarPhoto = null;
const photos = [];
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--avatar") avatarPhoto = resolve(args[++i]);
  else photos.push(resolve(args[i]));
}
if (avatarPhoto && !photos.includes(avatarPhoto)) photos.push(avatarPhoto);
if (!photos.length) throw new Error("usage: make-seed.mjs [--avatar photo] photo…");

const save = (name, dataUrl) => writeFileSync(join(out, name), Buffer.from(dataUrl.split(",")[1], "base64"));
const settle = (page, pattern) =>
  page.waitForFunction((source) => new RegExp(source, "i").test(document.body.innerText), pattern, { timeout: 180_000 });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 880 } });
await page.goto(url);
await settle(page, "your pieces");

const items = [];
for (const photo of photos) {
  await page.getByLabel("Add pieces").click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Choose an outfit photo").click()]);
  await chooser.setFiles(photo);
  await settle(page, "save \\d+ pieces? to closet|nothing found");
  const drafts = await page.evaluate(() => globalThis.__wardrobe.drafts);
  for (const draft of drafts) {
    const file = `item-${String(items.length + 1).padStart(2, "0")}.png`;
    save(file, draft.cropUri);
    items.push({
      file,
      category: draft.category,
      colors: draft.colors,
      pattern: draft.pattern,
      season: draft.season,
      formality: draft.formality,
      fit: draft.fit,
    });
  }
  console.log(`${photo}: ${drafts.map((draft) => `${draft.category}/${draft.colors[0]}`).join(", ") || "nothing"}`);
  if (drafts.length) {
    await page.getByText(/Save \d+ pieces? to closet/).click();
  } else {
    // Back to the add screen, then back to the closet.
    await page.getByLabel("Back").click();
    await page.getByLabel("Back").click();
  }
  await settle(page, "your pieces");
}

let avatar;
if (avatarPhoto) {
  await page.getByText("Try on", { exact: true }).click();
  // With a figure already there, Try on opens on it; change the photo from its rail.
  const change = page.getByLabel("Change your photo");
  if (await change.isVisible().catch(() => false)) await change.click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Choose a photo").click()]);
  await chooser.setFiles(avatarPhoto);
  await page.getByText("Use this photo").click();
  await settle(page, "your look");
  const made = await page.evaluate(() => globalThis.__wardrobe.avatar);
  save("avatar.png", made.cutoutUri);
  if (made.baseUri) save("avatar-base.png", made.baseUri);
  avatar = { file: "avatar.png", baseFile: made.baseUri ? "avatar-base.png" : undefined, size: made.size, slots: made.slots };
}

writeFileSync(join(out, "seed.json"), JSON.stringify({ items, avatar }, null, 2));
console.log(`Wrote ${items.length} pieces${avatar ? " and a figure" : ""} to ${out}`);
await browser.close();
