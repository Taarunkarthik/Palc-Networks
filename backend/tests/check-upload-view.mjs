import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const [url, note] = process.argv.slice(2);
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage();
  await page.goto(url);
  await page.request.post(url + "/api/login", {
    data: { id: "DEMO01", password: "demo" },
  });
  await page.reload();
  await page
    .getByRole("button", { name: "Start learning", exact: true })
    .click();
  const viewer = page.locator(".presentationViewer");
  for (let i = 0; i < 6; i++) {
    const img = viewer.locator("figure:not([hidden]) img");
    await img.evaluate(async (e) => {
      await e.decode();
      if (!e.naturalWidth) throw Error("empty slide");
    });
    if (i < 5)
      await viewer
        .getByRole("button", { name: "Next slide", exact: true })
        .click();
  }
  assert.ok(
    (await page.locator(".notes").innerText())
      .replace(/\s+/g, " ")
      .includes(note.replace(/\s+/g, " ")),
  );
} finally {
  await browser.close();
}
