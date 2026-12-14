export const number = (n) => n.toLocaleString("en-US");
export const servers = (s) => s.nodes.filter(n => n.role === "server").length;
export const topology = (s) => !s.coverage || s.coverage.topology === "Present";
export const rolesKnown = (s) => topology(s) && !s.nodes.some(n => n.role === "unknown");
export const visible = (s) => !s.coverage || s.coverage.inventoryAvailable;
export const belongs = (p, s) => s.profileId === p.id && s.endpoint === p.endpoint;
export function status(p, now = Date.now()) {
    const s = p.current;
    const age = s ? now - Date.parse(s.captured) : NaN;
    const fresh = age >= 0 && age < 5 * 60_000 && !p.failure;
    const allowed = p.reachable && p.access === "granted";
    const state = allowed && s && s.state ? s.state : "UNKNOWN";
    let health = "Healthy";
    if (p.pending)
        health = "Unchecked";
    else if (!p.reachable)
        health = "Offline";
    else if (p.access === "denied")
        health = "Denied";
    else if (!allowed || !s)
        health = "Unknown";
    else if (!fresh)
        health = "Stale";
    else if (state === "INACTIVE")
        health = "Inactive";
    else if (state === "UNKNOWN")
        health = "Unknown";
    else if (!rolesKnown(s))
        health = "Partial";
    else if (state !== p.expectedState || servers(s) !== p.expectedServers)
        health = "Degraded";
    else if (!s.complete)
        health = "Partial";
    return { health, state, fresh, allowed };
}
function compareReading(cache, next, key, elapsed) {
    const a = cache[key], b = next[key];
    if (!a?.scope || !b?.scope || !Number.isSafeInteger(a.value) || !Number.isSafeInteger(b.value))
        return;
    const counter = key === "reads";
    if (counter && (a.scope.includes("identity unknown") || b.scope.includes("identity unknown")))
        return;
    const changedScope = a.scope !== b.scope;
    const delta = b.value - a.value;
    if (!changedScope && delta === 0)
        return;
    const reset = counter && delta < 0;
    let result = (delta > 0 ? "+" : "−") + number(Math.abs(delta));
    if (changedScope)
        result = "Scope changed · no comparison";
    else if (reset)
        result = "Counter reset · no rate";
    else if (counter)
        result += " · " + (delta / elapsed).toFixed(2) + "/s";
    return {
        group: counter ? "Reads" : "Entries",
        subject: cache.name + " · " + (changedScope ? a.scope + " → " : "") + b.scope,
        before: number(a.value), after: number(b.value), result,
        warning: changedScope || reset,
    };
}
// Only compare samples from the same configured source, in chronological order.
export function compare(p, a, b) {
    const elapsed = (Date.parse(b.captured) - Date.parse(a.captured)) / 1000;
    if (!belongs(p, a) || !belongs(p, b) || !(elapsed > 0)) {
        throw new Error("Choose two snapshots in time order from this profile and endpoint.");
    }
    const rows = [];
    if (a.state !== b.state && a.state && b.state && ![a.state, b.state].includes("UNKNOWN")) {
        rows.push({ group: "State", subject: "Cluster state", before: a.state, after: b.state,
            result: "State changed", warning: b.state !== p.expectedState });
    }
    for (const added of [false, true]) {
        const [source, target] = added ? [b, a] : [a, b];
        for (const node of source.nodes) {
            if (!topology(target) || !topology(source) || target.nodes.some(n => n.id === node.id))
                continue;
            rows.push({ group: "Topology", subject: node.id + " · " + node.role,
                before: added ? "Absent" : "Present", after: added ? "Present" : "Absent",
                result: added ? "Node joined" : "Node departed", warning: !added });
        }
        for (const cache of source.caches) {
            if (!visible(source) || !visible(target))
                continue;
            if (target.caches.some(c => c.name === cache.name))
                continue;
            rows.push({ group: "Visibility", subject: cache.name,
                before: added ? "Not visible" : "Visible", after: added ? "Visible" : "Not visible",
                result: added ? "Newly visible" : "No longer visible", warning: !added });
        }
    }
    for (const cache of a.caches) {
        const next = b.caches.find(c => c.name === cache.name);
        if (!next)
            continue;
        for (const key of ["reads", "entries"]) {
            const row = compareReading(cache, next, key, elapsed);
            if (row)
                rows.push(row);
        }
    }
    return rows;
}
