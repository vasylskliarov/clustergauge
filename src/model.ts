export interface Profile {
  id: string;
  name: string;
  endpoint: string;
  expectedServers: number;
  expectedState: string;
  environment?: string;
  live?: boolean;
  pending?: boolean;
  reachable: boolean;
  access: "granted" | "denied" | "unknown";
  failure?: string;
  current: Snapshot | null;
  history: Snapshot[];
}

export interface Snapshot {
  profileId: string;
  endpoint: string;
  captured: string;
  version: string;
  state: string;
  nodes: { id: string; role: "server" | "client" | "unknown" }[];
  coverage?: { state: string; topology: string; metadata: string; inventoryAvailable: boolean };
  caches: Cache[];
  complete: boolean;
}

interface Reading {
  value: number;
  scope: string;
}

export interface Cache {
  name: string;
  selection?: string;
  schema?: string;
  metrics: string;
  reads?: Reading;
  entries?: Reading;
}

export interface CacheSize {
  profileId: string;
  endpoint: string;
  cache: string;
  entries: Reading | null;
  reads?: Reading;
  metricStatus?: string;
  sizeStatus?: string;
}

export const number = (n: number) => n.toLocaleString("en-US");
export const servers = (s: Snapshot) => s.nodes.filter(n => n.role === "server").length;
export const topology = (s: Snapshot) => !s.coverage || s.coverage.topology === "Present";
export const rolesKnown = (s: Snapshot) => topology(s) && !s.nodes.some(n => n.role === "unknown");
export const visible = (s: Snapshot) => !s.coverage || s.coverage.inventoryAvailable;
export const belongs = (p: Profile, s: Snapshot | CacheSize) =>
  s.profileId === p.id && s.endpoint === p.endpoint;

export function status(p: Profile, now = Date.now()) {
  const s = p.current;
  const age = s ? now - Date.parse(s.captured) : NaN;
  const fresh = age >= 0 && age < 5 * 60_000 && !p.failure;
  const allowed = p.reachable && p.access === "granted";
  const state = allowed && s && s.state ? s.state : "UNKNOWN";
  let health = "Healthy";
  if (p.pending) health = "Unchecked";
  else if (!p.reachable) health = "Offline";
  else if (p.access === "denied") health = "Denied";
  else if (!allowed || !s) health = "Unknown";
  else if (!fresh) health = "Stale";
  else if (state === "INACTIVE") health = "Inactive";
  else if (state === "UNKNOWN") health = "Unknown";
  else if (!rolesKnown(s)) health = "Partial";
  else if (state !== p.expectedState || servers(s) !== p.expectedServers) health = "Degraded";
  else if (!s.complete) health = "Partial";
  return { health, state, fresh, allowed };
}

export interface Change {
  group: "State" | "Topology" | "Visibility" | "Entries" | "Reads";
  subject: string;
  before: string;
  after: string;
  result: string;
  warning: boolean;
}

function compareReading(cache: Cache, next: Cache, key: "entries" | "reads",
                        elapsed: number): Change | undefined {
  const a = cache[key], b = next[key];
  if (!a?.scope || !b?.scope || !Number.isSafeInteger(a.value) || !Number.isSafeInteger(b.value)) return;
  const counter = key === "reads";
  if (counter && (a.scope.includes("identity unknown") || b.scope.includes("identity unknown"))) return;
  const changedScope = a.scope !== b.scope;
  const delta = b.value - a.value;
  if (!changedScope && delta === 0) return;
  const reset = counter && delta < 0;
  let result = (delta > 0 ? "+" : "−") + number(Math.abs(delta));
  if (changedScope) result = "Scope changed · no comparison";
  else if (reset) result = "Counter reset · no rate";
  else if (counter) result += " · " + (delta / elapsed).toFixed(2) + "/s";
  return {
    group: counter ? "Reads" : "Entries",
    subject: cache.name + " · " + (changedScope ? a.scope + " → " : "") + b.scope,
    before: number(a.value), after: number(b.value), result,
    warning: changedScope || reset,
  };
}

// Only compare samples from the same configured source, in chronological order.
export function compare(p: Profile, a: Snapshot, b: Snapshot): Change[] {
  const elapsed = (Date.parse(b.captured) - Date.parse(a.captured)) / 1000;
  if (!belongs(p, a) || !belongs(p, b) || !(elapsed > 0)) {
    throw new Error("Choose two snapshots in time order from this profile and endpoint.");
  }
  const rows: Change[] = [];
  if (a.state !== b.state && a.state && b.state && ![a.state, b.state].includes("UNKNOWN")) {
    rows.push({ group: "State", subject: "Cluster state", before: a.state, after: b.state,
      result: "State changed", warning: b.state !== p.expectedState });
  }
  for (const added of [false, true]) {
    const [source, target] = added ? [b, a] : [a, b];
    for (const node of source.nodes) {
      if (!topology(target) || !topology(source) || target.nodes.some(n => n.id === node.id)) continue;
      rows.push({ group: "Topology", subject: node.id + " · " + node.role,
        before: added ? "Absent" : "Present", after: added ? "Present" : "Absent",
        result: added ? "Node joined" : "Node departed", warning: !added });
    }
    for (const cache of source.caches) {
      if (!visible(source) || !visible(target)) continue;
      if (target.caches.some(c => c.name === cache.name)) continue;
      rows.push({ group: "Visibility", subject: cache.name,
        before: added ? "Not visible" : "Visible", after: added ? "Visible" : "Not visible",
        result: added ? "Newly visible" : "No longer visible", warning: !added });
    }
  }
  for (const cache of a.caches) {
    const next = b.caches.find(c => c.name === cache.name);
    if (!next) continue;
    for (const key of ["reads", "entries"] as const) {
      const row = compareReading(cache, next, key, elapsed);
      if (row) rows.push(row);
    }
  }
  return rows;
}
