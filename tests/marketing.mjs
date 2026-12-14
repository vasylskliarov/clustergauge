import assert from "node:assert/strict";
import { stat, mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { startPreview } from "../scripts/serve-marketing.mjs";

const canonical = "https://vasylskliarov.github.io/clustergauge/";
const { server, url } = await startPreview();
let browser;
try {
  const capture = process.argv.includes("--screenshots");
  if (capture) await mkdir("bin/review", {recursive: true});
  browser = await chromium.launch({channel: "chrome", headless: true});
  for (const width of [1440, 390]) {
    const page = await browser.newPage({viewport: {width, height: width === 390 ? 844 : 960},
      reducedMotion: width === 390 ? "reduce" : "no-preference"});
    page.setDefaultTimeout(7000);
    const errors = [], requests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", res => { if (res.status() >= 400) errors.push(res.status() + " " + res.url()); });
    await page.route("**/*", route => {
      const req = route.request();
      if (req.method() !== "GET" || !req.url().startsWith(url)) {
        errors.push("Unexpected network request");
        return route.abort();
      }
      requests.push(req.url());
      return route.continue();
    });
    await page.goto(url);
    const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const button = name => page.getByRole("button", {name, exact: typeof name === "string"});
    const press = key => page.keyboard.press(key);
    async function tabTo(locator) {
      await locator.waitFor();
      for (let i = 0; i < 24; i++) {
        if (await locator.evaluate(el => document.activeElement === el)) return;
        await press("Tab");
      }
      assert.fail("Cannot reach " + locator);
    }
    await fits();
    await page.getByText("v0.1.0 candidate", {exact:false}).first().waitFor();
    await page.getByText(/37 primary entries in orders/).waitFor();
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), canonical);
    for (const [key, value] of [["url", canonical], ["image", canonical + "social.png"]]) {
      assert.equal(await page.locator('meta[property="og:' + key + '"]').getAttribute("content"), value);
    }
    assert.equal(await page.locator("a[href^='#']").evaluateAll(links => links.every(a =>
      document.getElementById(a.hash.substring(1)) !== null)), true);
    assert.equal(requests.some(r => r.endsWith(".webm")), false, "video must load on request only");
    if (width === 390) assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
    if (capture) {
      await page.screenshot({path: "bin/review/landing-" + width + ".png"});
      await page.screenshot({path: "bin/review/page-" + width + ".png", fullPage: true});
    }
    await tabTo(page.getByRole("link", {name: "Watch demo"}));
    await press("Enter");
    await page.getByRole("dialog").waitFor();
    await page.waitForFunction(() => document.querySelector("video").currentTime > 0);
    const duration = await page.locator("video").evaluate(v => v.duration);
    assert.ok(duration > 10 && duration < 40);
    await press("Escape");
    await page.getByRole("dialog").waitFor({state:"hidden"});
    assert.ok(await page.locator("video").evaluate(v => v.paused));
    await tabTo(button("Atlas East"));
    await press("Space");
    await page.getByText("6 of 6 servers").waitFor();
    assert.equal(await page.locator(".missing").isVisible(), false);
    await tabTo(button("Boreal West"));
    await press("Enter");
    await page.getByText("5 of 6 servers").waitFor();
    assert.equal(await page.locator(".missing").isVisible(), true);
    for (const [name, file] of [["Check both clusters", "fleet"], ["Inspect one cache", "cache"], ["Compare snapshots", "changes"]]) {
      await tabTo(button(new RegExp(name)));
      await press("Enter");
      const image = page.locator("#screenshot");
      assert.equal(await image.getAttribute("src"), "./" + file + ".png");
      await image.evaluate(el => el.decode());
      assert.equal(await image.evaluate(el => el.naturalWidth), 1280);
      await fits();
    }
    const zoom = page.getByRole("link", {name: "Enlarge the selected screenshot"});
    await tabTo(zoom);
    await press("Enter");
    await page.getByRole("dialog").waitFor();
    await page.locator("#full").evaluate(el => el.decode());
    assert.equal(await page.locator("#full").getAttribute("src"), url + "changes.png");
    await button("Close").click();
    assert.equal(await zoom.evaluate(el => el === document.activeElement), true);
    await page.getByRole("link", {name:"Run locally"}).click();
    assert.equal(page.url(), url + "#start");
    assert.deepEqual(errors, []);
    console.log("PASS", width, "px · keyboard, profiles, three captures, zoom, video, launch link and local assets");
    await page.close();
  }
  if (process.argv.includes("--social")) {
    // Reuse the real page's illustration and typography for a 1200×630 share card.
    const page = await browser.newPage({viewport: {width:1200, height:630}, reducedMotion:"reduce"});
    await page.goto(url);
    await page.addStyleTag({content: `
      .actions,.anchors,.github,.diagram figcaption,.simulated,.pitch .credit span { display:none }
      header { border:none } nav { height:110px } .brand { font-size:32px }
      .intro { padding:26px 0 100px } .hero { height:520px }
      .pitch p { font-size:21px; max-width:445px } .credit { margin-top:20px; font-size:18px }
      .credit a { color:var(--teal); text-decoration:none } .cluster { margin-top:-50px }
    `});
    await page.locator(".credit").evaluate(el => {
      const author = el.querySelector("a");
      el.replaceChildren("By ", author);
    });
    await page.screenshot({path:"marketing/social.png"});
    await page.close();
  }
  const social = await browser.newPage();
  await social.goto(url + "social.png");
  assert.deepEqual(await social.locator("img").evaluate(el => [el.naturalWidth,el.naturalHeight]), [1200,630]);
  assert.ok((await stat("marketing/walkthrough.webm")).size < 2 * 1024 * 1024);
  console.log("PASS reduced motion, absolute metadata and 1200×630 social preview");
} finally {
  server.close();
  await browser?.close();
}
