import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { mkdtemp, writeFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// No endpoint arguments. Only test the two nodes just created by this process.
const tmp = await mkdtemp(join(tmpdir(), "clustergauge-check-"));
const path = join(tmp, "profiles.json");
const java = spawn("sh", ["tests/ignite/start.sh"], { stdio: ["pipe","pipe","inherit"] });
const closed = once(java, "close");
const refs = [];
const lines = createInterface({input:java.stdout});
let server, browser;
const watchdog = setTimeout(() => java.kill(), 180000);
try {
  await new Promise((resolve,reject) => {
    lines.on("line", line => {
      if (line.startsWith("REFERENCE ")) refs.push(line);
      if (line.startsWith("READY.")) resolve();
    });
    lines.on("close", () => reject(new Error("Fixture stopped before reporting ready")));
  });
  assert.equal(refs.length, 2);
  const profiles = refs.map((line,i) => {
    const [,id,endpoint,version,state,servers,clients] = line.split(" ");
    assert.equal(id, i === 0 ? "alpha" : "beta");
    assert.match(endpoint,/^http:\/\/127\.0\.0\.1:\d+\/ignite$/);
    assert.match(version,/^2\.17\.0#/);
    assert.equal(state,"ACTIVE");
    assert.equal(servers,"servers=1");
    assert.equal(clients,"clients=" + (1-i));
    assert.ok(line.includes(id+"_only") && line.includes("orders") && line.endsWith("primary=0"));
    return {id, name:id, endpoint, localTest:true, expectedServers:1, expectedState:state};
  });
  await writeFile(path,JSON.stringify(profiles),{mode:0o600});
  server = spawn("./bin/clustergauge",["-open=false","-profiles",path],{stdio:["ignore","pipe","inherit"]});
  const [out] = await once(server.stdout,"data",{signal:AbortSignal.timeout(5000)});
  const url = out.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
  assert.ok(url);
  browser = await chromium.launch({channel:"chrome",headless:true});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(10000);
  const paths = [], errors = [];
  page.on("pageerror",err => errors.push(err.message));
  await page.route("**/*", route => {
    const target = route.request().url();
    if (!target.startsWith(url)) { errors.push("Non-local request"); return route.abort(); }
    paths.push(new URL(target).pathname);
    return route.continue();
  });
  const main = page.getByRole("main");
  const open = name => main.getByRole("link",{name,exact:true}).click();
  const button = name => page.getByRole("button",{name,exact:true}).click();
  const wait = name => main.getByText(name,{exact:true}).first().waitFor();
  await page.goto(url);
  await wait("Unchecked");
  assert.deepEqual(paths.filter(p=>p.includes("/profiles/")),[]);
  for (const [i,p] of profiles.entries()) {
    await page.locator("#profiles").getByRole("link",{name:p.id}).click();
    await wait("Refresh to check " + p.endpoint);
    await button("Refresh");
    await wait("2.17.0");
    await wait("ACTIVE");
    await wait("Partial");
    await open("Nodes");
    await wait("Server");
    assert.equal(await main.getByText("Client",{exact:true}).count(),1-i);
    await open("Caches");
    await wait(p.id+"_only");
    assert.equal(await main.locator("tbody tr").count(),2);
    await page.getByRole("searchbox").fill("order");
    await wait("String");
    await button("orders");
    assert.equal(paths.filter(s=>s.includes("/caches/")).length,i);
    await button("Load size and metrics");
    await page.locator("#entries").getByText("0",{exact:true}).waitFor();
    await page.getByRole("dialog").getByText("Zero reported · may be disabled").waitFor();
    await button("Close");
    await button("Save snapshot");
    await button("Refresh");
    await wait(p.id+"_only");
    await open("Changes");
    await wait("No changes in comparable readings.");
    assert.equal(await main.locator("#from option").count(),2);
    assert.deepEqual(paths.filter(s=>s.endsWith("/snapshot")).map(s=>s.split("/")[3]),
      i === 0 ? ["alpha","alpha"] : ["alpha","alpha","beta","beta"]);
    console.log("PASS",p.id,"· Java reference matches REST UI: version, state, server/client roles, visible caches, primary count; saved comparison isolated");
  }
  assert.deepEqual(errors,[]);
  java.stdin.end("\n");
  const [code] = await closed;
  assert.equal(code,0);
  assert.deepEqual(refs.slice(0,2),refs.slice(2));
  console.log("PASS Java reference unchanged after checks");
} finally {
  clearTimeout(watchdog);
  server?.kill();
  if (java.exitCode===null) java.stdin.end("\n");
  await browser?.close();
  await unlink(path).catch(()=>{});
  await rmdir(tmp).catch(()=>{});
}
