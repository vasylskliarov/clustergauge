import { test } from "node:test";
import assert from "node:assert/strict";
import { belongs, compare, servers, status } from "../web/model.js";

const now = Date.UTC(2026, 0, 10);
function sample(offset = 0) {
  return {
    profileId: "north", endpoint: "demo://north", captured: new Date(now + offset).toISOString(),
    state: "ACTIVE", complete: true,
    nodes: [{ id: "n1", role: "server" }, { id: "n2", role: "client" }],
    caches: [{ name: "orders", reads: { scope: "n1", value: 400 }, entries: { scope: "primary", value: 23 } }],
  };
}
const p = { id: "north", endpoint: "demo://north", expectedServers: 1, expectedState: "ACTIVE",
  access: "granted", reachable: true, current: sample() };

test("clients are separate from expected servers", () => {
  assert.equal(servers(p.current), 1);
  assert.equal(status(p, now).health, "Healthy");
  assert.equal(status({ ...p, expectedServers: 2 }, now).health, "Degraded");
  assert.equal(status({ ...p, current: { ...sample(), complete: false } }, now).health, "Partial");
});

test("offline and access denied never imply inactive", () => {
  const inactive = { ...p, current: { ...sample(), state: "INACTIVE" } };
  assert.equal(status(inactive, now).health, "Inactive");
  const offline = status({ ...inactive, reachable: false, access: "unknown" }, now);
  const denied = status({ ...inactive, access: "denied" }, now);
  assert.equal(offline.health, "Offline");
  assert.equal(denied.health, "Denied");
  for (const s of [offline, denied, status({ ...p, current: null }, now)]) {
    assert.equal(s.state, "UNKNOWN");
  }
});

test("freshness expires at five minutes and failed refresh retains last evidence", () => {
  assert.equal(status(p, now + 299999).fresh, true);
  assert.equal(status(p, now + 300000).health, "Stale");
  assert.equal(status(p, now - 1).fresh, false);
  assert.equal(status({ ...p, current: null }, now).fresh, false);
  const failed = status({ ...p, failure: "unavailable" }, now);
  assert.equal(failed.health, "Stale");
  assert.equal(failed.state, "ACTIVE");
});

test("require matching profile and endpoint and positive sample interval", () => {
  for (const other of [{ profileId: "south" }, { endpoint: "demo://moved" }]) {
    const s = { ...sample(-1000), ...other };
    assert.equal(belongs(p, s), false);
    assert.throws(() => compare(p, s, sample()));
    assert.throws(() => compare(p, sample(-2000), s));
  }
  for (const another of [sample(), sample(1000), { ...sample(), captured: "unknown" }]) {
    assert.throws(() => compare(p, another, sample()));
  }
});

test("partial discovery only describes visibility and unknown state is skipped", () => {
  const after = { ...sample(), complete: false, state: "UNKNOWN", nodes: [], caches: [] };
  const lost = compare(p, sample(-1000), after);
  assert.deepEqual(lost.map(r => r.result), ["Node departed", "Node departed", "No longer visible"]);
  const gained = compare(p, after, sample(1000));
  assert.deepEqual(gained.map(r => r.result), ["Node joined", "Node joined", "Newly visible"]);
});

test("counter resets and changed scope suppress rates, falling entry counts are valid", () => {
  const after = sample();
  after.caches[0].entries.value = 13;
  after.caches[0].reads.value = 20;
  const results = () => compare(p, sample(-2000), after).map(r => r.result);
  assert.deepEqual(results(), ["Counter reset · no rate", "−10"]);
  after.caches[0].reads.value = 440;
  after.caches[0].reads.scope = "n2";
  assert.deepEqual(results(), ["Scope changed · no comparison", "−10"]);
  after.caches[0].reads.scope = "n1";
  delete after.caches[0].entries;
  assert.deepEqual(results(), ["+40 · 20.00/s"]);
  after.caches[0].reads.scope = "";
  assert.deepEqual(results(), []);
});

test("incomplete REST evidence cannot produce healthy status or false departures", () => {
  const unknown = { ...sample(), nodes: [{ id: "n1", role: "unknown" }] };
  assert.equal(status({ ...p, current: unknown }, now).health, "Partial");
  const unavailable = { ...sample(), nodes: [], caches: [], coverage: {
    topology: "Denied", metadata: "Not exposed", inventoryAvailable: false,
  }};
  assert.deepEqual(compare(p, sample(-1000), unavailable), []);
  const after = sample();
  const before = sample(-1000);
  for (const s of [before, after]) s.caches[0].reads.scope = "Local node · identity unknown";
  after.caches[0].reads.value += 40;
  assert.deepEqual(compare(p, before, after), []);
});
