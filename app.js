
"use strict";
if (!location.pathname.endsWith("/")) location.replace(location.pathname + "/" + location.search + location.hash);
// An invite link (#invite=<code>) adds this device for one person. The code leaves the address at once and is
// kept only in this variable until it is used: never stored, never put back in the address.
let inviteCode = null;
if (location.hash.startsWith("#invite=") && location.pathname.endsWith("/")) { inviteCode = location.hash.slice(8); history.replaceState(null, "", location.pathname + location.search); }
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
// Passed over is not a tab of its own: it is folded at the top of Filtered out, and #pass still opens it there
const TABS = ["show", "maybe", "out"], ALL_TABS = ["approved", ...TABS];   // Approved shows only to someone who can see votes
const TAB_NAME = { approved: "Approved", show: "Worth a look", maybe: "Maybe", pass: "Passed over", out: "Filtered out" };
function parseHash() {
  let h = location.hash.slice(1); try { h = decodeURIComponent(h); } catch {}
  if (h.startsWith("l/")) return { open: h.slice(2), view: "list" };
  if (h.startsWith("map/l/")) return { open: h.slice(6), view: "map" };
  const own = (h === "" || h === "map") && location.pathname.match(/\/l\/([^/]+)\/$/);   // a place's own address
  if (own) return { open: own[1], view: h === "map" ? "map" : "list" };
  if (h === "map") return { view: "map" };
  if (h === "pass") return { tab: "out", pass: true, view: "list" };
  return ALL_TABS.includes(h) ? { tab: h, view: "list" } : {};
}
// The address of a place is a real path, <site>/l/<slug>/ (#map for the map view), not only a #fragment: a
// fragment never reaches a server, so every link pasted into a chat would preview alike. This same page is
// served at that path, with the place's name, text and photo in its head for whoever fetches a preview
// (digs/share.py), and it opens that place. The older #l/<id> and #map/l/<id> links still open the same place.
const ROOT = location.pathname.replace(/l\/[^/]+\/$/, "");   // the site's own folder
const slugOf = id => String(id).replace(/[^A-Za-z0-9_-]/g, "-");
const addrFor = (id, map) => ROOT + "l/" + slugOf(id) + "/" + (map ? "#map" : "");
const titleOf = l => [l.source !== "streeteasy" && l.address || l.title, l.price ? "$" + l.price.toLocaleString("en-US") : ""].filter(Boolean).join(" · ");
// every change of address goes through here, so the tab's title names the place whose address is showing
function setAddr(u) {
  history.replaceState(null, "", u);
  const m = location.pathname.match(/\/l\/([^/]+)\/$/), l = m && state.data && resolve(m[1]);
  document.title = l ? titleOf(l) + " · Digs" : "Digs";
}
const first = parseHash();
const savedTab = () => { const t = store.get("digs.tab", "show"); return t === "pass" ? "out" : t; };   // saved before Passed over moved
const state = { data: null, view: first.view || store.get("digs.view", "list"), tab: first.tab || savedTab(), beds: "any", fresh: false, sort: "newest",
  goneOpen: false,   // the fold of approved places no longer listed, for this visit only
  hidOpen: { show: false, maybe: false },   // each tab's fold of hidden places, for this visit only
  passOpen: !!first.pass || (!first.tab && store.get("digs.tab", "") === "pass"),   // the Passed over fold, for this visit only
  open: null, voting: null, idx: {}, hover: null, swiped: 0, who: store.get("digs.who", ""), enter: true,
  passed: store.get("digs.passed", false), minScore: store.get("digs.minScore", 50) };
const lastVisit = store.get("digs.lastVisit", null);
const LINE = { 1: "red", 2: "red", 3: "red", 4: "green", 5: "green", 6: "green", A: "blue", C: "blue", E: "blue", B: "orange", D: "orange", F: "orange", M: "orange", N: "yellow", Q: "yellow", R: "yellow", W: "yellow", G: "lime", S: "grey", J: "brown", Z: "brown", L: "grey" };
const LINE_HEX = { red: "#d82233", green: "#009952", orange: "#eb6800", yellow: "#e0a800", blue: "#0062cf", lime: "#799534", grey: "#7c858c", brown: "#8e5c33" };
const ICON = {
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v11H3V10h4zm0 0 4-8a2.5 2.5 0 0 1 2.5 2.5V8h5.3a2 2 0 0 1 2 2.4l-1.5 8a2 2 0 0 1-2 1.6H7"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 14V3h4v11h-4zm0 0-4 8a2.5 2.5 0 0 1-2.5-2.5V16H5.200a2 2 0 0 1-2-2.400l1.500-8A2 2 0 0 1 6.700 4H17"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L11.900 5.700"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.300-1.300"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.500 4.500L19 7.500"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.500"/></svg>',
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A9.800 9.800 0 0 1 12 5c5 0 8.500 4.300 9.500 7-.4 1.100-1.200 2.400-2.300 3.600M6.400 6.500C4.500 7.800 3.100 9.800 2.500 12c1 2.700 4.500 7 9.500 7 1.800 0 3.400-.5 4.800-1.400"/><path d="M9.900 9.900a3 3 0 0 0 4.200 4.200"/></svg>',
  show: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.500 12C3.500 9.300 7 5 12 5s8.500 4.300 9.500 7c-1 2.700-4.500 7-9.500 7s-8.500-4.300-9.500-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  chev: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6.200l4 4 4-4"/></svg>'
};
const ago = iso => { if (!iso) return "never"; const m = Math.round((Date.now() - new Date(iso)) / 60000); if (m < 1) return "just now"; if (m < 60) return m + " min ago"; const h = Math.round(m / 60); if (h < 36) return h + " h ago"; return Math.round(h / 24) + " d ago"; };
const money = n => n == null ? "—" : "$" + Number(n).toLocaleString("en-US");
// what a map marker says: the rent. A small dot, and a pin while the map is zoomed out, give it to the nearest
// hundred ("3.6k"); a pin on a map zoomed in far enough for pins to stand apart gives it in full.
const dotRent = l => l.price == null ? "—" : Math.round(l.price / 100) / 10 + "k";
const NEAR = 13;   // from this zoom up, pins carry the full rent
const bedsTxt = l => l.beds == null ? "? bed" : (l.beds === 0 ? "Studio" : l.beds + " bed");
const srcName = s => ({ streeteasy: "StreetEasy", craigslist: "Craigslist", listingsproject: "Listings Project", openigloo: "Openigloo", nooklyn: "Nooklyn", zumper: "Zumper", manual: "Added by hand" }[s] || s);
const lines = arr => (arr || []).map(x => `<span class="ln ${LINE[x] || ""}">${esc(x)}</span>`).join("");
const byId = id => state.data && state.data.listings.find(x => x.id === id);
const elOf = id => $(`#main [data-id="${CSS.escape(id)}"]`);
const myVote = l => (l.votes || []).filter(v => v.voter === me()).slice(-1)[0];
const net = l => (l.votes || []).reduce((a, v) => a + v.vote, 0);
const isNew = l => lastVisit ? l.first_seen > lastVisit : false;
const DAY = 86400000;
const domDays = l => l.market && l.market.listed_at ? Math.max(0, Math.floor((Date.now() - new Date(l.market.listed_at)) / DAY)) : null;
const shortDate = iso => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dateTxt = iso => { const d = new Date(iso); return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
const dayDate = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };   // a calendar day, not a UTC instant
// a link may name a merged duplicate: follow the feed's aliases to the place that is shown
function resolve(id) {
  const a = state.data.aliases || {};
  if (!byId(id) && !a[id]) {   // a slug from a listing's path: find the id it was made from
    const hit = state.data.listings.find(l => slugOf(l.id) === id) || Object.keys(a).find(k => slugOf(k) === id);
    if (hit) id = hit.id || hit;
  }
  for (let i = 0; i < 4 && id; i++) { const l = byId(id); if (l) return l; id = a[id]; }
  return null;
}
const home = l => l.gone || !l.gate_pass ? "out" : ["show", "maybe", "pass"].includes(l.eval?.verdict) ? l.eval.verdict : "pass";
const passSide = id => { const l = id && byId(id); return !!l && home(l) === "pass"; };   // shown in the Passed over fold
const onMap = l => !l.gone && l.gate_pass && l.lat != null && l.lon != null && (["show", "maybe"].includes(l.eval?.verdict) || (l.eval?.verdict === "pass" && l.eval.score != null));
function goneTxt(l) {
  const g = l.gone, lab = String(g.label || "").trim(), since = g.at ? " since " + dateTxt(g.at) : "";
  return !lab || /^no longer listed$/i.test(lab) ? "No longer listed" + since : `${lab} · no longer listed${since}`;
}
// Posters shout. Calm a title down so it reads as a name, not an advert.
function cleanTitle(l) {
  let t = String(l.title || l.address || "Listing").replace(/[*_~|^]+/g, " ").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/\s*[!.]{2,}/g, " ").replace(/\s+/g, " ").trim();
  const letters = t.replace(/[^A-Za-z]/g, "");
  if (letters.length > 10 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.6)
    t = t.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  return t;
}
const areaTxt = l => { const a = String(l.area || "Brooklyn").split(/[\/,@]/)[0].trim() || "Brooklyn"; return a.length > 32 ? a.slice(0, 31) + "…" : a; };
const factsTxt = l => [bedsTxt(l), l.baths ? l.baths + " bath" : "", l.sqft ? Number(l.sqft).toLocaleString("en-US") + " sq ft" : ""].filter(Boolean).join(" · ");
const keeps = l => (state.beds === "any" || String(l.beds) === state.beds) && (!state.fresh || (domDays(l) != null && domDays(l) <= 3));

/* ---------- motion ---------- */
const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SLOW = +new URLSearchParams(location.search).get("slow") || 1;   // add ?slow=5 to the address to watch a transition
const EASE = "cubic-bezier(.32,.72,0,1)", OUT = "cubic-bezier(.2,.7,.2,1)";
function bezier(x1, y1, x2, y2) {
  const f = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return x => { let lo = 0, hi = 1, t = x; for (let i = 0; i < 24; i++) { const v = f(x1, x2, t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; } return f(y1, y2, t); };
}
const ease = bezier(.32, .72, 0, 1);   // the same curve as --ease, for motion driven from script
function anim(el, frames, o = {}) {
  if (STILL || !el) return null;
  return el.animate(frames, { easing: EASE, fill: "backwards", ...o, duration: (o.duration || 300) * SLOW, delay: (o.delay || 0) * SLOW });
}
const rise = (el, delay = 0, d = 10) => anim(el, [{ opacity: 0, transform: `translateY(${d}px)` }, { opacity: 1, transform: "none" }], { duration: 380, delay, easing: OUT });
// a marker that slides to whichever control is selected, from wherever it last was
const marks = {};
function mark(key, el, target, under) {
  if (!el || !target || !el.offsetParent) return;
  // measured against the box the marker is drawn in, so it lands under the right row however the controls wrap
  const box = el.offsetParent, b = box.getBoundingClientRect(), r = target.getBoundingClientRect();
  const to = { x: r.left - b.left - box.clientLeft + box.scrollLeft, y: under ? r.bottom - b.top - box.clientTop - 2 : 0, w: r.width }, from = marks[key];
  const at = m => ({ width: m.w + "px", transform: `translate(${m.x}px,${m.y}px)` });
  Object.assign(el.style, at(to));
  if (from && to.w && (from.x !== to.x || from.y !== to.y || from.w !== to.w)) anim(el, [at(from), at(to)], { duration: 300 });
  marks[key] = to;
}
function placeMarks() {
  mark("view", $(".view .thumb"), $(".view [aria-pressed=true]"));
  mark("tab", $("#nav .ink"), $("#nav .tab[aria-selected=true]"), true);
  mark("beds", $(".seg[aria-label=Bedrooms] .thumb"), $(".seg[aria-label=Bedrooms] [aria-pressed=true]"));
}
// The tabs and filters wrap onto more rows as the page narrows, and not only when the window is resized
// (a scrollbar arriving, the counts changing). Whenever the bar's row moves, put the markers back without motion.
new ResizeObserver(() => { for (const k in marks) delete marks[k]; placeMarks(); }).observe($("#nav"));
addEventListener("resize", () => { for (const k in marks) delete marks[k]; placeMarks(); });

async function load(first) {
  const r = await fetch(ROOT + "api/listings.json?v=3", { cache: "no-store" });
  state.data = await r.json();
  // the private site serves its own photo copies by a relative address (photo/…); pin them to the site root
  const pin = u => typeof u === "string" && u.startsWith("photo/") ? ROOT + u : u;
  for (const l of state.data.listings) { if (l.cover) l.cover = pin(l.cover); for (const k of ["photos", "plans"]) if (l[k]) l[k] = l[k].map(pin); }
  spots = null;
  if (first && state.data.voting && state.data.voting.api) {
    // The public copy names the vote service. Someone who was signed in here before waits a moment for their
    // votes, so the page does not first draw itself without them; everyone else sees it at once.
    V.api = votingApi(state.data.voting.api);
    document.documentElement.classList.toggle("vt", !!V.api);
    if (V.api) { const boot = bootVotes(); if (V.remembered || inviteCode != null || state.tab === "approved") await Promise.race([boot, wait(2500)]); }
  }
  attachVotes();
  if (first) { route(true); V.routed = true; V.sig = votesSig(); } else render();
  if (!first && V.person) pullState();
  store.set("digs.lastVisit", state.data.generated);
}

function groups() {
  const g = { show: [], maybe: [], pass: [], out: [], pending: [], approved: [], hid: { show: [], maybe: [] }, done: [] };
  const inAp = state.view === "list" && state.tab === "approved";
  const ap = showApproved();
  for (const l of state.data.listings) {
    if (ap && isApproved(l)) g.approved.push(l);
    if (l.gone || !l.gate_pass) { g.out.push(l); continue; }
    const v = l.eval && l.eval.verdict;
    // a contacted place is listed under Approved alone; the one that is open stays where it was opened
    if ((v === "show" || v === "maybe") && doneWith(l) && (inAp || l.id !== state.open)) g.done.push(l);
    else if (v === "show" || v === "maybe") (isHid(l) ? g.hid[v] : g[v]).push(l); else if (v === "pass") g.pass.push(l); else g.pending.push(l);
  }
  return g;
}
function sorted(list) {
  const out = list.filter(keeps);
  const key = { score: l => -(l.eval?.score ?? 0), newest: l => -new Date(l.market?.listed_at || l.first_seen), price: l => l.price ?? 9e9 }[state.sort];
  out.sort((a, b) => key(a) - key(b));
  out.sort((a, b) => (net(b) > 0) - (net(a) > 0) || (net(a) < 0) - (net(b) < 0));
  return out;
}
// Approved, in the order of the work: to contact first, then contacted
function approvedList(g) {
  const at = l => Math.max(0, ...(l.votes || []).filter(v => v.vote > 0).map(v => +new Date(v.at) || 0));
  return [...g.approved].sort((a, b) => STATUSES.indexOf(statusOf(a)) - STATUSES.indexOf(statusOf(b)) || at(b) - at(a));
}
function currentList() {
  const g = groups(), t = state.tab;
  if (t === "out") return state.passOpen ? sorted(g.pass) : [];
  if (t === "approved") return approvedList(g).filter(l => state.goneOpen || !l.gone);
  return [...sorted(g[t]), ...(state.hidOpen[t] ? sorted(g.hid[t]) : [])];
}

/* ---------- header ---------- */
function renderHeader(g) {
  const d = state.data, src = ["streeteasy", "craigslist", "listingsproject", "openigloo", "nooklyn"];
  const oks = src.map(s => d.last_ok["collect:" + s]).filter(Boolean).sort();
  const failing = src.filter(s => !d.last_ok["collect:" + s] || (d.runs["collect:" + s] || {}).status === "error");
  $("#updated").innerHTML = `<i class="dot ${failing.length ? "err" : ""}"></i>${failing.length ? esc(failing.map(srcName).join(", ")) + " not updating" : `<span class="uw">Updated </span>` + ago(oks[oks.length - 1])}`;
  const reviewed = g.show.length + g.maybe.length + g.pass.length + g.hid.show.length + g.hid.maybe.length + g.done.length;
  $("#sources").innerHTML =
    (d.criteria ? `<div>Brooklyn rentals up to <b>${money(d.criteria.budget)}</b>.</div>` : "") +
    src.map(s => { const ok = d.last_ok["collect:" + s], bad = failing.includes(s); return `<div><i class="dot ${!ok ? "off" : bad ? "err" : ""}"></i>${srcName(s)}: <b>${ok ? "checked " + ago(ok) : "not connected yet"}</b>${ok && bad ? " (the latest check failed)" : ""}</div>`; }).join("") +
    `<div><b>${d.listings.length}</b> listings found · <b>${d.listings.length - g.out.length}</b> in your area · <b>${reviewed}</b> reviewed${g.pending.length ? ` · <b>${g.pending.length}</b> waiting for review` : ""}</div>` +
    (d.readonly ? "" : `<div>${state.who ? `Voting as <b>${esc(state.who)}</b> · ` : ""}<button id="whoBtn">${state.who ? "change" : "Set your name to vote"}</button></div>`);
  if ($("#whoBtn")) $("#whoBtn").onclick = askWho;
  for (const b of $$("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
  paintAcct();
}
$("#updated").onclick = () => { const s = $("#sources"); s.hidden = !s.hidden; $("#updated").setAttribute("aria-expanded", String(!s.hidden)); if (!s.hidden) rise(s, 0, -6); };
for (const b of $$("[data-view]")) {
  b.onclick = () => setView(b.dataset.view);
  if (b.dataset.view === "map") for (const ev of ["pointerenter", "touchstart", "focus"]) b.addEventListener(ev, () => loadMapLib(), { passive: true, once: true });   // fetch the map on intent
}
function askWho() {
  const n = prompt("Your first name (your votes are saved under it):", state.who || "");
  if (n && n.trim()) { state.who = n.trim().slice(0, 40); store.set("digs.who", state.who); renderHeader(groups()); }
  return !!state.who;
}
function setView(v) {
  if (v === state.view) return;
  finishMorph(); unpeek(true);
  Object.assign(state, { view: v, open: null, voting: null, enter: true });
  store.set("digs.view", v);
  setAddr(ROOT + "#" + (v === "map" ? "map" : state.tab));
  window.scrollTo({ top: 0 });
  render();
}

const filtersHtml = (sort = true) => {
  const seg = (v, t) => `<button data-beds="${v}" aria-pressed="${state.beds === v}">${t}</button>`;
  return `<div class="seg" role="group" aria-label="Bedrooms"><span class="thumb"></span>${seg("any", "Any size")}${seg("1", "1 bed")}${seg("2", "2 bed")}${seg("3", "3 bed")}</div>
      <button class="tog" id="fFresh" aria-pressed="${state.fresh}" title="Only places listed in the last 3 days">Last 3 days</button>` +
    (sort ? `<select id="fSort" aria-label="Sort"><option value="newest">Newest listed</option><option value="score">Best first</option><option value="price">Lowest rent</option></select>` : "");
};
// the filters sit in the tab bar, or at the top of the Passed over fold; wired wherever they are
function wireFilters() {
  const reset = () => { state.open = null; state.voting = null; state.enter = true; };
  for (const b of $$("[data-beds]")) b.onclick = () => { if (b.dataset.beds === state.beds) return; reset(); state.beds = b.dataset.beds; render(); };
  if ($("#fFresh")) $("#fFresh").onclick = () => { reset(); state.fresh = !state.fresh; render(); };
  if ($("#fSort")) { $("#fSort").value = state.sort; $("#fSort").onchange = e => { reset(); state.sort = e.target.value; render(); }; }
}
function renderNav(g) {
  const common = filtersHtml(false);
  const reset = () => { state.open = null; state.voting = null; state.enter = true; };
  if (state.view === "map") {
    const scores = g.pass.map(l => l.eval?.score).filter(s => s != null), lo = scores.length ? Math.floor(Math.min(...scores) / 5) * 5 : 0, hi = scores.length ? Math.max(...scores) : 0;
    state.minScore = Math.max(lo, Math.min(hi, state.minScore));
    $("#nav").innerHTML = `<div class="mcount" id="mcount"></div><div class="filters">${common}
      ${scores.length ? `<label class="sw"><input type="checkbox" id="fPassed" ${state.passed ? "checked" : ""}><i></i><span>Passed over</span></label>
      <div class="thr ${state.passed ? "on" : ""}"><div><input type="range" id="fMin" min="${lo}" max="${hi}" step="1" value="${state.minScore}" aria-label="Lowest score to show"><output id="fMinOut" for="fMin"></output></div></div>` : ""}</div>`;
    if (scores.length) {
      $("#fPassed").onchange = e => { state.passed = e.target.checked; store.set("digs.passed", state.passed); $("#nav .thr").classList.toggle("on", state.passed); applyPassed(); setMapCount(); if (!state.passed && M.peek && !M.markers.has(M.peek)) unpeek(true); };
      $("#fMin").oninput = e => { state.minScore = +e.target.value; applyPassed(); setMapCount(); };
      $("#fMin").onchange = () => store.set("digs.minScore", state.minScore);
    }
    setMapCount();
  } else {
    const count = k => k === "approved" && remote() && !V.st ? "" : k === "approved" ? g.approved.filter(l => !l.gone).length : k === "out" ? g.out.length + g.pass.length : g[k].length;
    $("#nav").innerHTML = `<div class="tabrow">` + tabsShown().map(k => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${state.tab === k}">${TAB_NAME[k]}<span class="n">${count(k)}</span></button>`).join("") + `<span class="ink"></span></div>` +
      (state.tab === "out" || state.tab === "approved" ? "" : `<div class="filters">${filtersHtml()}</div>`);
    for (const b of $$(".tab")) b.onclick = () => { if (b.dataset.tab === state.tab) return; reset(); state.tab = b.dataset.tab; store.set("digs.tab", state.tab); setAddr(ROOT + "#" + state.tab); render(); window.scrollTo({ top: 0 }); };
    // on a phone whose tabs run wider than the bar, the row slides so the selected one is in view
    const tr = $("#nav .tabrow"), sel = $("#nav .tab[aria-selected=true]");
    if (tr && sel && tr.scrollWidth > tr.clientWidth) tr.scrollLeft = Math.min(Math.max(0, sel.offsetLeft - (tr.clientWidth - sel.offsetWidth) / 2), tr.scrollWidth - tr.clientWidth);
  }
  wireFilters();
  placeMarks();
}

/* ---------- photos ---------- */
const gallery = l => [...(l.photos || []), ...(l.plans || [])];
function photoIdx(l) {
  const imgs = gallery(l); if (!imgs.length) return 0;
  const i = state.idx[l.id] ?? Math.max(0, imgs.indexOf(l.cover));
  return Math.min(Math.max(0, i), imgs.length - 1);
}
const countTxt = (l, i) => { const np = (l.photos || []).length, n = gallery(l).length; return i >= np ? `floor plan · ${i + 1} / ${n}` : `${i + 1} / ${n}`; };
function coverHtml(l) {
  const imgs = gallery(l), pi = photoIdx(l), np = (l.photos || []).length;
  return `<div class="cover ${pi >= np && imgs.length ? "plan" : ""}">${imgs.length ? `<img src="${esc(imgs[pi])}" alt="" loading="lazy" data-zoom>` : ""}
    ${imgs.length > 1 ? `<button class="step pv" data-step="-1" aria-label="Previous photo"><span>‹</span></button><button class="step nx" data-step="1" aria-label="Next photo"><span>›</span></button>` : ""}
    ${isNew(l) ? '<span class="badge">NEW</span>' : ""}<span class="count">${imgs.length ? countTxt(l, pi) : "no photos"}</span></div>`;
}
function thumbsHtml(l) {
  const pi = photoIdx(l), np = (l.photos || []).length;
  return gallery(l).map((u, i) => `<img src="${esc(u)}" data-thumb="${i}" class="${i >= np ? "plan" : ""}${i === pi ? " sel" : ""}" alt="" loading="lazy">`).join("");
}
// the next photo fades in over the old one, nudged from the side it came from, once it has loaded
function swapPhoto(cover, url, dir, plan) {
  const seq = cover._seq = (cover._seq || 0) + 1, next = new Image();
  next.alt = ""; next.dataset.zoom = ""; next.src = url;
  const go = () => {
    if (cover._seq !== seq || !cover.isConnected) return;
    const olds = $$("img", cover);
    if (olds.length) olds[olds.length - 1].after(next); else cover.prepend(next);
    cover.classList.toggle("plan", plan);
    const a = anim(next, [{ opacity: 0, transform: `translateX(${dir * 16}px)` }, { opacity: 1, transform: "none" }], { duration: 240, easing: OUT });
    const drop = () => olds.forEach(o => o.remove());
    if (a) a.finished.then(drop, drop); else drop();
  };
  if (next.decode) next.decode().then(go, go); else go();
}
// move a place's photo without re-rendering anything
function showPhoto(l, i, dir = 0) {
  const imgs = gallery(l), el = elOf(l.id); if (!imgs.length || !el || !el.classList.contains("item")) return;
  i = (i + imgs.length) % imgs.length; if (i === photoIdx(l)) return;
  state.idx[l.id] = i;
  const cover = $(".cover", el);
  swapPhoto(cover, imgs[i], dir, i >= (l.photos || []).length);
  $(".count", cover).textContent = countTxt(l, i);
  $$(".thumbs img", el).forEach((t, k) => t.classList.toggle("sel", k === i));
  const sel = $(".thumbs img.sel", el), strip = $(".thumbs", el);
  if (sel) strip.scrollTo({ left: sel.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + sel.clientWidth / 2, behavior: STILL ? "auto" : "smooth" });
  [imgs[(i + 1) % imgs.length], imgs[(i - 1 + imgs.length) % imgs.length]].forEach(u => { new Image().src = u; });
}

/* ---------- a place ---------- */
function pips(blk) {
  const s = blk && blk.score; if (!s) return '<span class="v dim">—</span>';
  return `<span class="v" title="${s} out of 5"><span class="pips ${s <= 1 ? "vlow" : s <= 2 ? "low" : ""}">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= s ? "on" : ""}"></i>`).join("")}</span></span>`;
}
// Nearby stations, with an optional preferred station on the private site.
function trainsHtml(l, max = 3) {
  const m = l.metrics; if (!m) return '<span class="tr"><i>Location not given</i></span>';
  const out = [], seen = new Set();
  if (m.preferred) { out.push(m.preferred); seen.add(m.preferred.name); }
  for (const s of m.stations || []) { if (out.length >= max) break; if (!seen.has(s.name)) { seen.add(s.name); out.push(s); } }
  if (!out.length) return `<span class="tr"><i>No train within 12 minutes</i></span>`;
  return out.slice(0, max).map(s => `<span class="tr" title="${esc(s.name)}">${lines(s.lines.slice(0, 5))}<b>${s.walk_min} min</b><i>${esc(s.name)}</i></span>`).join("");
}
const whenTxt = d => d === 0 ? "Listed today" : d === 1 ? "Listed yesterday" : d + " days on market";
function whenHtml(l) {
  if (l.gone) return `<span class="when"></span>`;
  const d = domDays(l); if (d == null) return `<span class="when">found ${ago(l.first_seen)}</span>`;
  return d <= 1 ? `<span class="when"><span class="pill fresh">${whenTxt(d)}</span></span>` : `<span class="when">${whenTxt(d)}</span>`;
}
function mapQuery(l) {
  const has = l.lat != null && l.lon != null;
  if (!has && !l.address && !l.area) return null;
  return { has, q: encodeURIComponent(has ? `${l.lat},${l.lon}` : [l.address, l.area, "Brooklyn, NY"].filter(Boolean).join(", ")), zoom: has || l.address ? 15 : 13,
    note: !has ? (l.address ? "Located from the address in the listing." : "No exact location given: this is the neighbourhood.") : l.source === "craigslist" ? "Pin as the poster placed it; it may be approximate." : "" };
}
const gmaps = m => `https://www.google.com/maps/search/?api=1&query=${m.q}`;
function mapHtml(l) {
  const m = mapQuery(l); if (!m) return "";
  return `<div class="mapbox"><iframe loading="lazy" title="Map of ${esc(cleanTitle(l))}" referrerpolicy="no-referrer" src="https://www.google.com/maps?q=${m.q}&z=${m.zoom}&output=embed"></iframe></div>
    <div class="mapnote"><span>${m.note}</span><a href="${gmaps(m)}" target="_blank" rel="noopener">Open in Google Maps ↗</a></div>`;
}
function headline(l, e) {
  if (!l.gate_pass) return l.gate_reason || "";
  if (e.headline) return e.headline;
  if (e.verdict === "error") return e.error || "Review unavailable.";
  return TAB_NAME[e.verdict] ? TAB_NAME[e.verdict] + (e.score == null ? "" : ` · ${e.score}/100`) : "Waiting for review.";
}
// `solo` is the card on its own beside the big map: one column, no map of its own
function card(l, open, solo) {
  const e = l.eval || {}, n = net(l), b = l.building, ap = showApproved() && isApproved(l);
  return `<article class="item ${open ? "open" : ""} ${solo ? "solo" : ""} ${!solo && mapQuery(l) ? "" : "nomap"} ${n > 0 ? "up" : n < 0 ? "down" : ""} ${l.gone ? "gone" : ""}" data-id="${esc(l.id)}" tabindex="0" aria-expanded="${!!open}" aria-label="${esc(cleanTitle(l))}">
    <div class="left">
      ${coverHtml(l)}
      <div class="thumbs">${open ? thumbsHtml(l) : ""}</div>
      ${solo ? "" : mapHtml(l)}
    </div>
    <div class="tx">
      <div class="head">
        ${l.gone ? `<div class="gonebar">${esc(goneTxt(l))}</div>` : ""}${!l.gone && isHid(l) ? `<div class="gonebar hid">Hidden</div>` : ""}
        <div class="l1"><span class="price">${money(l.price)}${l.net_price && l.net_price !== l.price ? `<small>${money(l.net_price)} net</small>` : ""}</span><span class="facts">${esc(factsTxt(l))}</span>${whenHtml(l)}<button class="x" data-close aria-label="Close" title="Close (Esc)">×</button></div>
        <div class="l2"><span class="area">${esc(areaTxt(l))}</span>${esc(cleanTitle(l))}</div>
        ${ap ? apvHtml(l) : ""}
        <p class="say">${esc(headline(l, e))}</p>
      </div>
      <div class="base"><div class="trains"><span class="k">Trains</span><div class="trs">${trainsHtml(l)}</div></div>
      <div class="stats">
        <div class="st"><span class="k">Building</span>${b && b.grade ? `<span class="v"><span class="g ${esc(b.grade)}">${esc(b.grade)}</span></span>` : '<span class="v dim">—</span>'}</div>
        <div class="st"><span class="k">Light</span>${pips(e.light)}</div>
        <div class="st"><span class="k">Space</span>${pips(e.space)}</div>
      </div></div>
      <div class="more">${open ? moreHtml(l, solo) : ""}</div>
    </div>
  </article>`;
}
function row(l) {
  const e = l.eval || {}, d = domDays(l);
  return `<div class="row" data-id="${esc(l.id)}" tabindex="0">${l.cover ? `<img src="${esc(l.cover)}" alt="" loading="lazy">` : "<span></span>"}
    <div><div class="t">${esc(cleanTitle(l))} <span>· ${esc(areaTxt(l))} · ${bedsTxt(l)}${d != null ? " · " + (d === 0 ? "listed today" : d === 1 ? "listed yesterday" : d + " days") : ""}</span></div><div class="h">${esc(headline(l, e))}</div></div>
    <div class="p">${money(l.price)}<small>${e.score != null ? "score " + e.score : ""}</small></div></div>`;
}

/* ---------- what an opened card adds ---------- */
function meter(label, blk) {
  const s = blk && blk.score; if (!s) return "";
  return `<div class="meter" title="${s} out of 5">${label}<span class="pips ${s <= 1 ? "vlow" : s <= 2 ? "low" : ""}">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= s ? "on" : ""}"></i>`).join("")}</span></div>`;
}
function buildingBlock(l) {
  const b = l.building; if (!b) return `<p class="mut" style="margin:0">No city record matched this address.</p>`;
  const f = b.facts || {};
  const facts = [f.units ? f.units + " units" : "", f.year_built ? "built " + f.year_built : "", f.floors ? f.floors + " floors" : "", f.elevator === true ? "elevator" : "", f.rent_stabilized_likely ? "likely rent-stabilized" : ""].filter(Boolean).join(" · ");
  const reasons = (b.grade_reasons || []).slice(0, 3);
  return `<div class="bldg"><div class="grade ${esc(b.grade || "")}">${esc(b.grade || "?")}</div><div>
    ${facts ? `<div class="bfacts">${esc(facts)}</div>` : ""}
    ${reasons.length ? `<ul class="pc plain">${reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : `<div>${"AB".includes(b.grade || "?") ? "No serious open issues in the city's records." : esc(b.summary || "")}</div>`}
    <a href="${esc(b.safenest_url)}" target="_blank" rel="noopener" style="font-size:13.5px">SafeNest page ↗</a></div></div>`;
}
// folded: a line to tap open, then the whole list
function tourBlock(checks) {
  if (!checks.length) return "";
  return `<div class="sec"><details class="fold tour"><summary>Check on a tour <span class="mut">· ${checks.length}</span></summary><ul class="pc chk" style="margin-top:8px">${checks.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details></div>`;
}
function voteArea(l) {
  // reason tags as small tags; the private copy before voting moved keeps its bracketed list as it was
  const tagsHtml = x => !x.tags?.length ? "" : legacy() ? ` <span>[${x.tags.map(esc).join(", ")}]</span>` : " " + x.tags.map(t => `<span class="vtag">${esc(t)}</span>`).join("");
  const votes = (l.votes || []).map(x => `<div><b>${esc(x.voter)}</b> ${x.vote > 0 ? "liked it" : "passed"}${x.reason ? `: “${esc(x.reason)}”` : ""}${tagsHtml(x)}</div>`).join("");
  // the vote service cannot be reached: say so where the votes would be, unless the contact step above says it
  const off = remote() && V.down && (V.person || V.remembered) && !contactHtml(l) ? offNote() : "";
  let box = "";
  if (state.voting && state.voting.id === l.id) {
    const dir = state.voting.vote, tags = l.eval?.tags || [];
    box = `<div class="votebox">
      <div class="hint">${dir > 0 ? "What do you like about it?" : "What rules it out?"} Your reason shapes what gets shown next.</div>
      <textarea maxlength="1000" placeholder="${dir > 0 ? "e.g. the bay windows and the separate kitchen" : "e.g. living room too dark, fourth-floor walk-up"}">${esc(state.voting.reason || "")}</textarea>
      <div class="tagrow">${tags.map(t => `<span class="chip ${state.voting.tags.includes(t) ? "on" : ""}" data-tag="${esc(t)}">${esc(t)}</span>`).join("")}</div>
      <button class="btn primary" data-save>Save ${dir > 0 ? "like" : "pass"}</button> <button class="btn" data-cancel>Cancel</button>
      ${myVote(l) ? '<button class="btn" data-clear>Remove my vote</button>' : ""}
    </div>`;
  }
  // the private copy, once voting moved to the public site, shows where an approved place stands, read-only
  const s = mirror() && isApproved(l) && l.status, st = s ? `<div><b>${esc(STATUS_NAME[statusOf(l)])}</b>${s.note ? `: “${esc(s.note)}”` : ""}${s.by ? ` · ${esc(personName(s.by))}${s.at ? ", " + esc(dateTxt(s.at)) : ""}` : ""}</div>` : "";
  return votes || box || off ? `<div class="sec"><h3>Your votes</h3>${votes || st ? `<div class="voted">${votes}${st}</div>` : ""}${box}${off}</div>` : "";
}
// What the unit last went for, set against today's rent, and the whole record behind a fold.
const EVENT = { listed: "Listed", price_change: "Price changed", rented: "Rented", delisted: "Taken off the market", relisted: "Relisted", other: "Other" };
const monthYear = s => dayDate(s).toLocaleDateString("en-US", { month: "short", year: "numeric" });
function rentBlock(l) {
  const m = l.market || {}, lr = m.last_rental, hist = (Array.isArray(m.history) ? m.history : []).filter(h => h && h.date);
  if (!lr && hist.length < 2) return "";   // a lone entry is this listing going up, which the card already says
  let line = "";
  if (lr) {
    const d = lr.price != null && l.price != null ? l.price - lr.price : null, pct = d && lr.price ? Math.abs(d) / lr.price * 100 : 0;
    const cmp = d == null ? "" : d === 0 ? "same as now" : `now ${d > 0 ? "+" : "−"}${money(Math.abs(d))} (${pct < 1 ? "under 1" : Math.round(pct)}%)`;
    const what = lr.price != null ? `<b>${money(lr.price)}</b> asking${lr.date ? ", " + monthYear(lr.date) : ""}` : `<b>${esc(lr.label || EVENT[lr.event] || "On the market")}</b>`;
    line = `<div class="line"${lr.basis ? ` title="${esc(lr.basis)}"` : ""}>${what}${cmp ? `<span class="cmp"> · ${cmp}</span>` : ""}</div>`;
  }
  const rows = hist.map(h => {
    const txt = h.label || EVENT[h.event] || "", price = h.price != null && !/\$/.test(txt) ? " · " + money(h.price) : "";
    return `<li class="${esc(h.event || "")}"><time datetime="${esc(h.date)}">${esc(dayDate(h.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }))}</time><span>${esc(txt)}${price}</span></li>`;
  }).join("");
  return `<div class="sec rent"><h3>${!lr ? "Rent history" : lr.event === "rented" ? "Last rented" : "Last listed"}</h3>${line}
    ${rows ? `<details class="fold"><summary>${lr ? "History" : "Show"} <span class="mut">· ${hist.length}</span></summary><ol class="hist">${rows}</ol></details>` : ""}</div>`;
}
function moreHtml(l, solo) {
  const e = l.eval || {}, m = l.market, v = myVote(l), mq = solo && mapQuery(l);
  const fee = l.no_fee === 1 || l.no_fee === true ? "no broker fee" : (l.no_fee === 0 || l.no_fee === false ? "broker fee" : "");
  const meta = [srcName(l.source), e.score != null ? "score " + e.score : "", l.available ? "available " + l.available : "", fee, m && m.note, m && m.price_changed_at ? "price changed " + shortDate(m.price_changed_at) : ""].filter(Boolean).join(" · ");
  const flags = (e.photo_trust?.flags || []).map(f => `<span class="chip warn">${esc(f.replace(/_/g, " "))}</span>`).join("");
  const evid = [["Light", e.light], ["Space", e.space], ["Layout", e.layout], ["Condition", e.condition], ["Can the photos be trusted?", e.photo_trust]]
    .filter(([, x]) => x && x.evidence).map(([k, x]) => `<p><b>${k}.</b> ${esc(x.evidence)}${k === "Space" && x.est_sqft ? ` <span class="mut">(about ${esc(x.est_sqft)} sq ft, ${esc(x.sqft_basis || "estimate")})</span>` : ""}</p>`).join("");
  const also = (l.also_on || []).map(a => `<a class="btn" href="${esc(a.url)}" target="_blank" rel="noopener">Also on ${srcName(a.source)} ↗</a>`).join("");
  const contact = contactHtml(l), vote = canVote() && !l.gone;
  // the thumbs are icons named by their labels; Hide (or Unhide) sits beside them, and they wrap together
  const thumbs = !vote ? "" : `<button class="btn ico ${v && v.vote > 0 ? "sel-up" : ""}" data-vote="1" aria-label="Thumbs up" title="Thumbs up" aria-pressed="${!!(v && v.vote > 0)}">${ICON.up}</button>
      <button class="btn ico ${v && v.vote < 0 ? "sel-down" : ""}" data-vote="-1" aria-label="Thumbs down" title="Thumbs down" aria-pressed="${!!(v && v.vote < 0)}">${ICON.down}</button>`;
  const hide = !canHide(l) ? "" : isHid(l) ? `<button class="btn" data-hide="0" title="Put it back in ${TAB_NAME[home(l)]}">${ICON.show}<span>Unhide</span></button>`
    : `<button class="btn" data-hide="1" title="Fold it away under Hidden at the bottom of ${TAB_NAME[home(l)]}, for both of you">${ICON.hide}<span>Hide</span></button>`;
  return `${contact}<p class="meta">${esc(meta)}</p>
    ${e.why ? `<p class="why">${esc(e.why)}</p>` : ""}
    ${(e.pros || []).length || (e.cons || []).length ? `<div class="sec"><div class="cols">
      <div><h3>For</h3><ul class="pc">${(e.pros || []).map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>
      <div><h3>Against</h3><ul class="pc con">${(e.cons || []).map(p => `<li>${esc(p)}</li>`).join("")}</ul></div>
    </div></div>` : ""}
    ${e.layout || e.condition || e.photo_trust || evid ? `<div class="sec"><h3>From the photos</h3>
      <div class="meters">${meter("Layout", e.layout)}${meter("Condition", e.condition)}${meter("Photo trust", e.photo_trust)}</div>
      ${flags ? `<div class="flags">${flags}</div>` : ""}
      ${evid ? `<details class="fold"><summary>What the reviewer saw</summary><div class="ev">${evid}</div></details>` : ""}
    </div>` : ""}
    <div class="sec"><h3>Building record</h3>${buildingBlock(l)}</div>
    ${rentBlock(l)}
    ${tourBlock(e.verify_on_tour || [])}
    ${seeVotes() ? `<div class="votearea">${voteArea(l)}</div>` : ""}
    <div class="actions">${contact ? "" : `<a class="btn primary" href="${esc(l.url)}" target="_blank" rel="noopener">Open on ${srcName(l.source)} ↗</a>`}${also}${mq ? `<a class="btn" href="${gmaps(mq)}" target="_blank" rel="noopener">Google Maps ↗</a>` : ""}
      <button class="btn" data-copy title="Copy a link to this place">${ICON.link}<span data-label>Copy link</span></button><span class="spacer"></span>
      ${vote ? `<span class="vgrp">${thumbs}${hide}</span>` : mirror() ? `<span class="ro">Votes are cast on unch.land</span>` : ""}
      ${solo ? "" : `<button class="btn" data-close>Close</button>`}</div>`;
}

function outReason(l) {
  const r = l.gate_reason || "";
  if (/over the|^gross rent/.test(r)) return "Over the rent ceiling";
  if (/^only \d+ months|^short sublet|^title says/.test(r)) return "Too short a stay";
  if (/^outside the search area|^no map point/.test(r)) return "Outside the search area";
  if (/bedrooms is outside/.test(r)) return "Wrong number of bedrooms";
  if (/^fewer than 3 photos/.test(r)) return "Too few photos to judge";
  if (/^no price/.test(r)) return "No rent stated";
  return r.replace(/\(.*\)/, "").trim() || "Other";
}
const inFold = el => !!el.closest("#passsec");   // a passed-over place: it closes back to a compact row

function render() {
  finishMorph();
  if (!tabsShown().includes(state.tab)) {   // Approved asked for by someone who cannot see votes (any more)
    state.tab = "show";
    if (state.view === "list" && location.hash === "#approved") setAddr(ROOT + "#show");
  }
  const g = groups(), map = state.view === "map";
  document.documentElement.classList.toggle("mapmode", map);
  renderHeader(g); renderNav(g);
  if (map) return renderMap();
  if (M.drawer) { M.drawer.classList.remove("on"); M.scrim.classList.remove("on"); }
  let html = "";
  const filtered = state.beds !== "any" || state.fresh;
  if (state.tab === "approved") {
    const all = approvedList(g), list = all.filter(l => !l.gone), gone = all.filter(l => l.gone);
    html += `<p class="note">${remote() ? "Places one of you liked, by where each one stands. Open one to contact the lister." : "Places one of you liked, and where each one stands."}</p>`;
    if (remote() && V.down) html += V.st ? `<p class="note offnote">Voting cannot be reached right now: this is the list as it last loaded, read-only. <button class="btn sm" data-retry>Retry</button></p>`
      : `<div class="empty"><div>Voting cannot be reached right now, so the approved places cannot be shown.</div><button class="btn" data-retry>Retry</button></div>`;
    else if (!list.length) html += `<div class="empty">${gone.length ? "None of the places you liked is still listed." : "Nothing approved yet. A thumbs up on an opened place puts it here."}</div>`;
    html += list.map(l => card(l, l.id === state.open)).join("");
    if (gone.length) html += `<details class="apgone" id="apgone" ${state.goneOpen ? "open" : ""}><summary>${ICON.chev}<span>No longer listed <span class="n">· ${gone.length}</span></span></summary>${gone.map(l => card(l, l.id === state.open)).join("")}</details>`;
  } else if (state.tab === "show" || state.tab === "maybe") {
    const t = state.tab, list = sorted(g[t]), hid = sorted(g.hid[t]);
    if (hid.some(l => l.id === state.open)) state.hidOpen[t] = true;   // an open place is never folded away
    html += `<p class="note">${t === "show" ? "Places worth touring this week." : "Promising, with one thing to settle first."}</p>`;
    if (!list.length) html += `<div class="empty">${filtered ? "Nothing matches these filters." : hid.length ? "Nothing here right now but the places you hid." : g.pending.length ? `Nothing here yet. ${g.pending.length} listings are waiting for review.` : "Nothing here right now."}</div>`;
    html += list.map(l => card(l, l.id === state.open)).join("");
    // hidden places: folded behind one line at the bottom, like approved places no longer listed
    if (hid.length) html += `<details class="apgone" id="hidden" data-tab="${t}" ${state.hidOpen[t] ? "open" : ""}><summary>${ICON.chev}<span>Hidden <span class="n">· ${hid.length}</span></span></summary>${hid.map(l => card(l, l.id === state.open)).join("")}</details>`;
  } else {
    const by = {}, opened = state.open && byId(state.open);
    for (const l of g.out) { const k = l.gone ? "No longer listed" : outReason(l); (by[k] = by[k] || []).push(l); }
    html += `<p class="note">Turned down at review, stopped before it, or no longer on the market. Open a group to see what is in it.</p>`;
    const list = sorted(g.pass), one = l => l.id === state.open ? card(l, true) : row(l);
    html += `<details class="grp passsec" id="passsec" ${state.passOpen ? "open" : ""}><summary>Passed over<span class="n">${g.pass.length}</span></summary><div class="pbody">
      <div class="ptop"><p class="note">Reviewed and turned down. Open one to check the call.</p><div class="filters">${filtersHtml()}</div></div>` +
      (list.map(one).join("") || `<div class="empty">${filtered ? "Nothing matches these filters." : "Nothing has been passed over yet."}</div>`) +
      (g.pending.length ? `<div class="section-h">Waiting for review (${g.pending.length})</div>` + g.pending.slice(0, 200).map(one).join("") : "") + `</div></details>`;
    html += Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([k, ls]) => {
      const has = opened && ls.includes(opened);
      return `<details class="grp" ${has ? "open" : ""}><summary>${esc(k)}<span class="n">${ls.length}</span></summary>${has ? card(opened, true) : ""}<table>` +
      ls.sort((a, b) => (a.price ?? 0) - (b.price ?? 0)).map(l => `<tr data-oid="${esc(l.id)}" class="${l === opened ? "sel" : ""}"><td><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(cleanTitle(l))}</a></td><td>${esc(areaTxt(l))}</td><td>${bedsTxt(l)}</td><td class="num">${money(l.price)}</td><td class="mut">${esc(l.gone ? goneTxt(l) : l.gate_reason || "")}</td></tr>`).join("") +
      `</table></details>`; }).join("");
  }
  const main = $("#main");
  main.innerHTML = html;
  if (state.tab === "out") { wireFilters(); placeMarks(); }
  if (state.enter) [...main.children].slice(0, 14).forEach((n, i) => { n.classList.add("in"); n.style.setProperty("--i", i); });   // a new view arrives one piece after another
  state.enter = false;
}

/* ---------- opening and closing in place ---------- */
const navBottom = () => $("#nav").getBoundingClientRect().bottom + 10;
function setOpen(el, l) {
  if (el.classList.contains("row")) { el.outerHTML = card(l, true); return elOf(l.id); }
  el.classList.add("open"); el.setAttribute("aria-expanded", "true");
  $(".thumbs", el).innerHTML = thumbsHtml(l); $(".more", el).innerHTML = moreHtml(l);
  return el;
}
function setClosed(el, l) {
  if (!el.isConnected) return null;
  if (inFold(el)) { el.outerHTML = row(l); return elOf(l.id); }
  el.classList.remove("open"); el.setAttribute("aria-expanded", "false");
  const more = $(".more", el);
  for (const n of [more, $(".mapbox", el)]) if (n) n.getAnimations().forEach(a => a.cancel());
  $(".thumbs", el).innerHTML = ""; more.innerHTML = ""; more.removeAttribute("style");
  return el;
}
// where a card, its photo, its text and the trains block sit, measured from the card's corner
function geo(el) {
  const c = el.getBoundingClientRect(), isRow = el.classList.contains("row");
  const rel = n => { if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height, r: parseFloat(getComputedStyle(n).borderTopLeftRadius) || 0 }; };
  return { h: c.height, cover: rel(isRow ? $("img", el) : $(".cover", el)), tx: rel(isRow ? el.children[1] : $(".tx", el)), base: isRow ? null : rel($(".base", el)) };
}
// One clock drives a change of layout: each card's height, its photo's box and its text travel from where
// they were (`from`) to where the new layout puts them, and the page scrolls so the pinned card stays put.
let morph = null;
const finishMorph = () => { if (morph) morph.end(); };
function runMorph(tracks, pin) {
  const L = (a, b, p) => a + (b - a) * p, t0 = performance.now(), dur = 460 * SLOW, m = morph = { pin: true };
  for (const k of tracks) {
    k.to = k.to || geo(k.el);
    k.parts = [["cover", $(".cover", k.el)], ["tx", $(".tx", k.el)], ["base", $(".base", k.el)]].filter(([key, n]) => n && k.from[key] && k.to[key]).map(([key, n]) => ({ n, a: k.from[key], b: k.to[key], x: 0, y: 0, box: key === "cover" }));
  }
  const apply = p => {
    for (const k of tracks) {   // sizes first: they move whatever follows them
      k.el.style.height = L(k.from.h, k.to.h, p) + "px";
      for (const s of k.parts) if (s.box) Object.assign(s.n.style, { width: L(s.a.w, s.b.w, p) + "px", height: L(s.a.h, s.b.h, p) + "px", borderRadius: L(s.a.r, s.b.r, p) + "px" });
    }
    for (const k of tracks) {   // then carry the photo and the text along the line between their old and new places
      const c = k.el.getBoundingClientRect();
      for (const s of k.parts) {
        const r = s.n.getBoundingClientRect();
        s.x = L(s.a.x, s.b.x, p) - (r.left - c.left - s.x); s.y = L(s.a.y, s.b.y, p) - (r.top - c.top - s.y);
        s.n.style.transform = `translate(${s.x}px,${s.y}px)`;
      }
    }
    if (pin && m.pin && pin.el.isConnected) window.scrollBy(0, pin.el.getBoundingClientRect().top - L(pin.from, pin.to, p));
  };
  const letGo = () => { m.pin = false; };   // the reader's own scrolling wins
  addEventListener("wheel", letGo, { passive: true }); addEventListener("touchmove", letGo, { passive: true });
  let raf = 0;
  const tick = now => { const t = (now - t0) / dur; if (t >= 1) return m.end(); apply(ease(Math.max(0, t))); raf = requestAnimationFrame(tick); };
  m.end = () => {
    cancelAnimationFrame(raf); removeEventListener("wheel", letGo); removeEventListener("touchmove", letGo); morph = null;
    apply(1);
    for (const k of tracks) {
      k.el.style.height = "";
      for (const s of k.parts) Object.assign(s.n.style, { width: "", height: "", borderRadius: "", transform: "" });
      if (k.done) k.done();
    }
  };
  apply(0); raf = requestAnimationFrame(tick);
}
// Start collapsing a card with motion and say where it is headed; null when it was simply closed.
function closeTrack(el, l) {
  const from = geo(el), fade = (n, a, b, o) => anim(n, [{ opacity: a }, { opacity: b }], { easing: "ease-out", ...o });
  if (inFold(el)) {   // back to a compact row: shrink to a row's shape, then swap the row in
    const ref = $("#main .row");
    if (!ref) { setClosed(el, l); return null; }
    for (const n of [$(".tx", el), $(".thumbs", el), $(".mapbox", el), $(".mapnote", el)]) fade(n, 1, 0, { duration: 200, fill: "both" });
    return { el, from, to: geo(ref), done: () => { const r = setClosed(el, l); if (r) { fade(r.children[1], 0, 1, { duration: 220 }); fade(r.children[2], 0, 1, { duration: 220 }); } } };
  }
  const more = $(".more", el), tx = $(".tx", el), mr = more.getBoundingClientRect(), tr = tx.getBoundingClientRect(), keep = document.createDocumentFragment();
  keep.append(...more.childNodes);
  el.classList.remove("open"); el.setAttribute("aria-expanded", "false"); $(".thumbs", el).innerHTML = "";
  more.append(keep);   // the long text stays where it was, out of the layout, and fades while the card shrinks
  Object.assign(more.style, { position: "absolute", left: mr.left - tr.left + "px", top: mr.top - tr.top + "px", width: mr.width + "px" });
  fade(more, 1, 0, { duration: 220, fill: "both" });
  fade($(".mapbox", el), 0, 1, { duration: 320, delay: 140 });
  return { el, from, done: () => setClosed(el, l) };
}
// The opened card stays where it was clicked and grows downward; `top` pins it under the tabs instead.
function openCard(id, o = {}) {
  if (state.view === "map") return mapOpen(id);
  if (state.tab === "out" && !passSide(id)) return openOut(id, o);
  if (state.tab === "out" && state.open && !passSide(state.open)) closeOut({ instant: true });   // a filtered-out place was open below
  finishMorph();
  const l = byId(id); let el = elOf(id);
  if (!l || !el || state.open === id) return;
  markSeen(id);
  const moving = !o.instant && !STILL, before = el.getBoundingClientRect().top, from = geo(el);
  const prev = state.open && elOf(state.open), prevL = prev && byId(state.open);
  const leaving = !prev ? null : moving ? closeTrack(prev, prevL) : (setClosed(prev, prevL), null);
  state.open = id; state.voting = null;
  el = setOpen(el, l);
  setAddr(addrFor(id));
  const want = o.top ? navBottom() : Math.max(navBottom(), Math.min(before, innerHeight * 0.3));
  if (!moving) return window.scrollBy(0, el.getBoundingClientRect().top - want);
  rise($(".more", el), 100); rise($(".thumbs", el), 60, 0);
  anim($(".mapbox", el), [{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 140, easing: "ease-out" });
  runMorph([leaving, { el, from }].filter(Boolean), { el, from: before, to: want });
}
function closeCard(o = {}) {
  if (state.view === "map") return mapClose();
  if (state.tab === "out" && !passSide(state.open)) return closeOut(o);
  finishMorph();
  const id = state.open, l = id && byId(id), el = id && elOf(id); if (!id) return;
  state.open = null; state.voting = null;
  setAddr(ROOT + "#" + state.tab);
  if (!el || !l) return;
  if (!o.stay && el.closest("#hidden") && !isHid(l)) setTimeout(() => keepPlace(id, render), o.instant || STILL ? 0 : 480 * SLOW);   // liked while folded away: it goes back to its list
  else if (!o.stay && (state.tab === "show" || state.tab === "maybe") && doneWith(l)) setTimeout(() => keepPlace(id, render), o.instant || STILL ? 0 : 480 * SLOW);   // contacted while open here: closed, it is under Approved alone
  const top = el.getBoundingClientRect().top, want = Math.max(top, navBottom());
  const track = o.instant || STILL ? (setClosed(el, l), null) : closeTrack(el, l);
  if (track) return runMorph([track], { el, from: top, to: want });
  const now = elOf(id); if (now) window.scrollBy(0, now.getBoundingClientRect().top - want);
}
// Filtered out is a set of tables: a place opens as a card at the head of its group, and its row stays marked.
const outRow = id => $(`#main tr[data-oid="${CSS.escape(id)}"]`);
function openOut(id, o = {}) {
  const l = byId(id), tr = outRow(id); if (!l || !tr || state.open === id) return;
  if (state.open) { if (passSide(state.open)) closeCard({ instant: true }); else closeOut(o); }
  state.open = id; state.voting = null;
  const grp = tr.closest(".grp"), folded = !grp.open;
  tr.classList.add("sel");
  $("summary", grp).insertAdjacentHTML("afterend", card(l, true));
  grp.open = true;
  const el = elOf(id), h = el.offsetHeight;
  setAddr(addrFor(id));
  if (!folded) anim(el, [{ height: "0px", opacity: 0, marginTop: "0px", marginBottom: "0px" }, { height: h + "px", opacity: 1 }], { duration: 420 });   // an unfolding group already eases its own height
  if (o.instant) return scrollUnderNav(grp);
  const top = el.getBoundingClientRect().top, want = navBottom();
  if (top < want || top > innerHeight * 0.55) window.scrollBy({ top: top - want, behavior: STILL ? "auto" : "smooth" });
}
function closeOut(o = {}) {
  const id = state.open, el = id && elOf(id); if (!id) return;
  state.open = null; state.voting = null;
  setAddr(ROOT + "#out");
  const tr = outRow(id); if (tr) tr.classList.remove("sel");
  if (!el) return;
  const a = o.instant ? null : anim(el, [{ height: el.offsetHeight + "px", opacity: 1 }, { height: "0px", opacity: 0, marginTop: "0px", marginBottom: "0px" }], { duration: 320, fill: "both" });
  if (a) a.finished.then(() => el.remove(), () => el.remove()); else el.remove();
}
// a place reached by its address sits just under the tabs; the second pass is for the tabs becoming sticky
function scrollUnderNav(el) {
  for (let i = 0; i < 2; i++) window.scrollBy(0, el.getBoundingClientRect().top - navBottom());
}
// J and K are for moving fast, so they do not wait for motion
function stepCard(d) {
  const list = state.view === "map" ? mapOrder() : currentList(), at = list.findIndex(x => x.id === state.open), next = list[at + d];
  if (at >= 0 && next) openCard(next.id, { top: true, instant: true });
}

/* ---------- votes ---------- */
// change what the vote area shows and ease its height to fit
function setVotes(el, l, then) {
  const box = $(".votearea", el), h0 = box.offsetHeight;
  box.innerHTML = voteArea(l);
  if (then) then(box);
  const h1 = box.offsetHeight;
  if (h0 !== h1) anim(box, [{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 320 });
  rise($(".votebox", box), 60, 6);
}
function startVote(l, dir) {
  if (!remote() && !state.who && !askWho()) return;
  if (!canVote()) return;
  const mine = myVote(l), el = elOf(l.id);
  state.voting = { id: l.id, vote: dir, reason: mine && mine.vote === dir ? mine.reason : "", tags: mine && mine.vote === dir ? [...mine.tags] : [] };
  setVotes(el, l, box => { const vb = $(".votebox", box), ta = $("textarea", box); if (vb) vb.scrollIntoView({ block: "nearest", behavior: STILL ? "auto" : "smooth" }); if (ta) ta.focus({ preventScroll: true }); });
}
function afterVote(l) {
  const el = elOf(l.id), n = net(l), h0 = $(".votearea", el).offsetHeight, had = !!$(".contact", el);
  el.classList.toggle("up", n > 0); el.classList.toggle("down", n < 0);
  const ref = $(".actions", el).getBoundingClientRect().top;
  $(".more", el).innerHTML = moreHtml(l, el.classList.contains("solo"));
  paintApv(el, l);
  const box = $(".votearea", el), h1 = box.offsetHeight;
  if (h0 !== h1) anim(box, [{ height: h0 + "px" }, { height: h1 + "px" }], { duration: 320 });
  if (had !== !!$(".contact", el)) {   // the contact step came or went above: keep the buttons just pressed where they were
    const d = $(".actions", el).getBoundingClientRect().top - ref;
    if (state.view === "map") M.drawer.scrollTop += d; else window.scrollBy(0, d);
    if (!had) toast("Added to Approved.");
  }
  anim($(".actions .sel-up, .actions .sel-down", el), [{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 380, easing: OUT });
  if (!had) rise($(".contact", el), 80, 8);   // a first thumbs up brings the contact step in
  if (state.view === "map") paintPins(); else { renderNav(groups()); paintHidCount(); }   // the Approved count; a thumbs up unhides
}

/* ---------- map view ---------- */
// Top picks are pins made of page elements (few, and they can move); passed-over places are dots the map
// itself draws, so hundreds of them cost nothing to pan.
const M = { lib: null, loading: null, starting: null, map: null, root: null, hov: null, drawer: null, scrim: null, markers: new Map(), over: {}, peek: null, sel: null, showT: 0, hideT: 0, stations: [], touch: matchMedia("(hover: none)").matches };
const DARK = matchMedia("(prefers-color-scheme: dark)");
const cssVar = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const RAMP = [[40, [141, 133, 121]], [52, [176, 111, 20]], [63, [111, 138, 46]], [74, [35, 105, 74]]];
function scoreColor(s) {
  s = Math.max(RAMP[0][0], Math.min(RAMP[RAMP.length - 1][0], s ?? 0));
  let i = 1; while (i < RAMP.length - 1 && s > RAMP[i][0]) i++;
  const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i], t = (s - a) / (b - a);
  return `rgb(${ca.map((v, k) => Math.round(v + (cb[k] - v) * t)).join(",")})`;
}
// several places can share one map point (one building, or a poster's rough pin): fan them out a little
let spots = null;
function pos(l) {
  if (!spots) {
    spots = new Map(); const seen = new Map();
    const all = state.data.listings.filter(x => x.gate_pass && !x.gone && x.lat != null && x.lon != null).sort((a, b) => (b.eval?.score ?? -1) - (a.eval?.score ?? -1));
    for (const x of all) {
      const k = x.lat.toFixed(4) + "," + x.lon.toFixed(4), n = seen.get(k) || 0; seen.set(k, n + 1);
      const r = 0.00017 * Math.sqrt(n), a = n * 2.4;
      spots.set(x.id, [x.lon + r * Math.cos(a) / Math.cos(x.lat * Math.PI / 180), x.lat + r * Math.sin(a)]);
    }
  }
  return spots.get(l.id) || [l.lon, l.lat];
}
function mapData() {
  const g = groups(), here = l => l.lat != null && l.lon != null;
  const hid = ["show", "maybe"].flatMap(k => g.hid[k].filter(l => state.hidOpen[k] || l.id === state.open));   // hidden places only while their fold is open, or the one open
  const picks = [...g.show, ...g.maybe, ...hid, ...g.done.filter(l => l.id === state.open)].filter(keeps);
  return { top: picks.filter(here), passed: g.pass.filter(l => here(l) && keeps(l) && l.eval?.score != null), unmapped: picks.length - picks.filter(here).length };
}
const shownPassed = d => d.passed.filter(l => l.eval.score >= state.minScore);
const mapOrder = () => { const d = mapData(), by = (a, b) => b.eval.score - a.eval.score; return [...d.top.sort(by), ...(state.passed ? shownPassed(d).sort(by) : [])]; };
function setMapCount() {
  const el = $("#mcount"); if (!el || !state.data) return;
  const d = mapData(), n = shownPassed(d).length, range = $("#fMin");
  el.innerHTML = `<b>${d.top.length}</b> ${d.top.length === 1 ? "place" : "places"} to consider${state.passed ? ` · <b>${n}</b> passed over` : ""}${d.unmapped ? ` · ${d.unmapped} without a location` : ""}`;
  if (range) { $("#fMinOut").textContent = "score " + state.minScore + "+"; range.style.setProperty("--p", (state.minScore - range.min) / Math.max(1, range.max - range.min) * 100 + "%"); }
}
function loadMapLib() {
  if (!M.loading) {
    const link = document.createElement("link"); link.rel = "stylesheet"; link.href = ROOT + "vendor/maplibre-gl.css"; document.head.append(link);
    M.loading = import(ROOT + "vendor/maplibre-gl.mjs").then(m => (M.lib = m));
  }
  return M.loading;
}
// the base map, tinted to the page's own paper, parks and water
async function mapStyle() {
  const dark = DARK.matches, url = "https://tiles.openfreemap.org/styles/" + (dark ? "dark" : "positron");
  try {
    const s = await (await fetch(url)).json();
    const tint = dark ? { background: "#151916", water: "#0f2029", landuse_park: "#1b2f23", landcover_wood: "#1b2f23", landuse_residential: "#171b18", building: "#191d1a" }
      : { background: "#f4f1ea", water: "#c5d9e0", park: "#d8e6d0", landcover_wood: "#d8e6d0", landuse_residential: "#f1eee6", building: "#ebe7de" };
    for (const lyr of s.layers) {
      if (lyr.paint && lyr.paint["fill-pattern"]) delete lyr.paint["fill-pattern"];   // the style names a texture its sprite does not carry
      if (tint[lyr.id]) lyr.paint = { ...lyr.paint, [lyr.type === "background" ? "background-color" : "fill-color"]: tint[lyr.id] };
    }
    const at = s.layers.findIndex(x => x.id === "landuse_park"), water = s.layers.find(x => x.id === "water");
    if (dark && at >= 0 && water) s.layers.splice(at + 1, 0, { id: "parks", type: "fill", source: water.source, "source-layer": "park", paint: { "fill-color": "#1b2f23" } });   // the dark style leaves city parks out
    return s;
  } catch { return url; }
}
function buildMapDom() {
  const mk = (tag, cls, html = "") => { const d = document.createElement(tag); d.className = cls; d.innerHTML = html; return d; };
  M.root = mk("div", "mapview loading", `<div class="mapc"></div><div class="mlegend"><b>Colour: score</b><span>40</span><i class="ramp"></i><span>75+</span></div><div class="hov"></div>`);
  M.hov = $(".hov", M.root);
  M.scrim = mk("div", "scrim");
  M.drawer = mk("aside", "drawer", `<div class="dtop"><div class="dzone"><i class="grab"></i></div><button class="dx" data-shut aria-label="Close" title="Close (Esc)">×</button></div><div class="dbody"></div>`);
  M.drawer.setAttribute("aria-label", "Listing details");
  M.hov.addEventListener("pointerenter", () => clearTimeout(M.hideT));
  M.hov.addEventListener("pointerleave", e => { if (e.pointerType !== "touch" && !M.hov.classList.contains("dock")) unpeek(); });
  // on a phone the details are a sheet: drag its top edge down to put it away
  let drag = null;
  M.drawer.addEventListener("touchstart", e => { if (!e.target.closest(".dzone")) return; drag = { y: e.touches[0].clientY, t: performance.now(), dy: 0 }; M.drawer.style.transition = M.scrim.style.transition = "none"; }, { passive: true });
  M.drawer.addEventListener("touchmove", e => { if (!drag) return; drag.dy = Math.max(0, e.touches[0].clientY - drag.y); M.drawer.style.transform = `translateY(${drag.dy}px)`; M.scrim.style.opacity = String(Math.max(0, 1 - drag.dy / M.drawer.offsetHeight)); }, { passive: true });
  const drop = () => { if (!drag) return; const fast = drag.dy / Math.max(1, performance.now() - drag.t) > 0.6, shut = drag.dy > 120 || (fast && drag.dy > 30); drag = null; M.drawer.style.transition = M.drawer.style.transform = M.scrim.style.transition = M.scrim.style.opacity = ""; if (shut) mapClose(); };
  M.drawer.addEventListener("touchend", drop); M.drawer.addEventListener("touchcancel", drop);
}
function renderMap() {
  const main = $("#main");
  if (!M.root) buildMapDom();
  if (M.root.parentNode !== main) {
    main.replaceChildren(M.root, M.scrim, M.drawer);
    if (M.map) M.map.resize();
    if (state.enter) anim(M.root, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" });
  }
  state.enter = false;
  ensureMap().then(syncMap, err => { M.root.classList.remove("loading"); M.starting = null; M.root.insertAdjacentHTML("beforeend", `<div class="empty" style="position:absolute;inset:20px;margin:0;z-index:3">The map could not load: ${esc(err.message)}</div>`); });
}
function ensureMap() {
  if (M.map) return Promise.resolve(M.map);
  return M.starting || (M.starting = (async () => {
    const [lib, style, stations] = await Promise.all([loadMapLib(), mapStyle(), fetch(ROOT + "api/stations.json").then(r => r.json()).catch(() => [])]);
    M.stations = stations;
    const d = mapData(), pts = (d.top.length ? d.top : d.passed).map(pos), phone = innerWidth < 700;
    const opts = { container: $(".mapc", M.root), style, minZoom: 9.5, maxZoom: 18.5, dragRotate: false, pitchWithRotate: false, touchPitch: false, rollEnabled: false, attributionControl: false, fadeDuration: 120 };
    if (pts.length) {
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      opts.bounds = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
      opts.fitBoundsOptions = { padding: phone ? { top: 70, bottom: 40, left: 34, right: 34 } : { top: 80, bottom: 60, left: 70, right: 70 }, maxZoom: 14.5 };
    } else Object.assign(opts, { center: [-73.965, 40.672], zoom: 12.3 });
    const map = new lib.Map(opts);
    map.touchZoomRotate.disableRotation();
    map.addControl(new lib.AttributionControl({ compact: true }), "bottom-right");
    if (!M.touch) map.addControl(new lib.NavigationControl({ showCompass: false }), "bottom-left");
    await new Promise((ok, no) => { map.once("load", ok); setTimeout(() => no(new Error("the map tiles did not answer")), 20000); });
    M.map = map;
    addLayers();
    map.on("move", placePeek);
    const near = () => M.root.classList.toggle("near", map.getZoom() >= NEAR);
    map.on("zoom", near); near();
    map.on("movestart", () => M.hov.classList.remove("glide"));
    map.on("mousemove", "passed-dot", e => { if (!state.passed || M.touch) return; map.getCanvas().style.cursor = "pointer"; peek(e.features[0].properties.lid); });
    map.on("mouseleave", "passed-dot", () => { map.getCanvas().style.cursor = ""; if (!M.touch) unpeek(); });
    map.on("click", e => {
      if (e.originalEvent.target.closest && e.originalEvent.target.closest(".pin")) return;
      const f = state.passed && map.queryRenderedFeatures(e.point, { layers: ["passed-dot"] })[0];
      if (!f) { const dk = M.peek && M.hov.classList.contains("dock"); unpeek(true); return dk || mapClose(); }   // empty map: put away the docked peek first, else the open card
      const id = f.properties.lid;
      if (M.touch && M.peek !== id) peek(id, true); else mapOpen(id);
    });
    DARK.addEventListener("change", async () => { map.setStyle(await mapStyle()); map.once("style.load", () => { addLayers(); syncMap(); }); });
    M.root.classList.remove("loading");
    return map;
  })());
}
function addLayers() {
  const map = M.map, card = cssVar("--card"), ink = cssVar("--ink"), muted = cssVar("--muted"), bg = cssVar("--bg");
  if (map.getSource("passed")) return;
  map.addSource("stations", { type: "geojson", data: { type: "FeatureCollection", features: M.stations.map(s => ({ type: "Feature", geometry: { type: "Point", coordinates: [s.lon, s.lat] }, properties: { color: LINE_HEX[LINE[s.lines[0]]] || "#555", lines: s.lines.join(" "), full: s.lines.join(" ") + "\n" + s.name } })) } });
  map.addLayer({ id: "st-dot", type: "circle", source: "stations", minzoom: 11.3, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.3, 2, 14, 4, 16.5, 6.5], "circle-color": ["get", "color"], "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11.3, .8, 14, 1.5], "circle-stroke-color": card,
    "circle-opacity": ["interpolate", ["linear"], ["zoom"], 11.6, 0, 13, 1], "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 11.6, 0, 13, 1] } });
  map.addLayer({ id: "st-name", type: "symbol", source: "stations", minzoom: 13, layout: { "text-field": ["step", ["zoom"], ["get", "lines"], 14.6, ["get", "full"]], "text-font": ["Noto Sans Bold"], "text-size": 10.5, "text-anchor": "top", "text-offset": [0, .65], "text-optional": true, "text-padding": 2 }, paint: { "text-color": muted, "text-halo-color": bg, "text-halo-width": 1.6 } });
  map.addSource("passed", { type: "geojson", data: passedGeo([]), promoteId: "lid" });
  map.addLayer({ id: "passed-dot", type: "symbol", source: "passed", layout: { "icon-image": ["concat", "d", ["get", "pic"]], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["get", "score"] },
    paint: { "icon-opacity": 0, "icon-opacity-transition": { duration: 350 } } });
  M.sel = null;
}
const passedGeo = list => ({ type: "FeatureCollection", features: list.map(l => ({ type: "Feature", geometry: { type: "Point", coordinates: pos(l) }, properties: { lid: l.id, score: l.eval.score, pic: l.eval.score + "_" + dotRent(l), color: scoreColor(l.eval.score) } })) });
// One drawn disc per score and rent: a dot and its rent are a single picture, so where dots overlap the one on
// top hides the rent beneath it instead of the two fighting. The colour is the score's; the text is the rent.
function dotImages(list) {
  const map = M.map, r = Math.min(3, Math.max(2, Math.ceil(devicePixelRatio || 1))), S = 30, font = getComputedStyle(document.body).fontFamily, edge = cssVar("--card");
  for (const l of list) {
    const sc = l.eval.score, pic = sc + "_" + dotRent(l);
    if (map.hasImage("d" + pic)) continue;
    const c = document.createElement("canvas"); c.width = c.height = S * r;
    const x = c.getContext("2d"); x.scale(r, r);
    x.beginPath(); x.arc(S / 2, S / 2, 13.75, 0, 7); x.fillStyle = scoreColor(sc); x.fill(); x.lineWidth = 1.5; x.strokeStyle = edge; x.stroke();
    x.fillStyle = "#fff"; x.font = "700 9.5px " + font; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(dotRent(l), S / 2, S / 2 + .5);
    map.addImage("d" + pic, x.getImageData(0, 0, S * r, S * r), { pixelRatio: r });
  }
}
function applyPassed() {
  const map = M.map; if (!map || !map.getLayer("passed-dot")) return;
  map.setFilter("passed-dot", [">=", ["get", "score"], state.minScore]);
  map.setPaintProperty("passed-dot", "icon-opacity", state.passed ? 1 : 0);
}
// The dot under the pointer, and the one whose details are open, are drawn again as page elements on top of
// the map's own dot, so they can grow smoothly and come to the front of a pile.
function dotMark(key, id) {
  let mk = M.over[key]; const l = id && !M.markers.has(id) ? byId(id) : null;
  if (!l || !M.map) { if (mk) mk.remove(); return; }
  if (!mk) { const el = document.createElement("div"); el.className = "dp " + key; el.innerHTML = "<b></b>"; mk = M.over[key] = new M.lib.Marker({ element: el, anchor: "center" }); }
  const b = mk.getElement().firstChild;
  b.textContent = dotRent(l); b.style.setProperty("--c", scoreColor(l.eval.score));
  mk.setLngLat(pos(l)).addTo(M.map);
  b.style.animation = "none"; void b.offsetWidth; b.style.animation = "";
}
function syncMap() {
  const map = M.map; if (!map || state.view !== "map") return;
  const d = mapData(), want = new Set(d.top.map(l => l.id));
  for (const [id, mk] of M.markers) if (!want.has(id)) {   // a pin that no longer belongs shrinks away
    M.markers.delete(id); mk.getElement().classList.add("out"); setTimeout(() => mk.remove(), STILL ? 0 : 220);
  }
  const sc = l => l.eval?.score ?? -Infinity, fresh = d.top.filter(l => !M.markers.has(l.id)).sort((a, b) => sc(a) - sc(b) || pos(a)[0] - pos(b)[0]);   // new pins land lowest score first, best last; ties west to east
  fresh.forEach((l, i) => {
    const el = document.createElement("div"); el.className = "pin"; el.dataset.pin = l.id; el.style.setProperty("--i", i);
    el.innerHTML = `<button class="pb" aria-label="${esc(cleanTitle(l))}, ${money(l.price)} a month, score ${l.eval.score}"><b><span class="rs">${l.price == null ? "—" : "$" + dotRent(l)}</span><span class="rf">${money(l.price)}</span></b></button>`;
    el.addEventListener("pointerenter", e => { if (e.pointerType !== "touch") peek(l.id); });
    el.addEventListener("pointerleave", e => { if (e.pointerType !== "touch") unpeek(); });
    M.markers.set(l.id, new M.lib.Marker({ element: el, anchor: "bottom" }).setLngLat(pos(l)).addTo(map));
    if (l.cover) new Image().src = l.cover;   // so the preview card has its photo the moment it is asked for
  });
  for (const l of d.top) M.markers.get(l.id).setLngLat(pos(l));
  dotImages(d.passed);
  map.getSource("passed").setData(passedGeo(d.passed));
  applyPassed(); paintPins(); setMapCount();
}
function paintPins() {
  for (const [id, mk] of M.markers) {
    const l = byId(id), el = mk.getElement(), n = l ? net(l) : 0; if (!l) continue;
    el.classList.toggle("show", l.eval.verdict === "show"); el.classList.toggle("up", n > 0); el.classList.toggle("down", n < 0); el.classList.toggle("sel", state.open === id);
    el.style.setProperty("--c", scoreColor(l.eval.score)); el.style.setProperty("--z", l.eval.score);
  }
  if (M.sel !== state.open) { dotMark("sel", state.open); M.sel = state.open; }
  paintSeen();
}
function setHot(id, on) { const mk = M.markers.get(id); if (mk) mk.getElement().classList.toggle("hot", on); else dotMark("hot", on ? id : null); }
function peekHtml(l) {
  const e = l.eval || {}, d = domDays(l), s = e.score;
  return `<div class="hc${seen.has(l.id) ? " seen" : ""}" data-hid="${esc(l.id)}" role="button" tabindex="-1">
    <div class="hph">${l.cover ? `<img src="${esc(l.cover)}" alt="">` : ""}${s != null ? `<span class="hsc" style="--c:${scoreColor(s)}">${s}<i> · ${TAB_NAME[e.verdict] || ""}</i></span>` : ""}</div>
    <div class="hb"><div class="l1"><span class="price">${money(l.price)}</span><span class="facts">${esc(factsTxt(l))}</span></div>
      <div class="h2"><span class="area">${esc(areaTxt(l))}</span>${d == null ? "" : whenTxt(d)}</div>
      <p class="h3">${esc(e.headline || cleanTitle(l))}</p>
      <div class="trs">${trainsHtml(l, 2)}</div></div></div>`;
}
// A small card for the pin under the pointer. The first one waits a beat and grows from its pin; moving on to
// another pin glides the same card over. On a touch screen it docks at the bottom instead (`dock`).
function peek(id, dock) {
  clearTimeout(M.hideT);
  if (M.peek === id || !byId(id)) return;
  const show = () => {
    const hov = M.hov, was = M.peek;
    if (was) setHot(was, false);
    M.peek = id; setHot(id, true);
    hov.innerHTML = peekHtml(byId(id));
    hov.classList.toggle("dock", !!dock); hov.classList.toggle("glide", !!was && !dock);
    placePeek(); hov.classList.add("on");
    const hc = $(".hc", hov);
    if (dock) anim(hc, was ? [{ opacity: .4 }, { opacity: 1 }] : [{ transform: "translateY(130%)" }, { transform: "none" }], { duration: was ? 200 : 420 });
    else if (!was) anim(hc, [{ opacity: 0, transform: `translate(${{ above: "0,8px", below: "0,-8px", right: "-8px,0", left: "8px,0" }[hov.dataset.side]}) scale(.92)` }, { opacity: 1, transform: "none" }], { duration: 200, easing: OUT });
  };
  clearTimeout(M.showT);
  if (M.peek || dock) show(); else M.showT = setTimeout(show, 70);
}
function unpeek(now) {
  clearTimeout(M.showT); clearTimeout(M.hideT);
  const hide = () => {
    if (!M.peek) return;
    setHot(M.peek, false); M.peek = null;
    const hov = M.hov, dock = hov.classList.contains("dock"), off = () => { if (!M.peek) hov.classList.remove("on", "glide"); };
    const a = anim($(".hc", hov), dock ? [{ transform: "none" }, { transform: "translateY(130%)" }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.96)" }], { duration: dock ? 260 : 130, fill: "both", easing: "ease-in" });
    if (a) a.finished.then(off, off); else off();
  };
  if (now || !M.peek) hide(); else M.hideT = setTimeout(hide, 140);
}
function placePeek() {
  const hov = M.hov; if (!M.peek || !M.map || hov.classList.contains("dock")) return;
  const l = byId(M.peek), mk = M.markers.get(M.peek), p = M.map.project(pos(l)), full = M.root.clientWidth, H = M.root.clientHeight, w = hov.offsetWidth, h = hov.offsetHeight;
  if (p.x < -10 || p.x > full + 10 || p.y < -10 || p.y > H + 50) return unpeek(true);
  const W = full - (M.drawer.classList.contains("on") && innerWidth > 760 ? M.drawer.offsetWidth + 24 : 0);   // the open panel is not free space
  const ph = mk ? mk.getElement().offsetHeight : 0, up = mk ? ph + 10 : 24, out = mk ? mk.getElement().offsetWidth / 2 + 12 : 26;
  const cx = Math.max(8, Math.min(W - w - 8, p.x - w / 2)), cy = Math.max(8, Math.min(H - h - 8, p.y - ph / 2 - h / 2));
  // above the pin when there is room, else beside it, and only then below, where it would cover the map under the pin
  const [side, x, y] = p.y - up - h >= 8 ? ["above", cx, p.y - up - h] : p.x + out + w <= W - 8 ? ["right", p.x + out, cy] : p.x - out - w >= 8 ? ["left", p.x - out - w, cy] : ["below", cx, p.y + (mk ? 12 : 24)];
  hov.dataset.side = side;
  hov.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
}
function mapOpen(id, o = {}) {
  const l = byId(id); if (!l || !M.map) return;
  markSeen(id);
  unpeek(true);
  const d = M.drawer, body = $(".dbody", d), swap = d.classList.contains("on");
  state.open = id; state.voting = null;
  if (!M.markers.has(id) && doneWith(l)) syncMap();   // a contacted place has no pin until it is the one open
  setAddr(addrFor(id, true));
  body.innerHTML = card(l, true, true);
  d.scrollTop = 0; d.classList.add("on"); M.scrim.classList.add("on");
  if (swap) rise(body, 0, 8);
  paintPins();
  if (matchMedia("(max-width:760px)").matches) {   // the sheet covers the map there: a place reached by its address waits in the middle underneath
    if (o.reveal) M.map.jumpTo({ center: pos(l) });
    return;
  }
  const p = M.map.project(pos(l)), H = M.root.clientHeight, free = M.root.clientWidth - d.offsetWidth - 24;
  if (p.x < 70 || p.x > free - 70 || p.y < 100 || p.y > H - 50) M.map.panBy([p.x - free / 2, p.y - H / 2], { duration: STILL ? 0 : 600 });   // bring the pin out from behind the panel
}
function mapClose() {
  if (!state.open) return;
  state.open = null; state.voting = null;
  setAddr(ROOT + "#map");
  M.drawer.classList.remove("on"); M.scrim.classList.remove("on");
  paintPins();
  if (donePin()) { renderNav(groups()); syncMap(); }
}

/* ---------- places already opened ---------- */
// Kept in this browser only, newest last, so the public copy (no server) works the same.
const SEEN_KEY = "digs.seen", SEEN_MAX = 1000;
const seen = new Set((a => Array.isArray(a) ? a.filter(x => typeof x === "string" && x.length < 400).slice(-SEEN_MAX) : [])(store.get(SEEN_KEY, [])));
const SEEN = { undo: null, undoT: 0, sel: null, dots: null, layer: null };
function saveSeen() {
  while (seen.size > SEEN_MAX) seen.delete(seen.values().next().value);
  store.set(SEEN_KEY, [...seen]);
}
function markSeen(id) {
  seen.delete(id); seen.add(id); saveSeen();
  if (SEEN.undo) { clearTimeout(SEEN.undoT); SEEN.undo = null; }
}
const rgbOf = c => c[0] === "#" ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).map(Number);
const mixRgb = (a, b, t) => `rgb(${rgbOf(a).map((v, k) => Math.round(v + (rgbOf(b)[k] - v) * t)).join(",")})`;
// the opened look for the dots the map draws, a ring in the score's colour: one more picture per dot beside dotImages' "d" set
function seenImages(list) {
  const map = M.map, r = Math.min(3, Math.max(2, Math.ceil(devicePixelRatio || 1))), S = 30, font = getComputedStyle(document.body).fontFamily, card = cssVar("--card");
  for (const l of list) {
    const sc = l.eval.score, pic = sc + "_" + dotRent(l);
    if (map.hasImage("r" + pic)) continue;
    const c = document.createElement("canvas"); c.width = c.height = S * r;
    const x = c.getContext("2d"), col = scoreColor(sc); x.scale(r, r);
    x.beginPath(); x.arc(S / 2, S / 2, 12.5, 0, 7); x.fillStyle = card; x.fill(); x.lineWidth = 2; x.strokeStyle = col; x.stroke();
    x.fillStyle = DARK.matches ? mixRgb(col, "#ffffff", .4) : col; x.font = "700 9.5px " + font; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(dotRent(l), S / 2, S / 2 + .5);
    map.addImage("r" + pic, x.getImageData(0, 0, S * r, S * r), { pixelRatio: r });
  }
}
// Runs after every paintPins: the pins' class, the dots' pictures, and the legend's note.
function paintSeen() {
  const map = M.map; if (!map) return;
  for (const [id, mk] of M.markers) mk.getElement().classList.toggle("seen", seen.has(id));
  const lyr = map.getLayer("passed-dot");
  if (lyr) {
    const pass = groups().pass.filter(l => l.eval?.score != null), ids = pass.filter(l => seen.has(l.id)).map(l => l.id), key = ids.join("\n");
    if (key !== SEEN.dots || lyr !== SEEN.layer) {   // only when the set changed, or the style was rebuilt
      seenImages(pass);
      const is = ids.length ? ["match", ["get", "lid"], ids, true, false] : false;
      map.setLayoutProperty("passed-dot", "icon-image", ["concat", ["case", is, "r", "d"], ["get", "pic"]]);
      map.setLayoutProperty("passed-dot", "symbol-sort-key", ["-", ["get", "score"], ["case", is, 1000, 0]]);   // opened dots sink under the rest
      SEEN.dots = key; SEEN.layer = lyr;
    }
  }
  // the dot that was open goes back to its place among the others by shrinking, not by vanishing
  const was = SEEN.sel; SEEN.sel = state.open;
  const l = was && was !== state.open && !M.markers.has(was) && state.passed && byId(was);
  if (l && l.eval?.score != null && !STILL) {
    const el = document.createElement("div"); el.className = "dp"; el.innerHTML = "<b></b>";
    const b = el.firstChild; b.textContent = dotRent(l); b.style.setProperty("--c", scoreColor(l.eval.score)); b.style.animation = "none";
    const ghost = new M.lib.Marker({ element: el, anchor: "center" }).setLngLat(pos(l)).addTo(map), a = anim(b, [{ transform: "scale(1.42)", opacity: 1 }, { transform: "scale(.9)", opacity: 0 }], { duration: 320, fill: "forwards" });
    const off = () => ghost.remove(); if (a) a.finished.then(off, off); else off();
  }
  seenLegend();
}
function seenLegend() {
  const lg = M.root && $(".mlegend", M.root); if (!lg) return;
  let el = $(".lseen", lg);
  if (!el) {
    el = document.createElement("span"); el.className = "lseen"; lg.append(el);
    el.addEventListener("click", e => { if (e.target.closest("button")) SEEN.undo ? undoSeen() : clearSeen(); });
  }
  const mode = SEEN.undo ? "undo" : "seen";
  if (el.dataset.mode !== mode) { el.dataset.mode = mode; el.innerHTML = mode === "undo" ? `<span>Marks cleared <button type="button">Undo</button></span>` : `<span><i></i>Opened <button type="button" title="Mark every place as not opened yet">Clear</button></span>`; }
  const here = new Set(state.data.listings.map(l => l.id));
  el.classList.toggle("on", !!SEEN.undo || [...seen].some(id => here.has(id)));   // ids of places gone from the data do not count
}
function clearSeen() {
  SEEN.undo = [...seen]; seen.clear(); saveSeen();
  clearTimeout(SEEN.undoT); SEEN.undoT = setTimeout(() => { SEEN.undo = null; seenLegend(); }, 6000);
  paintSeen();
}
function undoSeen() {
  for (const id of SEEN.undo || []) seen.add(id);
  SEEN.undo = null; clearTimeout(SEEN.undoT); saveSeen(); paintSeen();
}

/* ---------- clicks ---------- */
let downAt = null;
document.addEventListener("pointerdown", e => { downAt = [e.clientX, e.clientY]; }, true);
document.addEventListener("click", async ev => {
  const t = ev.target;
  if (V.menu && !ev.composedPath().some(n => n.id === "acctw")) closeMenu();   // the path, as the menu may have been redrawn under the click
  const pin = t.closest("[data-pin]");
  if (pin) {   // a drag that happened to start on a pin is not a click on it
    if (downAt && Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]) > 6) return;
    return M.touch && M.peek !== pin.dataset.pin ? peek(pin.dataset.pin, true) : mapOpen(pin.dataset.pin);
  }
  const hc = t.closest(".hc"); if (hc) return mapOpen(hc.dataset.hid);
  if (t.closest("[data-shut]") || t.classList.contains("scrim")) return closeCard();
  const orow = t.closest("tr[data-oid]");
  if (orow && !t.closest("a")) return state.open === orow.dataset.oid ? closeCard() : openCard(orow.dataset.oid);
  const rt = t.closest("[data-retry]"); if (rt) return retryVotes(rt);
  const el = t.closest(".item, .row"); if (!el) return;
  const l = byId(el.dataset.id); if (!l) return;
  const cp = t.closest("[data-copy]"); if (cp) return copyLink(l, cp);
  if (el.classList.contains("row")) return openCard(l.id);
  const open = el.classList.contains("open");
  const step = t.closest("[data-step]"); if (step) return showPhoto(l, photoIdx(l) + +step.dataset.step, +step.dataset.step);
  const thumb = t.closest("[data-thumb]"); if (thumb) return showPhoto(l, +thumb.dataset.thumb, Math.sign(+thumb.dataset.thumb - photoIdx(l)));
  if (t.closest("[data-close]")) return closeCard();
  if (open && t.closest("[data-send]")) return;   // the link itself opens the person's own app
  if (t.closest("a")) return;
  if (!open) return openCard(l.id);
  const cm = t.closest("[data-copymsg]"); if (cm) return copyMessage(l, cm);
  if (t.closest("[data-msgmore]")) { V.msgFull = V.msgFull === l.id ? null : l.id; return paintContact(l); }
  const sb = t.closest("[data-status]"); if (sb) return saveStatus(l, sb.dataset.status);
  const hb = t.closest("[data-hide]"); if (hb) return setHidden(l, hb.dataset.hide === "1");
  if (t.closest(".contact")) return;
  const vb = t.closest("[data-vote]"); if (vb) return startVote(l, +vb.dataset.vote);
  if (t.closest("[data-zoom]")) return openLb(gallery(l), photoIdx(l), l);
  const tag = t.closest(".votebox [data-tag]");
  if (tag) { const k = tag.dataset.tag, i = state.voting.tags.indexOf(k); if (i < 0) state.voting.tags.push(k); else state.voting.tags.splice(i, 1); tag.classList.toggle("on"); return; }
  if (t.closest("[data-cancel]")) { state.voting = null; return setVotes(el, l); }
  if (t.closest("[data-save]") || t.closest("[data-clear]")) {
    const clear = !!t.closest("[data-clear]");
    if (remote()) return saveVote(l, clear ? 0 : state.voting.vote, $(".votearea textarea", el).value.trim(), state.voting.tags, t.closest("button"));
    const body = { listing_id: l.id, voter: state.who, vote: clear ? 0 : state.voting.vote, reason: $(".votearea textarea", el).value.trim(), tags: state.voting.tags };
    const r = await fetch(ROOT + "api/vote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) { l.votes = (await r.json()).votes; state.voting = null; afterVote(l); } else alert("Could not save the vote. Try again.");
    return;
  }
  if (t.closest(".head") && !el.classList.contains("solo") && !String(window.getSelection()).trim()) closeCard();
});

// folding away the group that holds the open place closes the place too
document.addEventListener("toggle", e => {
  const g = e.target;
  if (g.id === "apgone") {   // approved places no longer listed: folding them away closes one that is open
    if (g.open === state.goneOpen) return;
    state.goneOpen = g.open;
    const id = state.open, el = !g.open && id && elOf(id); if (!el || !g.contains(el)) return;
    state.open = null; state.voting = null; setAddr(ROOT + "#approved");
    setTimeout(() => { if (!g.open) setClosed(el, byId(id)); }, STILL ? 0 : 320 * SLOW);
    return;
  }
  if (g.id === "hidden") {   // a tab's hidden places: folding them away closes one that is open
    const t = g.dataset.tab;
    if (g.open === !!state.hidOpen[t]) return;
    state.hidOpen[t] = g.open;
    const id = state.open, el = !g.open && id && elOf(id); if (!el || !g.contains(el)) return;
    state.open = null; state.voting = null; setAddr(ROOT + "#" + state.tab);
    setTimeout(() => { if (!g.open) setClosed(el, byId(id)); }, STILL ? 0 : 320 * SLOW);
    return;
  }
  if (g.id === "passsec") {   // the Passed over fold: remembered for this visit; closing it closes a place open in it
    if (g.open === state.passOpen) return;
    state.passOpen = g.open;
    if (g.open) return placeMarks();
    const id = state.open, el = id && passSide(id) && elOf(id); if (!el) return;
    state.open = null; state.voting = null; setAddr(ROOT + "#out");
    setTimeout(() => { if (!g.open) setClosed(el, byId(id)); }, STILL ? 0 : 320 * SLOW);
    return;
  }
  if (!g.classList || !g.classList.contains("grp") || g.open || !state.open || state.tab !== "out") return;
  const el = elOf(state.open); if (!el || !g.contains(el)) return;
  const id = state.open; state.open = null; state.voting = null;
  setAddr(ROOT + "#out");
  const tr = outRow(id); if (tr) tr.classList.remove("sel");
  setTimeout(() => { if (!g.open) el.remove(); }, STILL ? 0 : 320 * SLOW);
}, true);

/* ---------- links to a place ---------- */
function toast(msg, long) {
  const old = $(".toast"); if (old) old.remove();
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = msg;
  document.body.append(t);
  anim(t, [{ opacity: 0, transform: "translate(-50%,12px)" }, { opacity: 1, transform: "translate(-50%,0)" }], { duration: 380, easing: OUT });
  setTimeout(() => {
    const a = anim(t, [{ opacity: 1 }, { opacity: 0, transform: "translate(-50%,6px)" }], { duration: 300, fill: "both", easing: "ease-in" });
    if (a) a.finished.then(() => t.remove(), () => t.remove()); else t.remove();
  }, remote() && !long ? 2700 : 4500);   // gone within about 3 s, so it does not sit over the last line on a phone
}
async function copyText(text) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {}
  if (!ok) {   // the clipboard API is missing on a plain-http address, such as the tailnet one
    const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:0;top:0;opacity:0";
    document.body.append(ta); ta.select();
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
  }
  return ok;
}
// a copy button says Copied for a moment, then goes back to what it was
function flashCopied(btn, idle, icon) {
  const label = $("[data-label]", btn);
  btn.style.minWidth = btn.offsetWidth + "px";
  btn.classList.add("copied"); label.textContent = "Copied"; $("svg", btn).outerHTML = ICON.check;
  anim(btn, [{ transform: "scale(1)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }], { duration: 320, easing: OUT });
  anim(label, [{ opacity: 0, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: OUT });
  clearTimeout(btn._t);
  btn._t = setTimeout(() => {
    if (!btn.isConnected) return;
    btn.classList.remove("copied"); label.textContent = idle; $("svg", btn).outerHTML = icon; btn.style.minWidth = "";
    anim(label, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  }, 1800);
}
async function copyLink(l, btn) {
  const url = location.origin + addrFor(l.id, state.view === "map");
  if (!(await copyText(url))) return prompt("Copy this link:", url);
  flashCopied(btn, "Copy link", ICON.link);
}

/* ---------- voting on the public copy: passkeys and the vote service ---------- */
// Voter names come from the signed-in session and stay in memory.
const returningVoter = !!store.get("digs.signedIn", false) || !!store.get("digs.voteName", "");
try { localStorage.removeItem("digs.voteName"); } catch {}   // replace the old display name with a flag
const V = { api: null, person: null, device: null, checked: false, down: false, st: null, sig: "", routed: false, menu: false,
  panel: null, devices: null, renaming: false, invite: null, msgFull: null, pulled: 0, tried: 0, login: null, pending: false,
  queue: Promise.resolve(), remembered: returningVoter };
const wait = ms => new Promise(r => setTimeout(r, ms));
// two steps; a status saved before (replied, viewing, applied, dropped) reads as Contacted
const STATUSES = ["approved", "contacted"];
const STATUS_NAME = { approved: "To contact", contacted: "Contacted" };
const statusAs = k => k && k !== "approved" ? "contacted" : "approved";
const remote = () => !!V.api;
// the private site once voting moved to the public one: its feed is read-only and carries mirrored votes and statuses
const mirror = () => !!state.data && !V.api && !!state.data.readonly && !state.data.voting && state.data.listings.some(l => "status" in l);
const legacy = () => !!state.data && !state.data.readonly;   // the private site before voting moved: votes under a typed name
// while the vote service cannot be reached, someone who has signed in on this device keeps what this visit
// already loaded, read-only, and is told so; nothing about votes is kept on the device for it
const knownHere = () => remote() && (!!V.person || (V.down && !!V.remembered));
const canVote = () => legacy() || (remote() && !!V.person && !V.down);
const seeVotes = () => legacy() || mirror() || knownHere();
const me = () => remote() ? (V.person ? V.person.name : "") : state.who;
const isApproved = l => (l.votes || []).some(v => v.vote > 0);
// Hiding is shared through the vote service, so it is there only while signed in to one that reports hidden
// places (an older service does not: nothing is hidden then). Only places in Worth a look and Maybe that
// nobody has liked; a thumbs up always wins over a hide.
const hideOn = () => remote() && !!V.person && !V.down && !!V.st && Array.isArray(V.st.hidden);
const hideable = l => !l.gone && !!l.gate_pass && ["show", "maybe"].includes(l.eval?.verdict) && !isApproved(l);
const canHide = l => hideOn() && hideable(l);
const isHid = l => !!l.hid && canHide(l);
// Contacted places leave Worth a look, Maybe and the map for whoever can see the Approved tab: those lists are for
// places not yet acted on.
const doneWith = l => showApproved() && isApproved(l) && statusOf(l) === "contacted";
const donePin = () => state.data.listings.some(l => doneWith(l) && M.markers && M.markers.has(l.id));   // a contacted place still has a pin
const statusOf = l => statusAs(l.status && l.status.status);
const showApproved = () => knownHere() || (mirror() && state.data.listings.some(l => (l.votes || []).length));
const tabsShown = () => state.data && showApproved() ? ALL_TABS : TABS;
const personName = id => ((V.st && V.st.people) || []).find(p => p.id === id)?.name || String(id || "");
// what the shared state amounts to, whatever order the rows came in: a redraw happens only when this changes
const votesSig = () => {
  const by = rows => [...(rows || [])].map(x => JSON.stringify(x)).sort();
  return JSON.stringify([V.person && V.person.id, V.down, V.st && [by(V.st.votes), by(V.st.status), by(V.st.hidden), V.st.contacts, V.st.blurbs]]);
};
function votingApi(u) {
  try { const x = new URL(u); return x.protocol === "https:" || x.hostname === "localhost" ? x.origin + x.pathname.replace(/\/+$/, "") : null; } catch { return null; }
}
// every call to the service; an error carries the service's code ("signed_out", "invite_invalid", …) or "offline"
async function vapi(method, path, body) {
  let r;
  try {
    r = await fetch(V.api + path, { method, credentials: "include", cache: "no-store", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw Object.assign(new Error("The vote service cannot be reached."), { code: "offline" }); }
  let j = null; try { j = await r.json(); } catch {}
  if (!r.ok) throw Object.assign(new Error((j && j.message) || "The vote service answered " + r.status + "."), { code: (j && j.error) || "http", status: r.status });
  return j || {};
}
// say what went wrong in a word or two; a session that has ended turns the page back to read-only
function failed(e, what) {
  if (e.code === "signed_out") return signedOut("This device was signed out. Sign in to vote again.");
  if (e.code === "offline" && V.person && !V.down) { V.down = true; refreshVotes(); }
  toast(e.code === "offline" ? "The vote service cannot be reached. Try again in a moment." : e.code === "rate_limited" ? "Too many tries. Wait a minute and try again." : `${what}: ${e.message}`);
}

/* passkeys: the browser's own JSON helpers where it has them, else the same shapes by hand */
const b64u = {
  enc: buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  dec: s => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(s).length + 3) % 4)), c => c.charCodeAt(0)).buffer,
};
const PKC = () => window.PublicKeyCredential;
function creationOptions(o) {
  if (PKC().parseCreationOptionsFromJSON) return PKC().parseCreationOptionsFromJSON(o);
  return { ...o, challenge: b64u.dec(o.challenge), user: { ...o.user, id: b64u.dec(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: b64u.dec(c.id) })) };
}
function requestOptions(o) {
  if (PKC().parseRequestOptionsFromJSON) return PKC().parseRequestOptionsFromJSON(o);
  return { ...o, challenge: b64u.dec(o.challenge), allowCredentials: (o.allowCredentials || []).map(c => ({ ...c, id: b64u.dec(c.id) })) };
}
function credentialJSON(c) {
  if (typeof c.toJSON === "function") { try { return c.toJSON(); } catch {} }
  const r = c.response, out = { id: c.id, rawId: b64u.enc(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {}, response: { clientDataJSON: b64u.enc(r.clientDataJSON) } };
  if (c.authenticatorAttachment) out.authenticatorAttachment = c.authenticatorAttachment;
  if (r.attestationObject) { out.response.attestationObject = b64u.enc(r.attestationObject); if (r.getTransports) out.response.transports = r.getTransports(); }
  else { out.response.authenticatorData = b64u.enc(r.authenticatorData); out.response.signature = b64u.enc(r.signature); if (r.userHandle) out.response.userHandle = b64u.enc(r.userHandle); }
  return out;
}
// "Android phone · Chrome", "Mac · Safari": a name to tell devices apart, editable when adding one
function deviceName() {
  const ua = navigator.userAgent, touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || touchMac ? "iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android phone" : "Android tablet")
    : /CrOS/.test(ua) ? "Chromebook" : /Macintosh|Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows PC" : /Linux/.test(ua) ? "Linux" : "Device";
  const br = /Edg[A-Za-z]*\//.test(ua) ? "Edge" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return br ? `${os} · ${br}` : os;
}

/* the session and the shared state */
async function bootVotes() {
  V.tried = Date.now();
  try {
    const s = await vapi("GET", "/v1/session");
    V.down = false; V.checked = true;
    if (s.person) { V.person = s.person; V.device = s.device; remember(true); await pullState(); }
    else if (V.person || V.remembered) signedOut(V.person ? "This device was signed out. Sign in to vote again." : null);
  } catch { V.down = true; V.checked = true; }
  if (inviteCode != null && !V.invite) startInvite();
  refreshVotes(true);
}
function remember(active) { V.remembered = active; store.set("digs.signedIn", active); }
async function pullState() {
  if (!V.person) return;
  const person = V.person, feed = state.data.generated;
  V.pulled = Date.now();
  try {
    const st = await vapi("GET", "/v1/state");
    if (person !== V.person || feed !== state.data.generated) return;
    V.st = st; V.down = false;
  }
  catch (e) {
    if (person !== V.person) return;
    if (e.code === "signed_out") signedOut("This device was signed out. Sign in to vote again.");
    else if (e.code === "offline") { V.down = true; refreshVotes(); }   // keep what was loaded, read-only
    return;
  }
  attachVotes(); refreshVotes();
}
// the Retry on a note that says voting cannot be reached
async function retryVotes(btn) {
  if (btn.disabled) return;
  btn.disabled = true;
  if (V.person) { V.pulled = 0; await pullState(); } else await bootVotes();
  if (btn.isConnected) btn.disabled = false;
  if (V.down) toast("Voting still cannot be reached. Try again in a moment.");
}
const offNote = () => `<div class="offnote"><span>Voting cannot be reached right now, so nothing here can be changed.</span><button class="btn sm" data-retry>Try again</button></div>`;
// put the service's votes and statuses on the listings, in the shape the page already reads (`voter` is the name)
function attachVotes() {
  if (!remote() || !state.data) return;
  const votes = {}, st = {}, hid = {}, a = state.data.aliases || {}, ids = new Set(state.data.listings.map(l => l.id));
  const key = id => { for (let i = 0; i < 4 && !ids.has(id) && a[id]; i++) id = a[id]; return id; };   // a vote on a post since merged into another
  if (V.person && V.st) {
    for (const v of V.st.votes || []) (votes[key(v.listing_id)] ||= []).push({ voter: v.name || personName(v.person), person: v.person, vote: v.vote, reason: v.reason || "", tags: v.tags || [], at: v.at });
    for (const s of V.st.status || []) st[key(s.listing_id)] = s;
    for (const h of Array.isArray(V.st.hidden) ? V.st.hidden : []) hid[key(h.listing_id)] = h;
  }
  for (const l of state.data.listings) {
    l.votes = votes[l.id] || [];
    if (st[l.id]) l.status = st[l.id]; else delete l.status;
    if (hid[l.id]) l.hid = hid[l.id]; else delete l.hid;
  }
}
// Draw what changed in the votes. Never while someone is writing a reason or a note: that waits for the next look.
function refreshVotes(force) {
  paintAcct();
  if (!V.routed || !state.data) return;
  const sig = votesSig();
  if (!force && sig === V.sig && !V.pending) return;
  const a = document.activeElement;
  if (!force && (state.voting || (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.closest("#main")))) { V.pending = true; return; }
  V.sig = sig; V.pending = false;
  if (state.view === "map") {
    renderNav(groups()); if (M.map) syncMap(); else paintPins();
    const l = state.open && byId(state.open), el = l && elOf(l.id);
    if (el) { $(".more", el).innerHTML = moreHtml(l, true); paintApv(el, l); }
    return;
  }
  render();
}
function signedOut(msg) {
  const was = !!V.person;
  V.person = V.device = V.st = V.devices = null; V.menu = false; V.renaming = false; state.voting = null;
  remember(false);
  if (M.hov) { unpeek(true); M.hov.replaceChildren(); }
  if (M.drawer && (state.view !== "map" || !state.open)) $(".dbody", M.drawer).replaceChildren();
  if (V.panel === "devices") closePanel();
  attachVotes(); refreshVotes(true);
  if (was && msg) toast(msg);
}
async function signedIn(r) {
  V.person = r.person; V.device = r.device; V.checked = true; V.down = false; remember(true);
  await pullState();
  refreshVotes(true);
}
// look again when the page comes back into view: the other person may have voted meanwhile
function wake() {
  if (!remote() || document.visibilityState === "hidden") return;
  if (V.person) { if (Date.now() - V.pulled > 4000) pullState(); }
  else if (Date.now() - V.tried > (V.down ? 60000 : 30000)) bootVotes();
}
addEventListener("focus", wake);
document.addEventListener("visibilitychange", wake);

/* signing in */
// the sign-in challenge is asked for as the finger lands, so the passkey prompt follows the tap without a wait
function prepLogin() {
  if (!V.login || Date.now() - V.login.t > 120000) { V.login = { t: Date.now(), p: vapi("POST", "/v1/login/options", {}) }; V.login.p.catch(() => {}); }
}
async function signIn() {
  if (!PKC() || !navigator.credentials) return toast("This browser cannot use passkeys.");
  prepLogin(); const pend = V.login; V.login = null;
  let o; try { o = await pend.p; } catch (e) { return failed(e, "Could not start signing in"); }
  let cred;
  try { cred = await navigator.credentials.get({ publicKey: requestOptions(o.options) }); }
  catch (e) { return toast(e && e.name === "NotAllowedError" ? "Signing in was cancelled." : "Signing in did not work on this device."); }
  if (!cred) return toast("Signing in was cancelled.");
  try {
    const r = await vapi("POST", "/v1/login/verify", { challenge_id: o.challenge_id, response: credentialJSON(cred), device_label: deviceName() });
    if (V.panel === "invite") closePanel();
    await signedIn(r);
    toast(`Signed in as ${r.person.name}.`);
  } catch (e) { failed(e, "That passkey was not accepted"); }
}
async function signOut() {
  try { await vapi("POST", "/v1/logout", {}); }
  catch (e) { if (e.code !== "signed_out") return failed(e, "Could not sign out"); }
  closeMenu(); signedOut(null); toast("Signed out on this device.");
}

/* an invite: add this device for the person it names */
async function startInvite() {
  const code = inviteCode;
  V.invite = { state: "loading" }; openPanel("invite");
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code || "")) { inviteCode = null; V.invite = { state: "bad" }; return paintPanel(); }
  if (!PKC() || !navigator.credentials) { V.invite = { state: "error", msg: "This browser cannot make passkeys. Open the link in Safari, Chrome, Edge or Firefox." }; return paintPanel(); }
  try { const o = await vapi("POST", "/v1/invite/options", { invite: code }); V.invite = { state: "ready", person: o.person, options: o.options, name: deviceName() }; }
  catch (e) {
    if (e.code === "invite_invalid") { inviteCode = null; V.invite = { state: "bad" }; }
    else V.invite = { state: "error", msg: e.code === "offline" ? "The vote service cannot be reached right now. Open the link again in a moment." : e.message };
  }
  paintPanel();
}
async function redeem(btn) {
  const iv = V.invite; if (!iv || iv.state !== "ready" || iv.busy) return;
  const input = $("#devName"), name = ((input && input.value) || "").trim().slice(0, 60) || deviceName();
  iv.name = name; iv.busy = true; btn.disabled = true;
  const done = () => { iv.busy = false; if (btn.isConnected) btn.disabled = false; };
  // the challenge belongs to the invite and is used up by any attempt: fetch a fresh one when the last was spent
  let opts = iv.options; iv.options = null;
  try { if (!opts) opts = (await vapi("POST", "/v1/invite/options", { invite: inviteCode })).options; }
  catch (e) { done(); if (e.code === "invite_invalid") { inviteCode = null; V.invite = { state: "bad" }; return paintPanel(); } return failed(e, "Could not start"); }
  let cred;
  try { cred = await navigator.credentials.create({ publicKey: creationOptions(opts) }); }
  catch (e) {
    done();
    if (e && e.name === "InvalidStateError") return toast(`This device already has a passkey for ${iv.person.name}. Use Sign in instead.`);
    return toast(e && e.name === "NotAllowedError" ? "No passkey was made. Try again when ready." : "This device could not make a passkey.");
  }
  try {
    const r = await vapi("POST", "/v1/invite/verify", { invite: inviteCode, response: credentialJSON(cred), device_label: name });
    inviteCode = null; V.invite = null; closePanel();
    await signedIn(r);
    toast(`This device now votes as ${r.person.name}.`);
  } catch (e) {
    done();
    if (e.code === "invite_invalid") { inviteCode = null; V.invite = { state: "bad" }; return paintPanel(); }
    failed(e, "The passkey was not accepted");
  }
}

/* the header control, its menu, and the panel under the header */
function paintAcct() {
  const w = $("#acctw"); if (!w) return;
  let html = "";
  if (remote()) {
    if (V.person) html = `<button class="quiet acct" id="acctBtn" aria-haspopup="menu" aria-expanded="${V.menu}"><span class="va">Voting as </span><b>${esc(V.person.name)}</b>${ICON.chev}</button>${V.down ? `<span class="acctnote" title="Votes cannot be cast until it answers again">&nbsp;· offline</span>` : ""}` + (V.menu ? `<div class="menu" role="menu">
        <div class="mh">${esc((V.device && V.device.label) || "This device")}</div>
        <button role="menuitem" data-acct="devices">Devices</button><button role="menuitem" data-acct="signout">Sign out</button></div>` : "");
    else if (!V.checked && V.remembered) html = `<span class="quiet acct">Checking sign-in…</span>`;
    else if (!V.checked) html = "";
    else if (V.down) html = `<span class="acctnote" title="Votes cannot be seen or cast until it answers again">Voting is offline right now</span>`;
    else if (V.panel !== "invite") html = `<button class="quiet acct" id="signIn">Sign in to vote</button>`;   // the invite panel offers its own way in
  }
  if (w._html === html) return;
  const had = w._html; w._html = html; w.innerHTML = html;
  if (had && html) anim(w.firstElementChild, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
}
function closeMenu() { if (!V.menu) return; V.menu = false; paintAcct(); }
$("#acctw").addEventListener("pointerdown", e => { if (e.target.closest("#signIn")) prepLogin(); });
$("#acctw").addEventListener("click", e => {
  const t = e.target;
  if (t.closest("#signIn")) return signIn();
  if (t.closest("#acctBtn")) {
    V.menu = !V.menu; paintAcct();
    const m = $("#acctw .menu"); if (m) { anim(m, [{ opacity: 0, transform: "translateY(-4px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: OUT }); $("button", m).focus({ preventScroll: true }); }
    return;
  }
  const a = t.closest("[data-acct]"); if (!a) return;
  closeMenu();
  if (a.dataset.acct === "devices") openDevices();
  if (a.dataset.acct === "signout") signOut();
});
function openPanel(kind) {
  const p = $("#acct"), was = !p.hidden;
  V.panel = kind; p.hidden = false; paintPanel(); paintAcct();
  if (!was) rise(p, 0, -6);
}
function closePanel() {
  const p = $("#acct"); if (p.hidden) return;
  V.panel = null; V.renaming = false; paintAcct();
  if (V.invite && V.invite.state !== "ready") V.invite = null;
  const off = () => { if (!V.panel) { p.hidden = true; p.innerHTML = ""; } };
  const a = anim(p, [{ opacity: 1 }, { opacity: 0, transform: "translateY(-6px)" }], { duration: 180, fill: "both", easing: "ease-in" });
  if (a) a.finished.then(() => { off(); a.cancel(); }, off); else off();
}
function paintPanel() {
  const p = $("#acct"); if (p.hidden) return;
  const x = `<button class="px" data-panel-close aria-label="Close" title="Close (Esc)">×</button>`;
  if (V.panel === "invite") {
    const iv = V.invite || {};
    p.innerHTML = x + (iv.state === "ready" ? `<h2>Add this device for ${esc(iv.person.name)}</h2>
      <p>A passkey for Digs will be made on this device, unlocked by your fingerprint, face or screen lock; your phone or laptop will list it under unch.land. Nothing to remember, and it works only here.</p>
      <label class="fld" for="devName">This device</label><input class="inp" id="devName" maxlength="60" autocomplete="off" value="${esc(iv.name)}">
      <div class="prow"><button class="btn primary" data-invite-go>Make a passkey</button></div>`
      : iv.state === "bad" ? `<h2>This invite has expired</h2><p>An invite works once and for a short time. If this device already has a passkey, sign in with it; otherwise ask for a new link.</p>
      <div class="prow"><button class="btn primary" data-signin>Sign in</button></div>`
      : iv.state === "error" ? `<h2>This invite cannot be used right now</h2><p>${esc(iv.msg)}</p>`
      : `<h2>Checking the invite…</h2><div class="skel" style="border:0;border-radius:8px"></div>`);
  } else if (V.panel === "devices") {
    const ds = V.devices, mine = V.person ? esc(V.person.name) + "’s" : "Your";
    const row = d => d.current && V.renaming
      ? `<div class="dev"><form data-rename><input class="inp" id="devRename" maxlength="60" value="${esc(d.label)}" aria-label="Name of this device"><button class="btn sm primary">Save</button><button class="btn sm" type="button" data-rename-cancel>Cancel</button></form></div>`
      : `<div class="dev"><div><div class="dn"><b>${esc(d.label)}</b>${d.current ? `<span class="here">This device</span>` : ""}</div><div class="dt">Added ${esc(addedTxt(d.created_at))} · ${d.current ? "in use now" : "last used " + esc(ago(d.last_seen_at))}</div></div>
        ${d.current ? `<button class="btn sm" data-rename-start>Rename</button>` : `<button class="btn sm" data-revoke="${esc(d.id)}">Sign out</button>`}</div>`;
    p.innerHTML = x + `<h2>${mine} devices</h2><p>Every phone and laptop signed in to vote as ${esc(V.person ? V.person.name : "you")}. To add one, open a new invite link on it, or sign in there with a passkey it already has.</p>
      <div class="devs">${ds ? [...ds].sort((a, b) => b.current - a.current || String(b.last_seen_at).localeCompare(String(a.last_seen_at))).map(row).join("") : `<div class="skel"></div><div class="skel"></div>`}</div>
      <div class="prow"><button class="btn" data-acct-out>Sign out on this device</button></div>`;
  }
}
// when a device was added, to the minute: two devices of the same kind read the same name
const addedTxt = iso => { const d = new Date(iso); return isNaN(d) ? "—" : dateTxt(iso) + ", " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); };
// the list is the record: the header menu names this device as the list does
function gotDevices(ds) {
  V.devices = ds || [];
  const cur = V.devices.find(d => d.current);
  if (cur && V.device && cur.label && cur.label !== V.device.label) { V.device = { ...V.device, label: cur.label }; paintAcct(); }
}
async function openDevices() {
  V.devices = null; V.renaming = false; openPanel("devices");
  try { gotDevices((await vapi("GET", "/v1/devices")).devices); paintPanel(); }
  catch (e) { closePanel(); failed(e, "Could not list devices"); }
}
$("#acct").addEventListener("pointerdown", e => { if (e.target.closest("[data-signin]")) prepLogin(); });
$("#acct").addEventListener("click", async e => {
  const t = e.target;
  if (t.closest("[data-panel-close]")) { if (V.panel === "invite") { inviteCode = null; V.invite = null; } return closePanel(); }
  const go = t.closest("[data-invite-go]"); if (go) return redeem(go);
  if (t.closest("[data-signin]")) return signIn();
  if (t.closest("[data-acct-out]")) return signOut();
  if (t.closest("[data-rename-start]")) { V.renaming = true; paintPanel(); const i = $("#devRename"); if (i) { i.focus(); i.select(); } return; }
  if (t.closest("[data-rename-cancel]")) { V.renaming = false; return paintPanel(); }
  const rv = t.closest("[data-revoke]");
  if (rv) {
    rv.disabled = true;
    try { await vapi("POST", "/v1/devices/revoke", { id: rv.dataset.revoke }); const d = (V.devices || []).find(x => x.id === rv.dataset.revoke); toast(`Signed out ${d ? d.label : "that device"}.`); gotDevices((await vapi("GET", "/v1/devices")).devices); paintPanel(); }
    catch (err) { rv.disabled = false; failed(err, "Could not sign that device out"); }
  }
});
$("#acct").addEventListener("submit", async e => {
  e.preventDefault();
  const label = ($("#devRename").value || "").trim().slice(0, 60); if (!label) return;
  try { const r = await vapi("POST", "/v1/devices/rename", { label }); V.device = r.device; V.renaming = false; gotDevices((await vapi("GET", "/v1/devices")).devices); paintPanel(); paintAcct(); }
  catch (err) { failed(err, "Could not rename this device"); }
});

/* votes and statuses, written as the signed-in person */
async function saveVote(l, vote, reason, tags, btn) {
  if (btn) btn.disabled = true;
  try {
    const r = await vapi("POST", "/v1/vote", { listing_id: l.id, vote, reason: reason.slice(0, 1000), tags: tags.slice(0, 12).map(t => String(t).slice(0, 40)) });
    if (V.st) V.st.votes = (V.st.votes || []).filter(v => v.listing_id !== l.id).concat(r.votes || []);
    if (vote === 1 && V.st && Array.isArray(V.st.hidden)) V.st.hidden = V.st.hidden.filter(h => h.listing_id !== l.id);   // the service unhid it with the vote
    attachVotes(); V.sig = votesSig();
    state.voting = null; afterVote(byId(l.id) || l);
    V.pulled = 0; pullState();
  } catch (e) { if (btn && btn.isConnected) btn.disabled = false; failed(e, "Could not save the vote"); }
}
function saveStatus(l, k, note) {
  if (!(STATUSES.includes(k) || k === (l.status && l.status.status)) || !V.person) return;   // a note keeps the status it was saved with
  const el = elOf(l.id), input = el && $("[data-note]", el), was = statusOf(l);
  note = String(note ?? (input ? input.value : (l.status && l.status.note) || "")).trim().slice(0, 500);
  if (el) for (const b of $$(".stsel [data-status]", el)) b.setAttribute("aria-pressed", String(b.dataset.status === statusAs(k)));   // at once; the answer confirms it
  // one write at a time, in the order they were made
  V.queue = V.queue.then(async () => {
    try {
      const r = await vapi("POST", "/v1/status", { listing_id: l.id, status: k, note });
      if (V.st) V.st.status = (V.st.status || []).filter(s => s.listing_id !== l.id).concat([r.status]);
      attachVotes(); V.sig = votesSig();
      paintContact(byId(l.id) || l, true);
      if (statusAs(k) === "contacted" && was !== "contacted" && ["show", "maybe"].includes(home(l)) && (state.view === "map" || state.tab !== "approved")) toast(`Contacted. From now on it is under Approved only, not in ${TAB_NAME[home(l)]}.`);
    } catch (e) { paintContact(byId(l.id) || l); failed(e, "Could not save the status"); }
  });
  return V.queue;
}

/* hiding a place for both people: it folds away under Hidden at the bottom of its tab */
// every hide the service holds for this place (one may be under an id since merged into it)
const hidRows = l => ((V.st && V.st.hidden) || []).filter(h => (resolve(h.listing_id) || {}).id === l.id);
function setHidden(l, on) {
  if (!canHide(l) || on === isHid(l)) return;
  const before = V.st.hidden, ids = on ? [l.id] : [...new Set(hidRows(l).map(h => h.listing_id))];
  const put = list => { if (V.st) V.st.hidden = list; attachVotes(); V.sig = votesSig(); };
  // at once; the answer confirms it, a refusal puts it back
  put(on ? before.concat([{ listing_id: l.id, by: V.person.id, at: new Date().toISOString().replace(/\.\d+Z$/, "Z") }]) : before.filter(h => !ids.includes(h.listing_id)));
  const tab = TAB_NAME[home(l)];
  moveHidden(l);
  toast(on ? `Hidden for both of you, under Hidden at the bottom of ${tab}.` : `Back in ${tab}.`);
  V.queue = V.queue.then(async () => {
    try { for (const id of ids) await vapi("POST", "/v1/hide", { listing_id: id, hidden: on }); }
    catch (e) { put(before); refreshVotes(true); failed(e, on ? "Could not hide it" : "Could not unhide it"); }
  });
  return V.queue;
}
// The opened place closes as usual, then slips out of its list and the tab is drawn again with it in its new
// place. On the map an opened place that is hidden closes and its pin goes.
function moveHidden(l) {
  const open = state.open === l.id;
  if (state.view === "map") {
    if (open && !isHid(l)) { const el = elOf(l.id); if (el) $(".more", el).innerHTML = moreHtml(l, true); }
    else if (open) mapClose();
    renderNav(groups()); syncMap();
    return;
  }
  if (open) closeCard({ instant: STILL, stay: true });
  const redraw = () => keepPlace(l.id, render);
  const go = () => {
    const el = elOf(l.id);
    if (!el || STILL || state.view !== "list") return redraw();
    const a = anim(el, [{ height: el.offsetHeight + "px", opacity: 1 }, { height: "0px", opacity: 0, marginTop: "0px", marginBottom: "0px", borderTopWidth: "0px", borderBottomWidth: "0px" }], { duration: 300, fill: "both", easing: "ease-in" });
    a.finished.then(redraw, redraw);
  };
  if (morph) setTimeout(go, 480 * SLOW); else go();
}
// Draw the list again without moving what is being looked at: the first place or folded line under the tabs
// (other than `skip`, the one that moves) stays where it was on screen.
function keepPlace(skip, draw) {
  const nb = navBottom(), sel = n => n.matches("summary") ? `#${n.parentElement.id} > summary` : `.item[data-id="${CSS.escape(n.dataset.id)}"]`;
  const a = $$("#main .item, #main details[id] > summary").find(n => n.dataset.id !== skip && n.getBoundingClientRect().height > 0 && n.getBoundingClientRect().bottom > nb);
  const key = a && sel(a), top = a && a.getBoundingClientRect().top;
  draw();
  const b = key && $("#main " + key); if (b && b.getBoundingClientRect().height > 0) window.scrollBy(0, b.getBoundingClientRect().top - top);
}
// the Hidden line's count, after a thumbs up took a place out of it while it stays open there
function paintHidCount() {
  const f = $("#hidden"), n = f && $("summary .n", f); if (!n) return;
  n.textContent = "· " + sorted(groups().hid[f.dataset.tab]).length;
}

/* the contact step on an approved place */
// how the message names the place: the street address (with the unit on StreetEasy, Openigloo, Nooklyn and Zumper), else what and where it is
function placeName(l) {
  const a = String(l.address || "").replace(/\s+near\s.*$/i, "").replace(/\s+/g, " ").trim();
  if (["streeteasy", "openigloo", "nooklyn", "zumper"].includes(l.source) && a) { const u = String(l.unit || "").replace(/^(apt\.?|apartment|unit|#)\s*/i, "").trim(); return u ? `${a} #${u}` : a; }
  if (/^\d+[A-Za-z]?(-\d+)?\s+\S/.test(a)) return a;
  const kind = l.beds === 0 ? "studio" : l.beds ? `${+l.beds}-bedroom` : "apartment";
  return `the ${kind} in ${areaTxt(l)}${l.price ? " listed at " + money(l.price) : ""}`;
}
const fillPlace = (tpl, l) => String(tpl || "").split("{place}").join(placeName(l));
const smsNumber = p => { const n = String(p || "").replace(/[\s().-]/g, ""); return /^\+?\d{7,15}$/.test(n) ? n : null; };
const phoneTxt = n => { const m = n.match(/^\+1(\d{3})(\d{3})(\d{4})$/); return m ? `(${m[1]}) ${m[2]}-${m[3]}` : n; };
const mailAddr = e => { const s = String(e || "").trim(); return s.length <= 254 && /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/.test(s) ? s : null; };
// `?&body=` is read by the Messages apps on both iPhone and Android
const smsHref = (n, body) => `sms:${n}?&body=${encodeURIComponent(body)}`;
const mailHref = (e, subject, body) => `mailto:${encodeURIComponent(e).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, "\r\n"))}`;
function contactParts(l) {
  const b = (V.st && V.st.blurbs) || {}, c = ((V.st && V.st.contacts) || {})[l.id] || {}, phone = smsNumber(c.phone), email = mailAddr(c.email);
  const tpl = !email && phone ? b.text : b.email;   // what is shown and copied: the email, or the text when a phone is all there is
  return { b, phone, email, msg: fillPlace(tpl, l).trim(), subject: fillPlace(b.subject, l).trim(), text: fillPlace(b.text, l).trim(), mail: fillPlace(b.email, l).trim() };
}
// a long message is folded to about four lines; unfolding it holds only while that place stays open
const longMsg = (p, l) => (p.email && p.mail && p.subject ? 2 : 0) + p.msg.split("\n").reduce((n, x) => n + Math.max(1, Math.ceil(x.length / 40)), 0) > 5;
function contactHtml(l) {
  if (!remote() || !V.person || !isApproved(l)) return "";
  const st = statusOf(l), s = l.status || {}, by = s.by ? `<div class="by">${esc(STATUS_NAME[st])} · set by ${esc(personName(s.by))}, ${esc(ago(s.at))}</div>` : "";
  if (V.down) return `<div class="contact" data-contact>
    <h3>Contact</h3>
    <div class="apv" style="margin:0"><span class="stp ${st}">${STATUS_NAME[st]}</span>${s.note ? `<span>“${esc(s.note)}”</span>` : ""}</div>
    ${offNote()}${by}
  </div>`;
  const p = contactParts(l), sends = [];
  if (p.phone && p.text) sends.push(`<a class="btn" data-send href="${esc(smsHref(p.phone, p.text))}"><span>Text <span class="nw">${esc(phoneTxt(p.phone))}</span></span></a>`);
  if (p.email && p.mail) sends.push(`<a class="btn" data-send href="${esc(mailHref(p.email, p.subject, p.mail))}">Email</a>`);
  if (p.msg) sends.push(`<button class="btn" data-copymsg>${ICON.copy}<span data-label>Copy message</span></button>`);
  sends.push(`<a class="btn${sends.length ? "" : " primary"}" data-send href="${esc(l.url)}" target="_blank" rel="noopener"><span>Open on <span class="nw">${srcName(l.source)} ↗</span></span></a>`);
  if (V.msgFull && V.msgFull !== state.open) V.msgFull = null;
  const fold = p.msg && longMsg(p, l), full = fold && V.msgFull === l.id;
  return `<div class="contact" data-contact>
    <h3>Contact</h3>
    <div class="stsel" role="group" aria-label="Where this place stands">${STATUSES.map(k => `<button type="button" data-status="${k}" aria-pressed="${k === st}">${STATUS_NAME[k]}</button>`).join("")}</div>
    <div class="sends">${sends.join("")}</div>
    ${st === "approved" ? `<div class="offer">Sent it? <button type="button" class="btn sm primary" data-status="contacted">Mark as contacted</button></div>` : ""}
    ${p.msg ? `<div class="msg${fold && !full ? " clip" : ""}" id="msg-${esc(slugOf(l.id))}">${p.email && p.mail && p.subject ? `<span class="subj">${esc(p.subject)}</span>` : ""}${esc(p.msg)}</div>${fold ? `<button type="button" class="msgmore" data-msgmore aria-expanded="${!!full}" aria-controls="msg-${esc(slugOf(l.id))}">${full ? "Show less" : "Show full message"}</button>` : ""}`
      : `<p class="mut" style="margin:12px 0 0;font-size:14px">No message has been written yet.</p>`}
    <div class="cnote"><input class="inp" type="text" data-note maxlength="500" placeholder="Note: who answered, when to call back" aria-label="Note" value="${esc(s.note || "")}"><span class="saved" aria-live="polite"></span></div>
    ${by}
  </div>`;
}
// redraw the contact step and the status line in place; `saved` says so beside the note
function paintContact(l, saved) {
  const el = elOf(l.id), box = el && $("[data-contact]", el); if (!box) return;
  const h0 = box.offsetHeight, focused = document.activeElement && box.contains(document.activeElement) && document.activeElement.matches("[data-note]");
  const t = document.createElement("div"); t.innerHTML = contactHtml(l);
  const nb = t.firstElementChild; if (!nb) return;
  if (focused) $("[data-note]", nb).replaceWith(document.activeElement);   // keep what is being typed
  box.replaceWith(nb);
  const h1 = nb.offsetHeight;
  if (h0 !== h1) anim(nb, [{ height: h0 + "px", overflow: "hidden" }, { height: h1 + "px", overflow: "hidden" }], { duration: 300 });
  if (saved) { const s = $(".saved", nb); s.textContent = "Saved"; setTimeout(() => { if (s.isConnected) anim(s, [{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: "forwards" }); }, 1400); }
  paintApv(el, l);
}
function apvHtml(l) {
  const st = statusOf(l), by = [...new Set((l.votes || []).filter(v => v.vote > 0).map(v => v.voter))];
  return `<div class="apv"><span class="stp ${st}">${STATUS_NAME[st]}</span><span>Liked by ${esc(by.join(" and "))}</span></div>`;
}
function paintApv(el, l) {
  if (!el) return;
  const old = $(".head .apv", el), html = showApproved() && isApproved(l) ? apvHtml(l) : "", l2 = $(".head .l2", el);
  if (old) { if (html) old.outerHTML = html; else old.remove(); } else if (html && l2) l2.insertAdjacentHTML("afterend", html);
}
async function copyMessage(l, btn) {
  const p = contactParts(l); if (!p.msg) return;
  if (await copyText(p.msg)) flashCopied(btn, "Copy message", ICON.copy);
  else {   // no clipboard here: select the message so it can be copied by hand
    if (V.msgFull !== l.id) { V.msgFull = l.id; paintContact(l); }
    const m = $(".msg", elOf(l.id)); if (m) { const r = document.createRange(); r.selectNodeContents(m); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    toast("Select the message and copy it.");
  }
}
// the note is saved with the status when it is left or Enter is pressed
document.addEventListener("change", e => {
  const n = e.target.closest && e.target.closest("[data-note]"); if (!n) return;
  const el = n.closest("[data-id]"), l = el && byId(el.dataset.id); if (!l) return;
  if (n.value.trim() !== ((l.status && l.status.note) || "")) saveStatus(l, (l.status && l.status.status) || "approved", n.value);
});
// The address decides what is shown: on arrival, on Back and Forward, and when it is edited by hand. A place
// is found by its id, or by the id it was merged into; it opens in whichever section holds it now.
function route(initial) {
  const h = parseHash();
  finishMorph();
  const toList = () => { if (state.view === "map") { unpeek(true); if (M.drawer) { M.drawer.classList.remove("on"); M.scrim.classList.remove("on"); } } };
  if (h.open) {
    const l = resolve(h.open);
    if (!l) return lost();
    if (!keeps(l)) Object.assign(state, { beds: "any", fresh: false });   // a filter must not hide the place asked for
    if (isHid(l)) state.hidOpen[home(l)] = true;   // a hidden place opens inside its tab's unfolded Hidden line
    if (h.view === "map" && onMap(l)) {
      if (l.eval.verdict === "pass") Object.assign(state, { passed: true, minScore: Math.min(state.minScore, l.eval.score) });
      if (state.view !== "map" || initial) { unpeek(true); Object.assign(state, { view: "map", open: null, voting: null, enter: true }); window.scrollTo({ top: 0 }); }
      render();
      ensureMap().then(() => { syncMap(); if (state.view === "map" && state.open !== l.id) mapOpen(l.id, { reveal: true }); }, () => {});
      return;
    }
    // asked from the Approved tab (Back, Forward) for a place liked there that is no longer listed: open it in its fold
    const inGone = !initial && state.view === "list" && state.tab === "approved" && l.gone && showApproved() && isApproved(l);
    const tab = inGone || (doneWith(l) && ["show", "maybe"].includes(home(l))) ? "approved" : home(l) === "pass" ? "out" : home(l), el = elOf(l.id);
    if (inGone) state.goneOpen = true;
    if (home(l) === "pass") state.passOpen = true;   // a passed-over place opens inside the Passed over fold
    if (!initial && state.view === "list" && state.tab === tab && state.open === l.id && el && el.classList.contains("open")) return setAddr(addrFor(l.id));
    toList();
    Object.assign(state, { view: "list", tab, open: l.id, voting: null, enter: true });
    render();
    setAddr(addrFor(l.id));
    const now = elOf(l.id); if (now) scrollUnderNav(now.closest(".grp:not(#passsec)") || now);   // in Filtered out, keep the group's name in sight
    return;
  }
  if (h.view === "map") {
    if (state.view !== "map" || initial) { unpeek(true); Object.assign(state, { view: "map", open: null, voting: null, enter: true }); window.scrollTo({ top: 0 }); return render(); }
    return mapClose();
  }
  if (h.tab && (state.view !== "list" || state.tab !== h.tab || initial || h.pass)) {
    toList();
    Object.assign(state, { view: "list", tab: h.tab, open: null, voting: null, enter: true });
    if (h.pass) { state.passOpen = true; setAddr(ROOT + "#out"); }   // the old Passed over address
    window.scrollTo({ top: 0 });
    return render();
  }
  if (initial) return render();
  if (state.open) closeCard();
}
// a link to a place that is no longer in the feed at all: say so quietly and show the usual first view
function lost() {
  toast("That listing is no longer tracked.", true);   // said on arrival, before anything else is on screen: it stays as it was
  const view = store.get("digs.view", "list"), tab = savedTab();
  if (state.view === "map") { mapClose(); unpeek(true); }
  Object.assign(state, { view, tab: tabsShown().includes(tab) ? tab : "show", open: null, voting: null, enter: true });
  window.scrollTo({ top: 0 });
  render();
  setAddr(ROOT + "#" + (view === "map" ? "map" : state.tab));
}
addEventListener("hashchange", () => {
  if (!state.data) return;
  // a section or the map asked for while a place's address shows: go back to the site's own address first
  if (!parseHash().open && location.pathname !== ROOT) setAddr(ROOT + location.hash);
  route();
});

/* ---------- the full-size photo grows out of the one that was clicked, and goes back into it ---------- */
const lb = { imgs: [], i: 0, l: null, closing: false };
const lbOn = () => $("#lb").classList.contains("on");
const lbSource = () => { const el = lb.l && elOf(lb.l.id); return el && $(".cover", el); };
function zoomFrom(src) {
  const a = src && src.getBoundingClientRect(), b = $("#lb img").getBoundingClientRect();
  if (!a || !b.width || !a.width || a.bottom < 0 || a.top > innerHeight) return null;
  return `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${Math.max(a.width / b.width, a.height / b.height)})`;
}
function showLb() { $("#lb img").src = lb.imgs[lb.i]; $("#lb .cap").textContent = `${lb.i + 1} / ${lb.imgs.length}`; }
function openLb(imgs, i, l) {
  Object.assign(lb, { imgs, i, l: l || null, closing: false });
  const box = $("#lb"), img = $("#lb img");
  for (const n of [box, img]) n.getAnimations().forEach(a => a.cancel());
  showLb(); box.classList.add("on");
  if (STILL) return;
  anim(box, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
  img.style.visibility = "hidden";
  const go = () => { img.style.visibility = ""; const from = zoomFrom(lbSource()); if (from) anim(img, [{ transform: from }, { transform: "none" }], { duration: 400 }); };
  img.decode().then(go, go);
}
function closeLb() {
  const box = $("#lb"), img = $("#lb img"); if (!lbOn() || lb.closing) return;
  if (STILL) return box.classList.remove("on");
  lb.closing = true;
  img.getAnimations().forEach(a => a.cancel());
  const to = zoomFrom(lbSource());
  if (to) anim(img, [{ transform: "none" }, { transform: to }], { duration: 320, fill: "both" });
  const a = anim(box, [{ opacity: 1 }, { opacity: 0 }], { duration: to ? 320 : 180, fill: "both", easing: "ease-in" });
  const off = () => { box.classList.remove("on"); lb.closing = false; for (const n of [box, img]) n.getAnimations().forEach(x => x.cancel()); };
  a.finished.then(off, off);
}
function stepLb(d) {
  lb.i = (lb.i + d + lb.imgs.length) % lb.imgs.length; showLb();
  anim($("#lb img"), [{ opacity: .35, transform: `translateX(${d * 18}px)` }, { opacity: 1, transform: "none" }], { duration: 220, easing: OUT });
  if (lb.l) showPhoto(lb.l, lb.i, d);
}
$("#lb .lx").onclick = closeLb;
$("#lb .pv").onclick = e => { e.stopPropagation(); stepLb(-1); };
$("#lb .nx").onclick = e => { e.stopPropagation(); stepLb(1); };
$("#lb").onclick = e => { if (e.target.id === "lb") closeLb(); };

document.addEventListener("mouseover", e => { const c = e.target.closest && e.target.closest(".item"); state.hover = c ? c.dataset.id : null; });
document.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const at = document.activeElement, typing = /^(TEXTAREA|INPUT|SELECT)$/.test(at?.tagName || "") && at.type !== "range" && at.type !== "checkbox";
  if (lbOn()) { if (e.key === "Escape") closeLb(); if (e.key === "ArrowLeft") stepLb(-1); if (e.key === "ArrowRight") stepLb(1); return; }
  if (e.key === "Escape" && V.menu) { closeMenu(); $("#acctBtn")?.focus(); return; }
  if (e.key === "Escape" && V.panel && (!state.open || at?.closest?.("#acct"))) { if (V.renaming) { V.renaming = false; paintPanel(); } else closePanel(); return; }
  if (e.key === "Enter" && at?.matches?.("[data-note]")) { at.blur(); return; }
  if (e.key === "Escape") {
    if (state.open && state.voting) { state.voting = null; setVotes(elOf(state.open), byId(state.open)); }
    else if (state.open) closeCard();
    else if (M.peek) unpeek(true);
    return;
  }
  if (typing) return;
  const focused = at?.closest?.(".item, .row");
  if (e.key === "Enter" && focused && at === focused) return openCard(focused.dataset.id);
  if (e.key === "j" || e.key === "k") return stepCard(e.key === "j" ? 1 : -1);
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && at?.type !== "range") {
    const l = byId(state.hover || state.open || focused?.dataset.id), d = e.key === "ArrowRight" ? 1 : -1;
    if (l && gallery(l).length > 1) { e.preventDefault(); showPhoto(l, photoIdx(l) + d, d); }
  }
});
let swipe = null;
document.addEventListener("touchstart", e => { const c = e.target.closest && e.target.closest(".cover"); const g = c && c.closest(".item"); swipe = g ? { x: e.touches[0].clientX, y: e.touches[0].clientY, l: byId(g.dataset.id) } : null; }, { passive: true });
document.addEventListener("touchend", e => {
  if (!swipe || !swipe.l) return;
  const dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y, l = swipe.l; swipe = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) { const d = dx < 0 ? 1 : -1; showPhoto(l, photoIdx(l) + d, d); state.swiped = Date.now(); }
}, { passive: true });
// a swipe on a photo must not also open the place
document.addEventListener("click", e => { if (state.swiped && Date.now() - state.swiped < 400) { e.stopPropagation(); e.preventDefault(); } }, true);

if (state.view === "map") loadMapLib();
load(true).catch(err => { $("#main").innerHTML = `<div class="empty">Could not load listings: ${esc(err.message)}</div>`; });
setInterval(() => { if (!state.open && !lbOn() && !morph && document.activeElement?.type !== "range") load().catch(() => {}); }, 5 * 60 * 1000);
