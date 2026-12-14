import { belongs, compare, number, servers, status, rolesKnown, topology, visible } from "./model.js";
const $ = (id) => document.getElementById(id);
const dialog = document.querySelector("dialog");
const e = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const paths = {
    grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    cluster: "M9 2h6v6H9z M2 16h6v6H2z M16 16h6v6h-6z M12 8v4m-7 4v-4h14v4",
    menu: "M4 3h16q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M9 3v18",
    arrow: "M4 12h16m-6-6 6 6-6 6",
    next: "m9 6 6 6-6 6",
    help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2Q12 12 12 14m0 3h.01",
    lock: "M5 10h14q1 0 1 1v9q0 1-1 1H5q-1 0-1-1v-9q0-1 1-1 M8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
    flask: "M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8",
    refresh: "M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6",
    warn: "M10.3 4a2 2 0 0 1 3.4 0L22 18q1 3-2 3H4q-3 0-2-3zM12 9v5m0 3h.01",
    check: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7",
    nodes: "M3 3h18v7H3z M3 14h18v7H3z M6 6.5h1m-1 11h1",
    caches: "M3 6a9 3.5 0 1 0 18 0 9 3.5 0 1 0-18 0v12a9 3.5 0 1 0 18 0V6M3 12a9 3.5 0 1 0 18 0",
    changes: "M3 7h17l-4-4m5 14H4l4 4",
    search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
    close: "m6 6 12 12M6 18 18 6",
    save: "M6 3h12v18l-6-4-6 4z",
    clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2",
};
function icon(name, size = 18) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
    stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
const tabs = ["overview", "nodes", "caches", "changes"];
let profiles = [];
let profile;
let tab = "overview";
let refreshing = false;
let inspectRequest = 0;
let navigation = 0;
let toastTimer = 0;
const saved = [];
const title = (s) => s[0].toUpperCase() + s.slice(1);
const thin = (p) => p.endpoint.startsWith("thin://") || p.endpoint.startsWith("thin+tls://");
const time = (s) => s.captured.slice(11, 19) + " UTC";
function interval(a, b) {
    const seconds = Math.round((Date.parse(b.captured) - Date.parse(a.captured)) / 1000);
    if (seconds < 60)
        return seconds ? seconds + "s" : "Less than 1s";
    const mins = Math.floor(seconds / 60);
    return mins + " min" + (seconds % 60 ? " " + seconds % 60 + "s" : "");
}
const good = (p) => status(p).health === "Healthy";
const health = (p) => `<span class="badge ${good(p) ? "ok" : "warn"}">${status(p).health}</span>`;
const freshness = (p) => p.current ?
    `<span class="${status(p).fresh ? "ok" : "warn"}">${status(p).fresh ? "Fresh" : "Stale"}</span>` : "No data";
const reachability = (p) => p.pending ? "Not checked" : p.reachable ? "Reachable" : "Offline";
const auth = (p) => ({ granted: "Authorized", denied: "Access denied", unknown: "Access unknown" })[p.access];
const overview = (p) => `#${p.id}/overview`;
const label = (s) => e(s.replaceAll("_", " "));
const state = (p) => `<span class="state ${status(p).state === p.expectedState ? "" : "warn"}">${label(status(p).state)}</span>`;
const empty = (s) => `<p class="empty">${s}</p>`;
function toast(text) {
    $("toast").textContent = text;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => $("toast").textContent = "", 3200);
}
function chrome() {
    const live = profiles.some(p => p.live);
    $("guide").innerHTML = icon("help") + (live ? "Reading guide" : "Demo guide");
    document.querySelector(".demo").innerHTML = live ?
        icon("cluster", 21) + "<strong>Local profiles</strong><span>Manual refresh</span>" :
        icon("flask", 21) + "<strong>Offline demo</strong><span>Synthetic data only</span>";
    const current = (p) => p === profile ? 'aria-current="page"' : "";
    $("profiles").innerHTML = `<a href="#fleet" ${current()}>${icon("grid")}Fleet overview</a>
    <h2>Clusters</h2>${profiles.map(p => `<a href="${overview(p)}" ${current(p)}>
    ${icon("cluster")}<span>${e(p.name)}${p.environment ? `<small>${e(p.environment)}</small>` : ""}</span><i class="dot ${good(p) ? "ok" : "warn"}" aria-label="${status(p).health}"></i></a>`).join("")}`;
    $("crumb").innerHTML = profile ?
        `<a href="#fleet">Fleet overview</a>${icon("next", 14)}<strong>${e(profile.name)}</strong>` :
        `Workspace ${icon("next", 14)}<strong>Fleet overview</strong>`;
    const name = profile?.name ?? "Fleet overview";
    document.title = `${name}${profile ? " · " + title(tab) : ""} · ClusterGauge`;
    $("heading").innerHTML = `<div class="row"><h1>${e(name)}</h1>${profile ? health(profile) : ""}</div>
    <div class="actions">${profile?.current && status(profile).allowed ? `<button data-action="save" class="btn">${icon("save", 16)}Save snapshot</button>` : ""}
    <button data-action="refresh" class="btn primary" ${refreshing ? "disabled" : ""}>${icon("refresh", 16)}${refreshing ? "Refreshing…" : "Refresh"}</button></div>`;
    $("tabs").innerHTML = profile ? `<nav aria-label="Cluster views">${tabs.map(t => `<a href="#${profile.id}/${t}" ${t === tab ? 'aria-current="page"' : ""}>
    ${icon(t === "overview" ? "grid" : t, 17)}${title(t)}</a>`).join("")}</nav>` : "";
    const failure = profile ? profile.failure : profiles.find(p => p.failure)?.failure;
    $("notice").textContent = failure ||
        (profile?.current && !status(profile).fresh ? "Stale snapshot. Refresh for a new observation." : "");
}
function card(text, value, sub, graph = "") {
    return `<section class="card"><div><h2>${text}</h2><div class="value">${value}</div>
    <div class="sub">${sub}</div></div>${graph}</section>`;
}
function fraction(n, total) {
    return `${n} <span>/ ${total}</span>`;
}
function segmentBars(n, total) {
    if (total > 24)
        return "";
    return `<div class="bars" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < n ? "" : "missing"}"></i>`).join("")}</div>`;
}
function fleet() {
    const healthy = profiles.filter(good).length;
    const expected = profiles.reduce((n, p) => n + p.expectedServers, 0);
    const observed = profiles.reduce((n, p) => n + (p.current ? servers(p.current) : 0), 0);
    const cacheCount = profiles.reduce((n, p) => n + (p.current?.caches.length ?? 0), 0);
    const covered = profiles.every(p => p.current && status(p).allowed && rolesKnown(p.current));
    const counted = profiles.every(p => p.current && status(p).allowed && visible(p.current));
    const donut = profiles.length !== 2 ? icon("cluster", 38) : `<svg class="ring" viewBox="0 0 64 64" aria-hidden="true">${profiles.map((p, i) => `<circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" class="${good(p) ? "ok" : "warn"}"
    stroke-width="9" pathLength="100" stroke-dasharray="47 53" stroke-dashoffset="${-i * 50 - 1.5}"/>`).join("")}</svg>`;
    const stack = `<svg class="stack" viewBox="0 0 68 66" fill="none" aria-hidden="true">
    <path d="m5 44 29-15 29 15-29 16z" fill="#77a0ed"/><path d="m5 34 29-15 29 15-29 16z" fill="#a3c1fb"/>
    <path d="m5 24 29-15 29 15-29 16z" fill="#d8e6ff"/></svg>`;
    const needs = profiles.filter(p => !good(p) && !p.pending);
    const pending = profiles.filter(p => p.pending).length;
    return `<div class="cards">
    ${card("Healthy clusters", fraction(healthy, profiles.length), pending ? pending + " unchecked" : needs.length ?
        `<span class="warn">${needs.length} ${needs.length === 1 ? "needs" : "need"} attention</span>` : "All healthy", donut)}
    ${card("Server nodes", covered ? fraction(observed, expected) : "—", !covered ? "Missing observations" : observed === expected ? "As expected" :
        `${Math.abs(expected - observed)} ${observed < expected ? "below" : "above"} expected`, covered ? segmentBars(observed, expected) : "")}
    ${card("Visible caches", counted ? String(cacheCount) : "—", !counted ? "Missing observations" : profiles.every(p => p.current?.complete) ? "Complete inventory" : "Partial inventory", stack)}
  </div>
  <section class="panel"><div class="panel-head"><h2>Clusters <span class="count">${profiles.length}</span></h2>
    <span class="meta">${icon("check", 15)}${profiles.filter(p => p.reachable).length} reachable</span></div>
    <div class="scroll"><table class="fleet"><thead><tr><th>Cluster</th><th>Reported state</th>
    <th>Servers</th><th>Caches</th><th>Connection</th><th>Last refresh</th><th></th></tr></thead>
    <tbody>${profiles.map(fleetRow).join("")}</tbody></table></div></section>
    ${pending ? '<p class="caption">Open a profile to refresh only that endpoint. Refresh here checks all configured profiles.</p>' : ""}
    ${needs.map(p => finding(p)).join("")}`;
}
function fleetRow(p) {
    const s = p.current;
    return `<tr data-link="${overview(p)}">
    <td><a class="name" href="${overview(p)}">${e(p.name)}</a><div>${health(p)}</div></td>
    <td>${state(p)}</td>
    <td><strong>${s && status(p).allowed && rolesKnown(s) ? servers(s) : "—"}</strong> <span class="muted">/ ${p.expectedServers}</span>
      ${s && status(p).allowed && rolesKnown(s) ? segmentBars(servers(s), p.expectedServers) : ""}</td>
    <td><strong>${s && status(p).allowed && visible(s) ? s.caches.length : "—"}</strong>${s && !s.complete ? '<small class="warn">Partial</small>' : ""}</td>
    <td>${reachability(p)}<small>${auth(p)}</small></td>
    <td>${s ? time(s) : "—"}<small>${freshness(p)}</small></td><td>${icon("next")}</td></tr>`;
}
function finding(p) {
    const s = p.current;
    const { allowed, fresh, health: condition, state: reported } = status(p);
    const details = [reachability(p)];
    if (!s || !allowed)
        details.push(auth(p));
    else {
        details.push(rolesKnown(s) ? `${servers(s)} of ${p.expectedServers} expected server nodes visible` : "Server count unavailable");
        if (reported !== p.expectedState)
            details.push(`${label(reported)} instead of ${label(p.expectedState)}`);
        if (!fresh)
            details.push("snapshot stale");
        if (condition === "Partial")
            details.push("partial inventory");
    }
    return `<section class="finding ${good(p) ? "positive" : ""}">${icon(good(p) ? "check" : "warn", 21)}
    <div><h2>${e(p.name)} ${good(p) ? "meets expectations" : condition === "Partial" ? "has partial coverage" : "needs attention"}</h2>
    <p>${details.join(" · ")}</p></div>
    ${s && allowed ? `<a class="btn" href="#${p.id}/changes">Compare snapshots ${icon("arrow", 16)}</a>` : ""}</section>`;
}
function facts(rows) {
    return `<dl>${rows.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join("")}</dl>`;
}
function summary(p, s) {
    const clients = s.nodes.filter(n => n.role === "client").length;
    const cov = s.coverage;
    return `${finding(p)}
    <div class="cards">
      ${card("Reported state", state(p), "Expected " + label(p.expectedState))}
      ${rolesKnown(s) ? card("Server nodes", fraction(servers(s), p.expectedServers), `${clients} client node${clients === 1 ? "" : "s"}`, segmentBars(servers(s), p.expectedServers)) : card("Server nodes", "—", "Node roles unavailable")}
      ${card("Visible caches", visible(s) ? String(s.caches.length) : "—", s.complete ? "Complete inventory" : "Partial inventory", icon("caches", 38))}
    </div>
    <div class="split"><section class="panel"><div class="panel-head"><h2>Snapshot details</h2></div>
    ${facts([
        ["Reported version", e(s.version) + (p.live ? "" : " (simulated)")],
        ["Source", e(p.endpoint)],
        ["Connection", reachability(p) + " · " + auth(p)],
        ["Last success", s.captured.slice(0, 10) + " · " + time(s)],
        ["Freshness", freshness(p)],
    ])}</section>
    <section class="panel"><div class="panel-head"><h2>Data coverage</h2><span class="meta">${thin(p) ? "Thin · experimental" : p.live ? "REST" : "Demo"}</span></div>
    ${facts(cov ? [
        ["Cluster state", e(cov.state)], ["Topology", e(cov.topology)],
        ["Typed metadata", e(cov.metadata)], ["Size &amp; metrics", thin(p) ? "Size only" : "On request"],
        ["Partition details", "Not implemented"],
    ] : [
        ["State &amp; topology", "Present"],
        ["Cache discovery", s.complete ? "Complete" : "Partial"],
        ["Typed schemas &amp; metrics", "Per cache"],
        ["Partition details", "Not exposed"],
        ["Live REST adapter", "Not implemented"],
    ])}</section></div>`;
}
function nodes(s) {
    if (!topology(s))
        return empty("Topology unavailable · " + e(s.coverage.topology));
    const clients = s.nodes.filter(n => n.role === "client").length;
    const unknown = s.nodes.length - servers(s) - clients;
    return `<section class="panel"><div class="panel-head"><h2>Visible nodes</h2>
    <span class="meta">${unknown ? unknown + " unknown roles" : servers(s) + " servers · " + clients + (clients === 1 ? " client" : " clients")}</span></div>
    <div class="scroll"><table><thead><tr><th>Node ID</th><th>Role</th><th>Snapshot</th></tr></thead>
    <tbody>${s.nodes.map(n => `<tr><td><span class="row">${icon("nodes", 16)}<b>${e(n.id)}</b></span></td>
    <td>${title(n.role)}</td><td>${time(s)}</td></tr>`).join("")}</tbody></table></div></section>`;
}
function caches(s) {
    if (!visible(s))
        return empty("Cache inventory unavailable. See data coverage in Overview.");
    return `<section class="panel"><div class="panel-head">
    <h2>Visible caches <span id="found" role="status" class="count">${s.caches.length}</span></h2>
    <label class="search">${icon("search", 17)}<input type="search" id="search" placeholder="Search caches" aria-label="Search caches" autocomplete="off"><kbd>/</kbd></label>
    </div>${s.complete ? "" : '<div class="hint">Partial inventory · Only visible caches are listed.</div>'}
    <div class="scroll"><table><thead><tr><th>Cache name</th><th>Typed schema</th><th>Metrics</th><th></th></tr></thead>
    <tbody id="results">${cacheRows(s.caches)}</tbody></table></div></section>`;
}
function cacheRows(list) {
    return list.map(c => `<tr data-cache="${e(c.name)}"><td><button data-action="inspect" class="name">
    ${icon("caches", 16)}${e(c.name)}</button></td><td>${e(c.schema ?? "Not exposed")}</td>
    <td>${e(title(c.metrics))}</td><td>${icon("next", 16)}</td></tr>`).join("") ||
        '<tr><td colspan="4" class="empty">No matching caches. Try another name.</td></tr>';
}
function showDialog(name, html) {
    dialog.innerHTML = `<div class="panel-head"><h2 id="dialog-title">${e(name)}</h2>
    <button data-action="close" aria-label="Close">${icon("close", 20)}</button></div>${html}`;
    dialog.showModal();
}
function inspect(p, c) {
    showDialog(c.name, `<p class="caption">${e(p.name)} · Cache details</p>
    ${facts([
        ["Typed schema", e(c.schema ?? "Not exposed")],
        ["Metrics", e(title(c.metrics))],
        ...(c.reads ? [[(p.live ? "Reads · " : "Reads · node ") + e(c.reads.scope), number(c.reads.value)]] : []),
    ])}<div id="metric-info" role="status"></div><div class="entry"><div><b>Entry count</b><small>Cluster · primary entries</small></div>
      <div id="entries" role="status">${c.entries ? number(c.entries.value) :
        `<button data-action="size" data-name="${e(c.name)}" class="btn primary">${p.live && !thin(p) ? "Load size and metrics" : "Load entry count"}</button>`}</div>
    </div>`);
}
async function loadSize(p, name) {
    const snapshot = p.current;
    const cache = snapshot?.caches.find(c => c.name === name);
    if (!cache)
        return;
    const request = ++inspectRequest;
    const active = () => request === inspectRequest && dialog.open && p === profile && snapshot === profile.current;
    $("entries").textContent = "Loading…";
    try {
        const result = await getJSON(`/api/profiles/${encodeURIComponent(p.id)}/caches/${encodeURIComponent(cache.selection ?? name)}`);
        if (!active())
            return;
        if (!belongs(p, result) || result.cache !== name)
            throw new Error("Unexpected source");
        cache.entries = result.entries ?? undefined;
        $("entries").textContent = cache.entries ? number(cache.entries.value) : result.sizeStatus ?? "Unavailable";
        if (p.live) {
            cache.reads = result.reads;
            cache.metrics = result.metricStatus ?? "unavailable";
            dialog.querySelectorAll("dd")[1].textContent = cache.metrics;
            if (result.reads)
                $("metric-info").innerHTML = facts([["Reads · " + e(result.reads.scope), number(result.reads.value)]]);
            const row = Array.from(document.querySelectorAll("tr[data-cache]")).find(r => r.dataset.cache === name);
            if (row)
                row.cells[2].textContent = cache.metrics;
        }
    }
    catch {
        if (active())
            $("entries").textContent = "Count unavailable";
    }
}
function saveSnapshot(p) {
    if (!p.current || !status(p).allowed)
        return;
    const existing = saved.filter(s => belongs(p, s));
    if (existing.some(s => s.captured === p.current.captured)) {
        toast("Already saved. Refresh for a new observation.");
        return;
    }
    if (existing.length >= 12) {
        toast("This tab holds up to 12 saved snapshots per cluster.");
        return;
    }
    saved.push(structuredClone(p.current));
    toast(`${p.name} snapshot saved in this tab. Refresh to compare it.`);
    if (tab === "changes")
        showChanges(p);
}
function timeline(p) {
    const history = [...p.history, ...saved].filter(s => belongs(p, s) && s.captured !== p.current?.captured);
    history.sort((a, b) => Date.parse(a.captured) - Date.parse(b.captured));
    return p.current ? [...history, p.current] : history;
}
function showChanges(p) {
    const list = timeline(p);
    if (list.length < 2) {
        $("view").innerHTML = empty("Two snapshots from this source are required.");
        return;
    }
    const differentDates = list[0].captured.slice(0, 10) !== list[list.length - 1].captured.slice(0, 10);
    const options = (selected) => list.map((s, i) => {
        const name = s === p.current ? "Current" : saved.includes(s) ? "Saved" :
            s === p.history[1] ? "Last healthy" : "Earlier";
        const date = differentDates ? s.captured.slice(5, 10) + " " : "";
        const stamp = list.some(other => other !== s && time(other) === time(s)) ?
            new Date(s.captured).toISOString().slice(11, 23) + " UTC" : time(s);
        return `<option value="${i}" ${selected === i ? "selected" : ""}>${name} · ${date}${stamp}</option>`;
    }).join("");
    $("view").innerHTML = `<section class="panel">
    <div class="compare">
      <label>From<select id="from">${options(list.length - 2)}</select></label>${icon("arrow")}
      <label>To<select id="to">${options(list.length - 1)}</select></label>
      <span class="meta">${e(p.endpoint)}</span>
    </div><div id="delta" aria-live="polite"></div></section>`;
    const from = $("from"), to = $("to");
    function update() {
        const a = list[from.selectedIndex], b = list[to.selectedIndex];
        Array.from(from.options).forEach((o, i) => o.disabled = i >= to.selectedIndex);
        Array.from(to.options).forEach((o, i) => o.disabled = i <= from.selectedIndex);
        const rows = compare(p, a, b);
        $("delta").innerHTML = `<div class="panel-head"><h2>Snapshot changes <span class="count">${rows.length}</span></h2>
      <span class="meta">${icon("clock", 15)}${interval(a, b)} apart</span></div>
      ${!a.complete || !b.complete ? '<div class="hint">Partial inventory · A cache may still exist even if it is no longer visible.</div>' : ""}
      ${rows.length ? `<div class="scroll"><table class="changes"><thead><tr><th>Signal</th><th>Source</th>
        <th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.group}</td><td><b>${e(r.subject)}</b></td><td>${e(r.before)}</td><td>${e(r.after)}</td>
        <td class="${r.warning ? "warn" : "ok"}">${e(r.result)}</td></tr>`).join("")}</tbody></table></div>` :
            empty("No changes in comparable readings.")}
      <p class="foot">Entry counts are compared only when sampled in both snapshots.</p>`;
    }
    from.onchange = to.onchange = update;
    update();
}
function guide() {
    if (profiles.some(p => p.live)) {
        showDialog("Reading guide", `<div class="guide"><p>Open a profile and refresh to check its configured endpoint. Refresh on the fleet screen checks every profile.</p>
      <p>Cache discovery can be partial. Open one cache to request its primary entry count. REST can also return node-local counters. Zero reads may indicate disabled statistics.</p>
      <p>Save a snapshot, refresh and choose Changes to compare samples. Saved snapshots last until this page reloads. All times are UTC.</p></div>`);
        return;
    }
    showDialog("Demo guide", `<div class="guide">
    <p>Explore two synthetic Apache Ignite 2.17 clusters offline. All times are UTC.</p>
    <ol><li>Open <b>Boreal West</b>. Check the expected state and find the missing server in <b>Changes</b>.</li>
    <li>In <b>Caches</b>, press <kbd>/</kbd> to search for <b>orders</b>. Open it and load the entry count.</li>
    <li>Return to <b>Changes</b> to compare the count with the last healthy snapshot. Check the reads counter reset.</li></ol>
    <p><b>Save snapshot</b> keeps the current reading in this tab until reload. Refresh samples the same demo conditions. Readings become stale after five minutes.</p>
    <p>Use Tab and Enter to navigate. Press Esc to close a dialog.</p></div>`);
}
function render() {
    if (dialog.open)
        dialog.close();
    inspectRequest++;
    const [id, view] = location.hash.slice(1).split("/");
    profile = profiles.find(p => p.id === id);
    tab = tabs.find(t => t === view) ?? "overview";
    chrome();
    const s = profile?.current;
    if (!profile)
        $("view").innerHTML = fleet();
    else if (profile.pending)
        $("view").innerHTML = empty("Refresh to check " + e(profile.endpoint));
    else if (!s || !status(profile).allowed)
        $("view").innerHTML = finding(profile) + empty("No current reading available for " + e(profile.endpoint));
    else if (tab === "changes")
        showChanges(profile);
    else if (tab === "nodes")
        $("view").innerHTML = nodes(s);
    else if (tab === "caches")
        $("view").innerHTML = caches(s);
    else
        $("view").innerHTML = summary(profile, s);
}
async function getJSON(path) {
    const response = await fetch(path, { signal: AbortSignal.timeout(9500), redirect: "error", credentials: "omit",
        headers: { "X-ClusterGauge": "read" } });
    if (!response.ok)
        throw new Error("Local request failed");
    return response.json();
}
async function readLive(p) {
    try {
        const next = await getJSON(`/api/profiles/${p.id}/snapshot`);
        if (next.id !== p.id || next.endpoint !== p.endpoint || (next.current && !belongs(p, next.current))) {
            throw new Error("Profile mismatch");
        }
        return { ...next, current: next.current ?? p.current };
    }
    catch {
        return { ...p, pending: false, failure: "Refresh failed. Last successful readings may be stale." };
    }
}
async function refresh(initial = false) {
    if (refreshing)
        return;
    refreshing = true;
    const button = () => document.querySelector("[data-action=refresh]");
    const original = button();
    if (original) {
        original.disabled = true;
        original.textContent = "Refreshing…";
    }
    const route = navigation;
    try {
        const live = profiles.some(p => p.live);
        const data = live ? await Promise.all((profile ? [profile] : profiles).map(readLive))
            : await getJSON("/api/fleet");
        if (data.some(p => p.current && !belongs(p, p.current)))
            throw new Error("Unexpected profile");
        if (!initial && route !== navigation)
            return;
        if (profile) {
            const selected = data.find(p => p.id === profile.id && p.endpoint === profile.endpoint);
            if (!selected)
                throw new Error("Profile unavailable");
            profiles = profiles.map(p => p === profile ? selected : p);
        }
        else {
            profiles = data;
        }
        if (!initial)
            toast(live ? "Refresh complete" : "Demo readings refreshed");
    }
    catch {
        if (!initial && route !== navigation)
            return;
        for (const p of profile ? [profile] : profiles) {
            p.failure = "Refresh failed. Last successful readings may be stale.";
        }
    }
    finally {
        refreshing = false;
        const current = button();
        if (current) {
            current.disabled = false;
            current.innerHTML = icon("refresh", 16) + "Refresh";
        }
    }
    if (profiles.length)
        render();
    else {
        $("notice").textContent = "Local dashboard unavailable. Check that ClusterGauge is running.";
        $("view").innerHTML = '<button class="btn" data-action="refresh">Retry</button>';
    }
    if (!initial)
        button()?.focus();
}
function menu() {
    const small = window.matchMedia("(max-width: 800px)").matches;
    const toggled = document.body.classList.toggle("toggle");
    $("menu").setAttribute("aria-expanded", String(small ? toggled : !toggled));
    if (small && toggled)
        $("profiles").querySelector("a")?.focus();
}
document.addEventListener("click", event => {
    const target = event.target;
    const btn = target.closest("button");
    const cache = target.closest("[data-cache]")?.dataset.cache;
    const link = target.closest("[data-link]")?.dataset.link;
    if (link && !target.closest("a"))
        location.hash = link;
    if (cache && profile) {
        const selected = profile.current?.caches.find(c => c.name === cache);
        if (selected)
            inspect(profile, selected);
        return;
    }
    switch (btn?.dataset.action) {
        case "menu":
            menu();
            break;
        case "guide":
            guide();
            break;
        case "refresh":
            refresh();
            break;
        case "close":
            dialog.close();
            break;
        case "save":
            if (profile)
                saveSnapshot(profile);
            break;
        case "size":
            if (profile)
                loadSize(profile, btn.dataset.name);
            break;
    }
    if (target.closest("a") && window.matchMedia("(max-width: 800px)").matches && document.body.classList.contains("toggle"))
        menu();
});
dialog.addEventListener("close", () => inspectRequest++);
document.addEventListener("input", event => {
    if (event.target !== $("search") || !profile?.current)
        return;
    const term = event.target.value.trim().toLowerCase();
    const list = profile.current.caches.filter(c => c.name.toLowerCase().includes(term));
    $("found").textContent = String(list.length);
    $("results").innerHTML = cacheRows(list);
});
document.addEventListener("keydown", event => {
    if (dialog.open)
        return;
    if (event.key === "/" && $("search") && event.target !== $("search") && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        $("search").focus();
    }
    if (event.key === "Escape" && window.matchMedia("(max-width: 800px)").matches && document.body.classList.contains("toggle")) {
        menu();
        $("menu").focus();
    }
});
window.addEventListener("hashchange", () => {
    if (!profiles.length)
        return;
    navigation++;
    $("toast").textContent = "";
    render();
    $("main").focus();
    window.scrollTo(0, 0);
});
// Update freshness at the threshold without disturbing an open dialog or filter.
let previousHealth = "";
setInterval(() => {
    const next = profiles.map(p => status(p).health + status(p).fresh).join();
    if (previousHealth && previousHealth !== next && !dialog.open) {
        if (!profile || tab === "overview")
            render();
        else
            chrome();
    }
    if (!dialog.open)
        previousHealth = next;
}, 5000);
$("menu").innerHTML = icon("menu", 19);
$("readonly").insertAdjacentHTML("afterbegin", icon("lock", 15));
refresh(true);
