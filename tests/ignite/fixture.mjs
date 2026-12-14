import { createInterface } from "node:readline";

// Java waits for System.in.read(). Closing stdin supplies EOF even if the
// startup shell is already gone. Never write a shutdown byte or end twice.
export async function runFixture(child, check, timeoutMs = 180000) {
  let childError, pipeError, timedOut = false, stoppedEarly = false;
  const refs = [], diagnostics = [];
  child.on("error", error => { childError ??= error; });
  child.stdin.on("error", error => { pipeError ??= error; });
  const closed = new Promise(resolve => {
    child.once("close", (code, signal) => resolve({code, signal}));
  });
  const lines = createInterface({input: child.stdout});
  const ready = new Promise(resolve => {
    lines.on("line", line => {
      if (line.startsWith("REFERENCE ")) refs.push(line);
      else if (line.startsWith("READY.")) resolve(true);
      else if (line.trim()) {
        // stdout may contain Maven's startup diagnostics before the JVM runs.
        diagnostics.push(line.slice(0, 600));
        if (diagnostics.length > 20) diagnostics.shift();
      }
    });
    lines.once("close", () => resolve(false));
  });
  const watchdog = setTimeout(() => {
    timedOut = true;
    child.kill("SIGKILL");
  }, timeoutMs);
  let failure;
  try {
    if (!await ready) throw new Error("Ignite fixture stopped before READY");
    await check(refs);
  } catch (error) {
    failure = error;
  } finally {
    stoppedEarly = child.exitCode !== null || child.signalCode !== null;
    if (!stoppedEarly && !child.stdin.destroyed && !child.stdin.writableEnded) {
      child.stdin.end();
    }
    const shutdown = setTimeout(() => child.kill("SIGKILL"), 15000);
    const {code, signal} = await closed;
    clearTimeout(shutdown);
    clearTimeout(watchdog);
    if (failure || childError || code !== 0 || timedOut || stoppedEarly || pipeError) {
      const reason = [
        failure?.message, childError?.message, timedOut && "Ignite fixture timed out",
        stoppedEarly && "Ignite fixture exited early",
        "Ignite fixture exit=" + code + " signal=" + signal,
        ...diagnostics, pipeError && "Fixture stdin closed (" + pipeError.code + ")"
      ].filter(Boolean).join("\n");
      throw new Error(reason, {cause: failure ?? childError ?? pipeError});
    }
  }
  return refs;
}
