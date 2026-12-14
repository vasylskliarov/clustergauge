import { test } from "node:test";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { runFixture } from "./ignite/fixture.mjs";

const fixture = script => spawn(process.execPath, ["-e", script], {stdio:["pipe", "pipe", "inherit"]});
const waiting = `
  console.log("REFERENCE before");
  console.log("READY.");
  process.stdin.on("data", () => process.exit(42));
  process.stdin.on("end", () => console.log("REFERENCE after"));
`;

test("shutdown sends EOF only and retains the final reference", async () => {
  const refs = await runFixture(fixture(waiting), rows => assert.deepEqual(rows, ["REFERENCE before"]));
  assert.deepEqual(refs, ["REFERENCE before","REFERENCE after"]);
});

test("failure before READY reports stdout and exit code without writing to a closed pipe", async () => {
  const child = fixture('console.log("startup diagnostic"); process.exitCode = 23');
  await assert.rejects(runFixture(child, () => assert.fail("unexpected READY")),
    /stopped before READY.*exit=23.*startup diagnostic/s);
});

test("a broken stdin cannot hide a failed browser assertion", async () => {
  const child = fixture(waiting);
  const primary = new Error("dashboard assertion failed");
  await assert.rejects(runFixture(child, () => {
    child.stdin.emit("error", Object.assign(new Error("closed"), {code: "EPIPE"}));
    throw primary;
  }), error => error.cause === primary && /dashboard assertion failed.*exit=0.*EPIPE/s.test(error.message));
});

test("fixture failures after READY still fail the check", async () => {
  const child = fixture(waiting + 'process.stdin.on("end", () => process.exitCode = 7);');
  await assert.rejects(runFixture(child, () => {}), /exit=7/);
});
