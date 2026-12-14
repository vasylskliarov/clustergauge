import assert from "node:assert/strict";
import { setTimeout as hold } from "node:timers/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";

const exe = process.platform === "win32" ? "bin/clustergauge.exe" : "./bin/clustergauge";
const server = spawn(exe, ["-open=false"], { stdio: ["ignore", "pipe", "inherit"] });
let browser;
async function run() {
  const [output] = await once(server.stdout, "data", { signal: AbortSignal.timeout(5000) });
  const url = output.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
  assert.ok(url, "expected a loopback URL from the binary");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const recording = process.argv.includes("--record");
  const viewport = { width: 1280, height: 720 };
  const page = await browser.newPage({
    viewport, recordVideo: recording ? { dir: "bin/recording", size: viewport } : undefined
  });
  // Hold each verified scene for viewers only. Normal assertions never depend on a delay.
  const show = ms => recording ? hold(ms) : undefined;
  page.setDefaultTimeout(5000);
  const errors = [], requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
  await page.route("**/*", route => {
    const request = route.request();
    if (!request.url().startsWith(url) || request.method() !== "GET") {
      errors.push("unexpected network request");
      return route.abort();
    }
    requests.push(new URL(request.url()).pathname);
    return route.continue();
  });

  const main = page.getByRole("main");
  const nav = page.getByRole("navigation", { name: "Cluster navigation" });
  const side = name => nav.getByRole("link", { name });
  const link = name => main.getByRole("link", { name, exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const search = page.getByRole("searchbox");
  const modal = page.getByRole("dialog");
  const sizeCalls = () => requests.filter(r => r.includes("/caches/"));
  const wait = text => main.getByText(text, { exact: true }).first().waitFor();
  async function fits(selector) {
    const bounds = await page.locator(selector).boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 720, selector + " must fit vertically");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1280);
    for (const table of await page.locator(".scroll").all()) {
      assert.ok(await table.evaluate(el => el.scrollWidth <= el.clientWidth), "table overflow: " + selector);
    }
  }
  async function screenshot(name) {
    if (process.argv.includes("--screenshots")) {
      await page.mouse.move(1, 1);
      await page.screenshot({ path: `marketing/${name}.png` });
    }
  }
  async function tabTo(locator) {
    await locator.waitFor();
    for (let i = 0; i < 28; i++) {
      if (await locator.evaluate(el => el === document.activeElement)) return;
      await page.keyboard.press("Tab");
    }
    assert.fail("Cannot reach " + locator + " with Tab");
  }
  async function enter(locator) {
    await tabTo(locator);
    await page.keyboard.press("Enter");
  }

  await page.goto(url);
  await wait("Degraded");
  await fits("#view");
  const fleet = main.locator(".fleet tbody tr");
  assert.equal(await fleet.count(), 2);
  assert.match(await fleet.first().innerText(), /Atlas East.*Healthy.*ACTIVE.*6\s*\/ 6.*12.*Reachable.*Authorized.*Fresh/s);
  assert.match(await fleet.last().innerText(), /Boreal West.*Degraded.*ACTIVE READ ONLY.*5\s*\/ 6.*8.*Partial/s);
  await screenshot("fleet");
  await show(2600);

  await link("Atlas East").click();
  await wait("demo://atlas-east");
  await link("Nodes").click();
  await show(1400);
  await wait("east-06");
  assert.equal(await main.getByRole("cell", { name: "Server", exact: true }).count(), 6);
  await side("Boreal West").click();
  await wait("demo://boreal-west");
  await show(2300);
  await fits("#view");
  await link("Nodes").click();
  await wait("west-05");
  await show(1600);
  assert.equal(await main.getByRole("cell", { name: "Server", exact: true }).count(), 5);
  assert.equal(await main.getByText("west-06").count(), 0);
  await link("Caches").click();
  await show(1100);
  if (!recording) {
    await search.fill("absent");
    await wait("No matching caches. Try another name.");
  }
  await search.fill(recording ? "order" : "OrDeR");
  await show(1400);
  assert.equal(await main.locator("tbody tr").count(), 2);
  await button("orders").click();
  await modal.getByText("Reads · node west-01").waitFor();
  await show(1700);
  assert.deepEqual(sizeCalls(), []);
  await button("Load entry count").click();
  await modal.getByText("12,430").waitFor();
  assert.deepEqual(sizeCalls(), ["/api/profiles/west/caches/orders"]);
  await screenshot("cache");
  await show(2600);
  await button("Close").click();
  await link("Changes").click();
  for (const text of ["west-06 · server", "Node departed", "ACTIVE_READ_ONLY", "No longer visible",
    "Counter reset · no rate", "−5,570"]) await wait(text);
  await fits("#delta");
  await screenshot("changes");
  if (recording) {
    await show(4400);
    assert.deepEqual(errors, []);
    const video = page.video();
    await page.close();
    await video.saveAs("marketing/walkthrough.webm");
    await video.delete();
    console.log("Saved the offline demo to marketing/walkthrough.webm");
    return;
  }
  const from = page.getByRole("combobox", { name: "From" });
  const to = page.getByRole("combobox", { name: "To", exact: true });
  await from.selectOption("0");
  await to.selectOption("1");
  await wait("Node joined");
  await wait("Newly visible");
  console.log("PASS mouse · fleet, nodes, filter, explicit cache size, snapshot comparisons, 1280×720");

  await button("Save snapshot").click();
  await button("Refresh").click();
  await wait("No changes in comparable readings.");
  assert.equal(await from.locator("option").count(), 4);
  await side("Atlas East").click();
  await wait("demo://atlas-east");
  await link("Changes").click();
  await from.waitFor();
  assert.equal(await from.locator("option").count(), 3);
  assert.doesNotMatch(await main.innerText(), /west-0|Counter reset|Saved/);
  console.log("PASS save and refresh · per-profile history");

  // Delay one valid response until the other profile's same-named cache is open.
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const slowPath = url + "api/profiles/east/caches/orders";
  await page.route(slowPath, async route => {
    const res = await route.fetch();
    await gate;
    await route.fulfill({ response: res });
  }, { times: 1 });
  await link("Caches").click();
  await button("orders").click();
  const started = page.waitForRequest(slowPath);
  await button("Load entry count").click();
  await started;
  await button("Close").click();
  await side("Boreal West").click();
  await wait("demo://boreal-west");
  await link("Caches").click();
  await button("orders").click();
  await button("Load entry count").click();
  await modal.getByText("12,430").waitFor();
  const done = page.waitForResponse(slowPath);
  release();
  await (await done).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.match(await modal.innerText(), /12,430/);
  assert.doesNotMatch(await modal.innerText(), /24,860/);
  console.log("PASS late cache response ignored after cluster switch");

  // Start the keyboard run with a new document and no saved readings.
  await page.goto(url + "#fleet");
  await page.reload();
  await wait("Healthy");
  await enter(side("Boreal West"));
  await wait("demo://boreal-west");
  await enter(side("Atlas East"));
  await wait("demo://atlas-east");
  await enter(link("Caches"));
  await search.waitFor();
  await page.keyboard.press("/");
  assert.ok(await search.evaluate(el => document.activeElement === el));
  await page.keyboard.type("orders");
  await enter(button("orders"));
  await enter(button("Load entry count"));
  await modal.getByText("24,860").waitFor();
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await enter(link("Changes"));
  await wait("+6,860");
  await tabTo(from);
  await page.keyboard.press("e"); // Earlier
  assert.equal(await from.inputValue(), "0");
  await tabTo(to);
  await page.keyboard.press("l"); // Last healthy
  assert.equal(await to.inputValue(), "1");
  await wait("Node joined");
  await wait("Newly visible");
  console.log("PASS keyboard · Tab, Enter, /, Escape and snapshot selectors in Chrome " + browser.version());

  // Simulate a failed observation and a denied one, retaining a last known sample.
  // This interception never talks to anything beyond the loopback demo.
  await page.route(url + "api/fleet", async route => {
    const response = await route.fetch();
    const data = await response.json();
    data[0].failure = "Sample timed out";
    data[1].access = "denied";
    data[1].current.state = "INACTIVE";
    await route.fulfill({ json: data });
  }, { times: 1 });
  await side("Fleet overview").click();
  await wait("Degraded");
  await button("Refresh").click();
  await wait("Sample timed out");
  assert.match(await fleet.first().innerText(), /Stale.*ACTIVE/s);
  assert.match(await fleet.last().innerText(), /Denied.*UNKNOWN.*Access denied/s);
  assert.doesNotMatch(await fleet.last().innerText(), /inactive/i);
  await button("Refresh").click();
  await wait("Healthy");
  await wait("Degraded");
  console.log("PASS stale and denied status, successful recovery");
  assert.deepEqual(errors, []);
  console.log("PASS no browser errors or external page requests");
}

try {
  await run();
} finally {
  server.kill();
  await browser?.close();
}
