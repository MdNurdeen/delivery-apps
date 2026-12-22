/* Dispatch app, for delivery companies. This file: loading, the live screen, one order, messages and the map.
   pages.js: drivers, money, More and sign-up. Every action goes through a server function that checks the caller. */
"use strict";
const VERSION = "0.7.2";
const D = window.Delivery, { esc, money, clock, day, minsFrom, toast, bindAuth, phoneTxt, plural, canMap } = window.DUI;
const $ = (id) => document.getElementById(id);
const S = { authMode: "signin", error: "", notice: "", companies: null, cid: null, company: null, tab: "live", stack: [], up: 0,
  board: null, drivers: null, links: null, balances: null, week: null, trips: null, mine: [], suggest: {}, loadError: "", busy: false, known: null, acked: {} };
const LS_CO = "delivery-dispatch-company", LS_ACK = "delivery-dispatch-acked-v1";
try { S.acked = JSON.parse(localStorage.getItem(LS_ACK) || "{}") || {}; } catch (e) {}
const wide = matchMedia("(min-width: 768px)"), laptop = matchMedia("(min-width: 1180px)");
const PATHS = { ...window.DUI.ICONS, send: '<path d="M4 12 20 4l-5 16-3.5-6.5z"/>', plus: '<path d="M12 5v14M5 12h14"/>', grip: '<path d="M5 9h14M5 15h14"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', out: '<path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4"/>', swap: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>', build: '<path d="M4 21V4h10v17M14 9h6v12M8 8h2M8 12h2M8 16h2"/>' };
const I = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n] || ""}</svg>`;
const chev = `<span class="t2 chv">${I("chev")}</span>`;
const STATUS = { new: "needs a driver", offering: "waiting for an answer", assigned: "going to restaurant", at_restaurant: "at the restaurant", picked_up: "delivering", delivered: "delivered", cancelled: "cancelled", cannot_cover: "not covered" };
const PROBLEM = { restaurant_late: "says the restaurant is late", cannot_find_address: "can't find the address", customer_not_answering: "can't reach the customer", other: "reported a problem" };

/* ---------- small helpers ---------- */
const owner = () => !!S.company && S.company.role === "owner";
const approved = () => !!S.company && S.company.status === "approved";
const tel = (p) => String(p || "").replace(/[^+0-9]/g, "");
const dollars = (v) => { const t = String(v).replace(/[$,\s]/g, ""); return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Math.round(parseFloat(t) * 100) : null; };
const num = (v) => { const t = String(v).trim(); return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? parseFloat(t) : null; };
const isToday = (t) => new Date(t).toDateString() === new Date().toDateString();
/* "7:12" today, "Thu 8:30" on another day. */
const hm = (t) => { if (!t) return ""; const d = new Date(t), h = clock(t).replace(/\s?[ap]\.?m\.?/i, ""); return isToday(t) ? h : d.toLocaleDateString([], { weekday: "short" }) + " " + h; };
const untilTxt = (t) => new Date(t).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const kmBetween = (a, b, c, d) => { if ([a, b, c, d].some((x) => x == null)) return null; const t = Math.PI / 180, h = Math.sin((c - a) * t / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin((d - b) * t / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const kms = (n) => Number(n).toFixed(1) + " km";
const allDrivers = () => S.drivers || [];
const drvOf = (id) => allDrivers().find((d) => d.id === id) || {};
const onBoard = (id) => S.board && S.board.drivers.find((d) => d.id === id);
const meId = () => { const m = S.mine.find((x) => allDrivers().some((d) => d.id === x.id)); return m ? m.id : null; };
/* First name; with a last initial when two drivers share it. */
function short(id, name) {
  if (id && id === meId()) return "You";
  const p = String(name || drvOf(id).name || "Driver").trim().split(/\s+/);
  const twin = allDrivers().some((d) => d.id !== id && d.status !== "removed" && d.name.trim().split(/\s+/)[0].toLowerCase() === p[0].toLowerCase());
  return twin && p[1] ? p[0] + " " + p[p.length - 1][0] + "." : p[0];
}
const has = (n, yes, you) => n === "You" ? you : yes;   // "Ali hasn't" / "You haven't"
const stale = (d) => !d || !d.seen_at || Date.now() - new Date(d.seen_at) > 90000;
const jobOf = (id) => S.board && S.board.jobs.find((j) => j.id === id);
const callBtn = (phone, label, cls) => phone ? `<a class="${cls}" href="tel:${esc(tel(phone))}" aria-label="Call ${esc(label)}">${I("phone")}${/btn/.test(cls) ? "Call" : ""}</a>` : "";
const err = (m) => m ? `<div class="err" role="alert">${esc(m)}</div>` : "";
const hd = (t, r) => `<header class="hd"><button class="ib bk" data-do="back" type="button" aria-label="Back">${I("left")}</button><h1 class="g ln">${esc(t)}</h1>${r || ""}<button class="ib cl" data-do="back" type="button" aria-label="Close">${I("x")}</button></header>`;
const pg = (head, body, foot) => `<div class="pg">${head}<div class="page">${body}</div>${foot ? `<div class="foot">${foot}</div>` : ""}</div>`;
const sec = (t, n, red) => `<p class="sec sp ${red ? "red" : ""}">${t}${n != null ? " · " + n : ""}</p>`;

/* ---------- loading ---------- */
async function loadCompanies() {
  try {
    S.companies = await D.rpc("my_companies");
    const saved = localStorage.getItem(LS_CO), pick = S.companies.find((c) => c.id === saved) || S.companies[0];
    S.cid = pick ? pick.id : null; S.loadError = "";
    if (S.cid) await loadCompany();
  } catch (e) { S.loadError = e.message; S.companies = null; }
}
async function loadCompany() {
  const id = S.cid, c = await D.rpc("company_get", { p_company: id }); if (id !== S.cid) return;
  S.company = c; try { localStorage.setItem(LS_CO, id); } catch (e) {}
}
const co = (extra) => Object.assign({ p_company: S.cid }, extra);
async function loadBoard() { const id = S.cid, b = await D.rpc("dispatch_board", co()); if (id !== S.cid) return; S.board = b; await loadSuggestions(); }
async function loadDrivers() { const id = S.cid, d = await D.rpc("company_drivers", co()); if (id === S.cid) S.drivers = d; }
async function loadLinks() { const id = S.cid, l = await D.rpc("company_links", co()); if (id === S.cid) S.links = l; }
async function loadMine() { try { S.mine = (await D.rpc("driver_companies")).filter((x) => x.status === "active"); } catch (e) { S.mine = S.mine || []; } }
let tick = 0;
/* What the open screen needs. Names, phones and restaurant requests are refreshed now and then on every screen. */
async function load(full) {
  if (!S.cid) return;
  const jobs = [], id = S.cid, was = approved();
  if (!approved()) { jobs.push(loadCompany()); if (full) jobs.push(loadDrivers()); }
  else {
    if (full || !S.drivers || S.tab === "drivers" || tick % 10 === 0) jobs.push(loadDrivers());
    if (full || !S.links || tick % 10 === 0) jobs.push(loadLinks());
    if (full || tick % 50 === 0) jobs.push(loadMine());
    if (full) jobs.push(loadCompany());
    if (S.tab === "money" && (full || tick % 10 === 0) && owner()) jobs.push(loadMoney());
    jobs.push(loadBoard());
  }
  const p = S.stack[S.stack.length - 1]; if (p && P[p.k].load) jobs.push(P[p.k].load(p));
  const out = await Promise.allSettled(jobs); if (id !== S.cid) return;
  const bad = out.find((x) => x.status === "rejected"); S.loadError = bad ? bad.reason.message : "";
  if (!was && approved()) return load(true);   // just approved: get the board straight away
}
async function loadSuggestions() {
  const open = groups().need.filter((x) => x.why === "none").map((x) => x.j).slice(0, 12), next = {};
  await Promise.all(open.map(async (j) => { try { next[j.id] = await D.rpc("dispatch_suggest", { p_job: j.id }); } catch (e) { next[j.id] = S.suggest[j.id] || []; } }));
  S.suggest = next; ring();
}
async function refresh(full) {
  if (!D.signedIn()) return render();
  if (S.companies === null) { await loadCompanies(); full = true; }
  await load(full); render();
}
async function run(fn, ok) {
  if (S.busy) return false; S.busy = true; let good = true;
  try { await fn(); if (ok) toast(ok); } catch (e) { toast(e.message); good = false; }
  S.busy = false; await load(); render(); return good;
}

/* ---------- sound and notifications ---------- */
let audio = null, notifyAsked = false;
function armAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch (e) {} }
function askNotify() { if (notifyAsked || !("Notification" in window) || Notification.permission !== "default" || !approved()) return; notifyAsked = true; try { Notification.requestPermission(); } catch (e) {} }
["pointerdown", "touchend", "keydown"].forEach((ev) => document.addEventListener(ev, () => { armAudio(); askNotify(); }, { passive: true }));
document.addEventListener("visibilitychange", () => { if (!document.hidden) armAudio(); });
armAudio();
function chime() {
  try {
    if (navigator.vibrate) navigator.vibrate([300, 120, 300]);
    armAudio(); if (!audio) return;
    [0, 0.18].forEach((t) => { const o = audio.createOscillator(), g = audio.createGain(), n = audio.currentTime + t;
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(0.45, n + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, n + 0.16);
      o.connect(g).connect(audio.destination); o.start(n); o.stop(n + 0.17); });
  } catch (e) {}
}
function notify(title, body) {
  if (!(document.hidden || !audio || audio.state !== "running")) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try { new Notification(title, { body, tag: "dispatch-job", icon: "icon-192.png" }); } catch (e) {}
}
/* Rings once for each new thing that needs the dispatcher. */
function ring() {
  const need = groups().need, keys = new Set(need.map((x) => x.j.id + x.why + (x.why === "wrote" ? x.j.unread : "")));
  const fresh = S.known && need.find((x) => !S.known.has(x.j.id + x.why + (x.why === "wrote" ? x.j.unread : "")) && !(x.why === "wrote" && chatOpen(x.j.id)));
  if (fresh) { chime(); if ($("listIn")) $("listIn").scrollTop = 0; const j = fresh.j, best = (S.suggest[j.id] || [])[0];
    fresh.why === "none" ? notify(`${j.order_code} needs a driver`, `${j.restaurant}${j.ready_at ? ", ready at " + hm(j.ready_at) : ""}.${best ? ` ${short(best.id, best.name)} is ${best.open_jobs ? "closest" : "free"}${best.km != null ? ", " + kms(best.km) + " away" : ""}.` : ""}`)
      : notify(`${j.order_code} · ${j.restaurant}`, whyTxt(fresh)); }
  S.known = keys;
}
const chatOpen = (id) => !document.hidden && S.stack.some((p, i) => p.k === "chat" && p.id === id && i === S.stack.length - 1);

/* ---------- the board, sorted by what needs a person ---------- */
function groups() {
  const g = { need: [], wait: [], way: [], later: [] }; if (!S.board) return g;
  const set = S.board.settings, lead = (S.company && S.company.autopilot_lead_minutes) || 20;
  S.board.jobs.forEach((j) => {
    if (!j.driver_id) {
      if (j.status === "offering" && !j.no_driver_alert) return g.wait.push(j);
      if (j.ready_at && minsFrom(j.ready_at) > Math.max(45, lead + 15)) return g.later.push(j);
      const link = (S.links || []).find((l) => l.name === j.restaurant && l.status === "connected"), auto = link && link.autopilot != null ? link.autopilot : set.autopilot;
      if (auto && !j.no_driver_alert && S.board.drivers.length) return g.wait.push(j);
      return g.need.push({ j, why: "none" });
    }
    const why = j.unread ? "wrote" : j.unseen_alert ? "unseen" : j.problem && S.acked[j.id] !== j.problem ? "problem" : "";
    why ? g.need.push({ j, why }) : g.way.push(j);
  });
  return g;
}
function whyTxt({ j, why }) {
  const n = short(j.driver_id, j.driver_name), late = Math.max(0, -minsFrom(j.created_at));
  if (why === "none") return !S.board.drivers.length ? "No drivers are on shift." : j.status === "offering" ? "Offered, no answer yet." : late >= 2 ? `No driver for ${late} min.` : "No driver yet.";
  if (why === "unseen") return `${n} ${has(n, "hasn't", "haven't")} tapped Got it yet.`;
  if (why === "wrote") return `${n} sent you ${j.unread > 1 ? j.unread + " messages" : "a message"}.`;
  return `${n} ${has(n, PROBLEM[j.problem] || "reported a problem", "reported a problem")}.`;
}
function ackProblem(id) { const j = jobOf(id); if (!j || !j.problem) return; S.acked[id] = j.problem; const keep = Object.entries(S.acked).slice(-60); S.acked = Object.fromEntries(keep); try { localStorage.setItem(LS_ACK, JSON.stringify(S.acked)); } catch (e) {} }

/* Right side of a row. Before pickup: when the food is ready. After: how far the driver still has to go. */
function when(j) {
  if (j.status === "picked_up") { const d = onBoard(j.driver_id), k = d && !stale(d) ? kmBetween(d.lat, d.lng, j.dropoff_lat, j.dropoff_lng) : null;
    return k != null ? [kms(k), "to go"] : j.distance_km ? [kms(j.distance_km), "trip"] : ["", ""]; }
  if (!j.ready_at) return ["", "no time yet"];
  return [hm(j.ready_at), minsFrom(j.ready_at) < 0 ? "ready since" : "ready"];
}
const tm = ([a, b]) => `<span class="tm"><b>${esc(a)}</b>${a ? "<br>" : ""}<span class="s t2">${esc(b)}</span></span>`;
const test = (j) => j.is_test ? ` <span class="chip n s">Test</span>` : "";
function stepTxt(j) { const q = (onBoard(j.driver_id) || { queue: [] }).queue, i = q.findIndex((x) => x.id === j.id); return j.status === "assigned" && i > 0 ? "next in line" : STATUS[j.status] || j.status; }
const jobRow = (j, sub, t) => `<button class="job ${isOpen("job", j.id) ? "sel" : ""}" data-do="job" data-id="${esc(j.id)}" type="button"><span class="g"><span class="ln"><b>${esc(j.order_code)}</b> · ${esc(j.restaurant)}${test(j)}</span><span class="s t2 ln">${esc(sub)}</span></span>${tm(t || when(j))}</button>`;
const isOpen = (k, id) => S.stack.some((p) => p.k === k && p.id === id);
const place = (j) => j.dropoff_area || j.dropoff_address || "the customer";
function needCard(x) {
  const { j, why } = x, n = short(j.driver_id, j.driver_name), id = esc(j.id), [t, l] = when(j), ph = drvOf(j.driver_id).phone, mine = j.driver_id && j.driver_id === meId();
  const head = `<button class="hd1" data-do="${why === "none" ? "choose" : "job"}" data-id="${id}" type="button"><span class="g">${why === "none"
    ? `<b class="c">${esc(j.order_code)}</b>${test(j)} <span class="s t2">· ${money(j.price_cents)}${j.distance_km ? " · " + kms(j.distance_km) : ""}</span><br><b>${esc(j.restaurant)}</b> to ${esc(place(j))}`
    : `<b class="c">${esc(j.order_code)}</b> · <b>${esc(j.restaurant)}</b>${test(j)}`}</span><span class="tm" style="text-align:right"><b>${esc(t)}</b><br><span class="s t2">${esc(l)}</span></span></button>
    <p class="s b rt why1">${esc(whyTxt(x))}</p>`;
  let acts;
  if (why === "none") { const s = (S.suggest[j.id] || [])[0], k = s && s.km != null ? " · " + kms(s.km) : "";
    acts = s ? `<button class="btn go" data-do="give" data-id="${id}" data-drv="${esc(s.id)}" data-name="${esc(short(s.id, s.name))}" type="button">${s.id === meId() ? "Take it yourself" : (S.board.settings.assign_mode === "offer" ? "Offer to " : "Give to ") + esc(short(s.id, s.name))}${k}</button><button class="btn alt" data-do="choose" data-id="${id}" type="button">Other</button>`
      : `<button class="btn go" data-do="${S.board.drivers.length ? "choose" : "tab"}" data-tab="drivers" data-id="${id}" type="button">${S.board.drivers.length ? "Choose a driver" : "See your drivers"}</button><button class="btn alt" data-do="cover" data-id="${id}" type="button">Can't cover</button>`; }
  else if (mine) acts = `<button class="btn go" data-do="todriver" type="button">${I("swap")}Open the Driver app</button>`;
  else if (why === "unseen") acts = `${ph ? `<a class="btn go" href="tel:${esc(tel(ph))}">${I("phone")}Call ${esc(n)}</a>` : `<button class="btn go" data-do="chat" data-id="${id}" type="button">${I("chat")}Message ${esc(n)}</button>`}<button class="btn alt" data-do="choose" data-id="${id}" type="button">Give to another</button>`;
  else acts = `<button class="btn go" data-do="chat" data-id="${id}" type="button">${I("chat")}${why === "wrote" ? "Reply to" : "Message"} ${esc(n)}</button>${ph ? `<a class="btn alt" data-do="called" data-id="${id}" href="tel:${esc(tel(ph))}">${I("phone")}Call</a>` : ""}`;
  return `<div class="need">${head}<div class="row" style="gap:8px">${acts}</div></div>`;
}
function liveHtml() {
  if (!S.board) return S.loadError ? err(S.loadError) + `<button class="btn mt" data-do="again" type="button">Try again</button>` : `<p class="empty">Loading…</p>`;
  const g = groups(), on = S.board.drivers.length, auto = S.board.settings.autopilot;
  const calm = (ic, cls, t, sub, big) => `<div class="calm"><span class="ok ${cls}">${I(ic)}</span><span class="g"><b class="big">${t}</b>${sub ? `<br><span class="s t2">${sub}</span>` : ""}</span></div>${big || ""}`;
  const head = g.need.length ? sec("Needs you", g.need.length, 1) + g.need.map(needCard).join("")
    : !on ? calm("users", "w", "No drivers on shift", "New orders wait here until a driver goes online in the Driver app.", `<button class="btn go" data-do="tab" data-tab="drivers" type="button">See your drivers</button>`)
    : calm("tick", "", "Nothing needs you", auto ? "Autopilot is giving out the jobs" : g.way.length ? "" : "New orders show up here");
  return `${S.loadError ? err(S.loadError) : ""}${head}
    ${g.wait.length ? sec("Finding a driver", g.wait.length) + g.wait.map((j) => jobRow(j, j.status === "offering" ? "Offered, waiting for an answer" : "Autopilot is choosing")).join("") : ""}
    ${g.way.length ? sec("On the way", g.way.length) + g.way.map((j) => jobRow(j, short(j.driver_id, j.driver_name) + " · " + stepTxt(j) + (j.seen ? "" : " · not seen yet"))).join("") : ""}
    ${g.later.length ? sec("Later", g.later.length) + g.later.map((j) => jobRow(j, "To " + place(j), [hm(j.ready_at), "ready"])).join("") : ""}`;
}
/* The way to the Driver app, only for someone who is also a driver here. */
function mineTxt() {
  const d = onBoard(meId()); if (!d) return "You're offline"; const q = d.queue[0];
  return q ? `${q.order_code} · ${q.seen ? STATUS[q.status] || "" : "new job"}` : "You're online, no job";
}
const autoBtn = () => { const on = S.board && S.board.settings.autopilot; return owner() ? `<button class="pill auto ${on ? "on" : ""}" data-do="autopilot" type="button" role="switch" aria-checked="${!!on}">Autopilot<span class="sw"></span></button>` : `<span class="pill auto">Autopilot ${on ? "on" : "off"}</span>`; };

/* ---------- the frame ---------- */
const P = {};   // pages, filled below and in pages.js: { where, form, html, after, load, leave }
const TABS = () => [["live", "map", "Live"], ["drivers", "users", "Drivers"], ...(owner() ? [["money", "money", "Money"]] : []), ["more", "menu", "More"]];
const requests = () => owner() && S.links ? S.links.filter((l) => l.offer ? l.offer.by === "restaurant" && ["connected", "requested"].includes(l.status) : l.status === "requested").length : 0;
let pageNo = 0;
const newPage = (k, a) => Object.assign({ k, n: ++pageNo }, a);
function open(k, a, swap) {
  const p = newPage(k, a);
  if (wide.matches && P[k].where === "pane" && approved()) S.stack = [];
  /* On a big screen a tap in the list or on the map opens a fresh panel instead of piling up. */
  if (wide.matches && P[k].where !== "pane" && P[k].first) S.stack = S.stack.filter((x) => P[x.k].where === "pane");
  if (P[k].where === "pane" && approved()) S.tab = "more";
  if (swap) S.stack.pop();
  S.stack.push(p); if (!swap) try { history.pushState({ n: S.stack.length }, ""); } catch (e) {}
  render(); if (P[k].load) P[k].load(p).then(render, (e) => { p.err = e.message; render(); });
}
function back() { closePop(); if (S.stack.length) S.stack.pop(); render(); }
addEventListener("popstate", () => { if ($("popRoot") && $("popRoot").innerHTML) { closePop(); try { history.pushState({ n: S.stack.length }, ""); } catch (e) {} return; } if (S.stack.length) back(); });
function setTab(t) { S.tab = t; S.stack = []; S.up = 0; focusKey = ""; render(); load(t === "money").then(render); }
function pop(html, cls) { let r = $("popRoot"); if (!r) { r = document.createElement("div"); r.id = "popRoot"; document.body.appendChild(r); } r.innerHTML = `<div class="scrim ${cls || ""}" data-do="scrim"><section class="popb" role="dialog" aria-modal="true">${html}</section></div>`; return r; }
function closePop() { const r = $("popRoot"); if (r) r.innerHTML = ""; }
const popHd = (t, sub) => `<div class="row" style="align-items:flex-start"><span class="g"><span class="t">${esc(t)}</span>${sub ? `<br><span class="s t2">${esc(sub)}</span>` : ""}</span><button class="ib f" data-do="closepop" type="button" aria-label="Close">${I("x")}</button></div>`;
const put = (el, h) => { if (el._h !== h) { el._h = h; const s = el.scrollTop; el.innerHTML = h; el.scrollTop = s; } };
/* Forms are drawn once, so a refresh never throws away what someone typed. */
function putPage(el, p) {
  if (!p) { if (el._p) leave(el._p); el._p = null; if (el.innerHTML) el.innerHTML = ""; el._h = ""; return; }
  const d = P[p.k], fresh = el._p !== p; if (!fresh && d.form && !p.redo) return;
  const h = d.html(p); if (!fresh && el._h === h) return;
  if (el._p && fresh) leave(el._p);
  const box = !fresh && el.querySelector(".page"), at = box ? box.scrollTop : 0;
  p.redo = false; el._p = p; el._h = h; el.innerHTML = h; const nb = el.querySelector(".page"); if (nb && at) nb.scrollTop = at;
  if (d.after) d.after(p, el);
}
function leave(p) { if (p.area) { p.area.destroy(); p.area = null; } }
function gate(key, html, after) { const r = $("root"); if (r._k === key && (r._g === html || /^su/.test(key))) return; dropFrame(); r._k = key; r._g = html; r.innerHTML = html; if (after) after(r); }
function dropFrame() { const r = $("root"); r.querySelectorAll("#side,#pane,#gatePage").forEach((e) => { if (e._p) leave(e._p); }); if (mapEl && mapEl.parentNode) mapEl.remove(); }
/* The company's own colour, on everything that is amber by default. Red, green and the waiting yellow keep their meaning. */
let coKey = "";
function paintCo() {
  const k = !D.signedIn() ? "" : S.adding || !S.cid ? (S.draft && S.draft.color) || "" : (S.company && S.company.color) || "", c = window.DUI.colourOf(k); if (coKey === (k || "yellow")) return; coKey = k || "yellow";
  const r = document.documentElement.style; r.setProperty("--amber", c[0]); r.setProperty("--onamber", c[1]); r.setProperty("--me", k === "green" || k === "teal" ? "#0d121b" : c[0]);   /* a free driver is already green */ if (mapReady) map.setPaintProperty("route", "line-color", dark ? c[3] : c[0]);
}
function render() {
  document.title = "Dispatch"; paintCo();
  if (!D.signedIn()) return gate("signin", signinHtml(), () => bindAuth(S, render, () => { S.companies = null; refresh(); }));
  if (S.companies === null) return gate("load", `<div class="home"><div><div class="page center" style="padding-top:38vh">${S.loadError ? `<p>${esc(S.loadError)}</p><button class="btn mt" data-do="again" type="button">Try again</button>` : `<p class="t2">Loading…</p>`}</div></div></div>`);
  if (S.adding || !S.cid) return signup();
  if (!S.company) return gate("load2", `<div class="home"><div><p class="empty" style="padding-top:38vh">Loading…</p></div></div>`);
  if (!approved()) { const p = S.stack[S.stack.length - 1]; if (!p) return gate("wait", waitHtml());
    const r = $("root"); if (r._k !== "page") { dropFrame(); r._k = "page"; r.innerHTML = `<div class="home"><div id="gatePage"></div></div>`; } return putPage($("gatePage"), p); }
  const r = $("root");
  if (r._k !== "app") { dropFrame(); r._k = "app"; r.innerHTML = `<div class="app"><nav id="nav" aria-label="Main"></nav><section id="list"><div id="own"></div><button id="grab" type="button" aria-label="Show more or less of the list"></button><div id="listHd"></div><div id="listIn"></div></section><main id="main"><div id="mapHost"></div><div id="top"></div><div id="pane"></div></main><aside id="side"></aside><aside id="right"></aside></div>`; bindGrab(); }
  const st = S.stack, last = st[st.length - 1], paneP = wide.matches && S.tab === "more" ? [...st].reverse().find((p) => P[p.k].where === "pane") || (S.root = S.root || newPage("rests")) : null;
  const sideP = last && !(wide.matches && P[last.k].where === "pane") ? last : null, g = groups();
  document.querySelector(".app").className = `app t-${S.tab} ${sideP ? "has-side" : ""} ${paneP || (wide.matches && S.tab === "money") ? "p-pane" : ""}`;
  document.body.classList.toggle("onmap", S.tab === "live" && !sideP);
  const badge = { live: g.need.length, more: requests() }, me = meId();
  if (g.need.length) document.title = `(${g.need.length}) Dispatch`;
  put($("nav"), TABS().map(([k, i, l]) => `<button class="${S.tab === k ? "on" : ""}" data-do="tab" data-tab="${k}" type="button" ${S.tab === k ? 'aria-current="page"' : ""}>${I(i)}${l}${badge[k] ? `<span class="new">${badge[k]}</span>` : ""}</button>`).join("") + (me ? `<button class="swd" data-do="todriver" type="button"><span>${I("swap")}</span>Switch to driver</button>` : ""));
  put($("own"), me ? `<button class="own" data-do="todriver" type="button"><span class="ic">${I("swap")}</span><span><b>Switch to driver</b><br><span class="t2">${esc(mineTxt())}</span></span></button>` : "");
  const heads = { live: ["Live", autoBtn().replace("pill auto", "row b s auto")], drivers: ["Drivers", addBtn()], money: ["Money", ""], more: [S.company.name, ""] }[S.tab];
  put($("listHd"), `<header class="hd"><h1 class="g ln">${esc(heads[0])}</h1>${heads[1]}</header>`);
  put($("listIn"), (S.loadError && S.tab !== "live" && S.drivers ? err(S.loadError) : "") + (S.tab === "live" ? liveHtml() : S.tab === "drivers" ? driversHtml() : S.tab === "money" ? (wide.matches ? "" : moneyHtml()) : moreHtml(paneP)));
  if (S.up > 0 && S.tab === "live" && !wide.matches) { const h = sheetAt(); if (h.hi <= h.mid + 2) S.up = 0; }   // nothing more to show
  $("list").classList.toggle("up", S.up > 0); $("list").classList.toggle("down", S.up < 0);
  const free = S.board ? S.board.drivers.filter((d) => !d.queue.length).length : 0;
  put($("top"), S.board ? `<button class="pill" data-do="tab" data-tab="drivers" type="button"><span class="dot ${free ? "on" : ""}"></span>${free} free<span class="t2" style="font-weight:500">of ${plural(S.board.drivers.length, "driver")}</span></button>${autoBtn()}` : "");
  if (S.tab === "money" && wide.matches) { putPage($("pane"), null); $("pane")._h = "m"; const s = $("pane").querySelector(".page"), at = s ? s.scrollTop : 0; $("pane").innerHTML = `<header class="hd r1"><h1>Money</h1></header><div class="page"><div class="wide1">${moneyHtml()}</div></div>`; $("pane").querySelector(".page").scrollTop = at; }
  else { if ($("pane")._h === "m") $("pane").innerHTML = ""; putPage($("pane"), paneP); const h = paneP && $("pane").querySelector(".hd"); if (h) h.classList.toggle("r1", st.filter((p) => P[p.k].where === "pane").length < 2); }
  putPage($("side"), sideP);
  put($("right"), laptop.matches && S.tab === "live" ? `<header class="hd"><h1 class="g">Drivers</h1>${addBtn()}</header><div class="page">${driversHtml()}</div>` : "");
  placeMap(sideP);
}
/* The list on the phone's Live screen. S.up: 1 pulled up, 0 as it starts, -1 pulled down to see the map.
   It can be pulled from anywhere on it, follows the finger, and is never taller than what is in it. */
function sheetAt() {
  const inn = $("listIn"), last = inn.lastElementChild, full = 26 + (last ? last.getBoundingClientRect().bottom - inn.getBoundingClientRect().top + inn.scrollTop : 0) + 16;
  const room = $("nav").getBoundingClientRect().top - 108 - $("top").getBoundingClientRect().top, mid = Math.min(full, $("list").parentNode.clientHeight * .52);
  return { lo: Math.min(mid, 88), mid, hi: Math.max(mid, Math.min(full, room)) };
}
function bindGrab() {
  const el = $("grab"), box = $("list"), inn = $("listIn"); let d = null, dragged = 0, timer = 0;
  const begin = (x, y, inside) => { d = wide.matches || S.tab !== "live" ? null : { x, y, inside, on: false, dy: 0, h: box.offsetHeight, at: sheetAt() }; };
  const move = (x, y, e) => {
    if (!d) return;
    if (!d.on) {
      const dy = y - d.y, dx = x - d.x; if (Math.abs(dy) < 3 && Math.abs(dx) < 3) return;
      const more = inn.scrollHeight > inn.clientHeight + 1;
      /* The list itself scrolls once it is pulled up, and until it is back at its top. */
      if (Math.abs(dx) > Math.abs(dy) || (d.inside && more && (dy > 0 ? inn.scrollTop > 0 : d.h >= d.at.hi - 2))) { d = null; return; }
      d.on = true; d.y = y; clearTimeout(timer); box.style.transition = "none"; box.style.maxHeight = "none";
    }
    if (e.cancelable) e.preventDefault();
    d.dy = y - d.y; const h = d.h - d.dy, { lo, hi } = d.at; box.style.height = (h > hi ? hi + (h - hi) * .2 : h < lo ? lo - (lo - h) * .2 : h) + "px";
  };
  const end = (cancel) => {
    const g = d; d = null; if (!g || !g.on) return; dragged = Date.now();
    const from = box.offsetHeight, h = g.h - g.dy, { mid } = g.at;
    if (!cancel && Math.abs(g.dy) > 24) S.up = g.dy < 0 ? (S.up < 0 && h <= mid + 24 ? 0 : 1) : (S.up > 0 && h >= mid - 24 ? 0 : -1);
    glide(from);
  };
  /* From where the finger left it to where it stays. */
  function glide(from) {
    clearTimeout(timer); box.style.cssText = "transition:none"; focusKey = ""; render(); const to = box.offsetHeight;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(to - from) < 2) { box.style.cssText = ""; return; }
    box.style.maxHeight = "none"; box.style.height = from + "px"; box.offsetHeight; box.style.transition = "height .22s ease-out"; box.style.height = to + "px"; timer = setTimeout(() => { box.style.cssText = ""; }, 240);
  }
  box.addEventListener("touchstart", (e) => { if (e.touches.length > 1) return end(true); const t = e.touches[0]; begin(t.clientX, t.clientY, inn.contains(e.target)); }, { passive: true });
  box.addEventListener("touchmove", (e) => { const t = e.touches[0]; move(t.clientX, t.clientY, e); }, { passive: false });
  box.addEventListener("touchend", () => end()); box.addEventListener("touchcancel", () => end(true));
  el.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") return; begin(e.clientX, e.clientY, false); try { el.setPointerCapture(e.pointerId); } catch (x) {} });
  el.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") move(e.clientX, e.clientY, e); }); el.addEventListener("pointerup", (e) => { if (e.pointerType === "mouse") end(); });
  el.onclick = () => { if (Date.now() - dragged < 350) return; const from = box.offsetHeight, { mid, hi } = sheetAt(); S.up = S.up ? 0 : hi > mid + 2 ? 1 : -1; glide(from); };
}

/* ---------- one order ---------- */
async function loadJob(p) { const j = await D.rpc("dispatch_job", { p_job: p.id }); p.j = j; p.err = ""; if (j.proof && j.proof.photo_url && !p.photo && !p.asked) { p.asked = true; D.photoUrl(j.proof.photo_url).then((u) => { p.photo = u; render(); }).catch(() => { p.photo = null; p.noPhoto = true; render(); }); } return j; }
const chipFor = (j) => { const st = { delivered: "g1", cancelled: "r", cannot_cover: "r", new: "r" }[j.status] || "n", t = j.status === "delivered" ? "Delivered " + hm(j.delivered_at) : (STATUS[j.status] || j.status).replace(/^./, (c) => c.toUpperCase()); return `<span class="chip ${st}">${esc(t)}</span>`; };
P.job = { where: "side", first: true, load: loadJob, html(p) {
  const j = p.j, b = jobOf(p.id), id = esc(p.id);
  if (!j) return pg(hd((b && b.order_code) || p.code || "Order"), p.err ? err(p.err) : `<p class="empty">Loading…</p>`);
  const open = !j.closed_at, n = short(j.driver_id, j.driver_name), d = drvOf(j.driver_id), mine = j.driver_id && j.driver_id === meId(), can = ["new", "offering", "assigned", "at_restaurant"].includes(j.status);
  const pay = j.driver_pay_cents != null ? j.driver_pay_cents : Math.max(0, j.price_cents - (j.cut_cents || 0)) + (j.tip_cents || 0), other = (j.messages || []).filter((m) => m.party === "restaurant" || m.party === "customer").length;
  const li = (act, t, r, cls) => `<button class="li ${cls || ""}" data-do="${act}" data-id="${id}" type="button"><span class="g">${t}</span>${r ? `<span class="s t2" style="font-weight:500">${r}</span>` : ""}${cls ? "" : chev}</button>`;
  const proof = j.proof ? `${j.proof.photo_url && !p.noPhoto ? (p.photo ? `<img class="photo" src="${esc(p.photo)}" alt="Delivery photo">` : `<div class="photo"></div>`) : p.noPhoto ? `<p class="s t2">The photo isn't available any more.</p>` : ""}
    <p style="margin:10px 0 4px"><b>${j.proof.kind === "door" ? "Left at the door" : "Handed to the customer"}</b><br><span class="s t2">${j.proof.distance_m != null ? `${j.proof.distance_m} m from the address · ` : ""}by ${esc(n)} at ${esc(hm(j.delivered_at))}</span></p>${j.proof.note ? `<p class="box s ow">${esc(j.proof.note)}</p>` : ""}` : "";
  const seen = !j.driver_id ? "" : j.closed_at ? "Drove this order" : j.driver_seen_at ? "Saw the job at " + hm(j.driver_seen_at) : "Hasn't tapped Got it yet";
  const last = (j.events || []).map((e) => eventTxt(e, j)).filter(Boolean).pop();
  const addr = [j.dropoff_address || j.dropoff_fsa, j.dropoff_unit ? "unit " + j.dropoff_unit : "", open ? (j.handoff_mode === "door" ? "leave at door" : "hand to customer") : ""].filter(Boolean).join(" · ");
  return `<div class="pg">${hd(j.order_code || "Order", chipFor(j))}<div class="slot"></div><div class="page" style="padding-top:10px">${proof}
    ${j.status === "cancelled" || j.status === "cannot_cover" ? `<p class="box" style="margin-bottom:8px">${esc(j.cancel_reason || (j.status === "cancelled" ? "This order was cancelled." : "You could not cover this order."))}</p>` : ""}
    ${j.driver_id && !proof ? `<div class="row"><span class="ini ${mine ? "me" : ""}">${mine ? "You" : esc(n[0])}</span><button class="g" data-do="driver" data-id="${esc(j.driver_id)}" type="button"><b>${esc(n)}</b><br><span class="s t2">${esc(seen)}</span></button>${mine ? "" : callBtn(d.phone, n, "ib f")}</div><div class="hr"></div>`
      : open && !j.driver_id ? `<button class="btn go" data-do="choose" data-id="${id}" type="button" style="margin-bottom:8px">Choose a driver</button>` : ""}
    <ol class="stops"><li><span class="mk">${I("store")}</span><span class="g"><b>${esc(j.pickup_name)}</b><br><span class="s t2">${esc(j.pickup_address || "")}</span></span><span class="s" style="text-align:right">${j.picked_up_at ? `<b>${esc(hm(j.picked_up_at))}</b><br><span class="t2">picked up</span>` : `<b>${esc(hm(j.ready_at) || "—")}</b><br><span class="t2">ready</span>`}</span></li>
      <li><span class="mk d">${I("pin")}</span><span class="g"><b>${esc(j.dropoff_first_name || "Customer")}</b><br><span class="s t2 ow">${esc(addr)}</span></span>${j.distance_km ? `<span class="s t2">${kms(j.distance_km)}</span>` : ""}</li></ol>
    ${j.dropoff_notes && open ? `<p class="box s ow" style="margin-top:6px">${esc(j.dropoff_notes)}</p>` : ""}
    ${j.eta_pickup_at && !j.picked_up_at && open ? `<p class="s t2" style="margin-top:6px">You told the restaurant: pickup about ${esc(hm(j.eta_pickup_at))}.</p>` : ""}
    <div class="box four"><span><b>${money(j.price_cents)}</b><br><span class="s t2">Price</span></span><span><b>${money(j.tip_cents)}</b><br><span class="s t2">Tip</span></span>${owner() ? `<span><b>${money(j.cut_cents)}</b><br><span class="s t2">You keep</span></span><span><b>${money(pay)}</b><br><span class="s t2">${j.driver_id ? (mine ? "You get" : esc(n) + " gets") : "Driver gets"}</span></span>` : ""}</div>
    <div class="acts">${open && j.driver_id && can ? li("choose", "Give to another driver") : ""}${open && !j.picked_up_at ? li("ptime", "Change pickup time") : ""}${open && ["offering", "assigned", "at_restaurant"].includes(j.status) ? li("takeback", "Take it back") : ""}
      ${li("timeline", "Timeline", last ? esc(last.t) : "")}${other ? li("others", "Restaurant and customer chats", other) : ""}${!open && (j.messages || []).some((m) => (m.party || "dispatch") === "dispatch") ? li("chat", "Messages") : ""}${open && can ? li("cover", "We can't cover this one", "", "rt") : ""}</div></div>
    ${open && (j.driver_id || j.pickup_phone) ? `<div class="foot"><div class="row" style="gap:10px">${j.pickup_phone ? `<a class="${j.driver_id && !mine ? "sq" : "btn"}" href="tel:${esc(tel(j.pickup_phone))}" aria-label="Call ${esc(j.pickup_name)}">${I("store")}${j.driver_id && !mine ? "<small>Call</small>" : "Call the restaurant"}</a>` : ""}${j.driver_id && !mine ? `<button class="btn go" data-do="chat" data-id="${id}" type="button">${I("chat")}Message ${esc(n)}${b && b.unread ? `<span class="new">${b.unread}</span>` : ""}</button>` : ""}</div></div>` : ""}</div>`;
} };
/* Plain words for the server's log. */
function eventTxt(e, j) {
  const x = e.detail || {}, n = x.driver_id ? short(x.driver_id) : short(j.driver_id, j.driver_name), by = String(e.actor || "");
  const who = by.startsWith("autopilot") ? "By autopilot" : by.startsWith("dispatch") ? "By dispatch" : "";
  const mk = (t, s, end) => ({ at: e.at, t, s: s || "", end });
  if (e.event === "created") return mk("Order came in", j.pickup_name);
  if (e.event === "status") return { offering: mk("Offered to a driver", who), assigned: mk(n === "You" ? "You got the job" : "Given to " + n, who), at_restaurant: mk(`${n} arrived at the restaurant`), picked_up: mk("Food picked up", j.ready_at ? "Ready since " + hm(j.ready_at) : ""),
    delivered: mk("Delivered", j.proof ? (j.proof.kind === "door" ? "Left at the door" : "Handed to the customer") : "", true), cancelled: mk("Cancelled", j.cancel_reason, true), cannot_cover: mk("Not covered", j.cancel_reason, true),
    new: mk(by.startsWith("driver") ? "The driver handed it back" : "Waiting for a driver again", who) }[x.to] || null;
  if (e.event === "eta") return mk("Pickup time changed", x.eta_pickup_at ? "To " + hm(x.eta_pickup_at) : "");
  if (e.event === "problem") return mk(`${n} ${has(n, PROBLEM[x.problem] || "reported a problem", "reported a problem")}`);
  if (e.event === "moved_company") return mk("Came from another company", x.reason);
  if (/no_driver/.test(e.event)) return mk("No driver yet, you were warned");
  return mk(e.event.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));
}
P.timeline = { where: "side", load: loadJob, html(p) {
  const j = p.j; if (!j) return pg(hd("Timeline"), p.err ? err(p.err) : `<p class="empty">Loading…</p>`);
  const l = (j.events || []).map((e) => eventTxt(e, j)).filter(Boolean); if (j.driver_seen_at && j.driver_id) l.push({ at: j.driver_seen_at, t: `${short(j.driver_id, j.driver_name)} tapped Got it`, s: "" });
  l.sort((a, b) => new Date(a.at) - new Date(b.at));
  return pg(hd(j.order_code + " timeline"), `<ol class="tline">${l.map((e) => `<li class="${e.end ? "end" : ""}"><span class="s t2 tt">${esc(clock(e.at).replace(/\s?[ap]\.?m\.?/i, ""))}</span><span class="dt"></span><span class="g"><b>${esc(e.t)}</b>${e.s ? `<br><span class="s t2">${esc(e.s)}</span>` : ""}</span></li>`).join("")}</ol>`);
} };

/* ---------- messages ---------- */
const bubbles = (l) => { let d = ""; return l.map((m) => { const dd = isToday(m.at) ? "Today" : day(m.at), me = m.sender === "dispatch", h = dd !== d ? `<p class="when center">${esc(dd)}</p>` : ""; d = dd;
  return `${h}<div class="msg ${me ? "me" : ""}">${esc(m.body)}</div><p class="when ${me ? "me" : ""}">${me ? "You" : esc(m.name || m.sender)} · ${esc(clock(m.at).replace(/\s?[ap]\.?m\.?/i, ""))}${me && m.read ? " · Seen" : ""}</p>`; }).join(""); };
P.chat = { where: "side", form: true, async load(p) {
    const j = await loadJob(p), box = $("msgs"), l = (j.messages || []).filter((m) => (m.party || "dispatch") === "dispatch");
    if (S.stack[S.stack.length - 1] !== p) return;
    const live = !j.closed_at && j.driver_id; if (p.live !== !!live || !p.drawn) { const v = $("msgIn") ? $("msgIn").value : ""; p.live = !!live; p.drawn = true; p.redo = true; render(); if ($("msgIn") && v) $("msgIn").value = v; }
    const el = $("msgs"), h = bubbles(l) || `<p class="empty">No messages yet.</p>`; if (el && el._h !== h) { el._h = h; el.innerHTML = h; const s = el.parentNode; s.scrollTop = s.scrollHeight; }
    if (!document.hidden && l.some((m) => m.sender === "driver" && !m.read)) { D.rpc("dispatch_chat_seen", { p_job: p.id }).catch(() => {}); const b = jobOf(p.id); if (b) b.unread = 0; }
  }, html(p) {
    const j = p.j || {}, b = jobOf(p.id) || {}, n = short(j.driver_id || b.driver_id, j.driver_name || b.driver_name), ph = drvOf(j.driver_id || b.driver_id).phone;
    return `<div class="pg">${hd(n, callBtn(ph, n, "ib"))}<button class="strip" data-do="jobfrom" data-id="${esc(p.id)}" type="button"><span class="g"><span class="ln"><b>${esc(j.order_code || b.order_code || "")}</b> · ${esc(j.pickup_name || b.restaurant || "")}</span><span class="s t2 ln">To ${esc(j.dropoff_address || b.dropoff_address || place(b))}</span></span>${chev}</button>
      <div class="page"><div id="msgs" aria-live="polite">${p.err ? err(p.err) : `<p class="empty">Loading…</p>`}</div></div>
      ${p.live ? `<div class="foot"><div class="qr">${["On it", "Calling you now", "Wait there"].map((t) => `<button data-do="quick" type="button">${t}</button>`).join("")}</div><form id="msgForm" class="row" style="gap:8px"><input class="in g" id="msgIn" maxlength="1000" placeholder="Message ${esc(n)}" aria-label="Message ${esc(n)}" autocomplete="off" enterkeyhint="send"><button class="sq sendb" type="submit" aria-label="Send">${I("send")}</button></form></div>` : ""}</div>`;
  }, after(p, el) { const f = el.querySelector("#msgForm"); if (f) f.onsubmit = (e) => { e.preventDefault(); sendMsg(p, $("msgIn").value); }; if (p.j) p.load2 = P.chat.load(p).catch(() => {}); } };
async function sendMsg(p, text) {
  text = text.trim(); if (!text || p.sending) return; p.sending = true;
  try { await D.rpc("job_message", { p_job: p.id, p_body: text }); if ($("msgIn") && $("msgIn").value.trim() === text) $("msgIn").value = ""; ackProblem(p.id); await P.chat.load(p); } catch (e) { toast(e.message); }
  p.sending = false;
}
P.others = { where: "side", load: loadJob, html(p) { const j = p.j; if (!j) return pg(hd("Chats"), `<p class="empty">Loading…</p>`);
  return pg(hd("Chats with the driver"), `<p class="s t2">You can read these, not write in them.</p>` + [["restaurant", j.pickup_name], ["customer", j.dropoff_first_name || "Customer"]].map(([k, t]) => { const l = (j.messages || []).filter((m) => m.party === k); return l.length ? `<h2>${esc(t)}</h2>${l.map((m) => `<div class="msg ${m.sender === "driver" ? "me" : ""}">${esc(m.body)}</div><p class="when ${m.sender === "driver" ? "me" : ""}">${esc(m.name || m.sender)} · ${esc(hm(m.at))}</p>`).join("")}` : ""; }).join("")); } };
setInterval(() => { const p = S.stack[S.stack.length - 1]; if (p && p.k === "chat" && !document.hidden && D.signedIn()) P.chat.load(p).catch(() => {}); }, 4000);

/* ---------- pop-ups for an order ---------- */
async function choose(id) {
  const j = jobOf(id) || (S.stack.find((p) => p.j && p.id === id) || {}).j || {}; let list;
  try { list = await D.rpc("dispatch_suggest", { p_job: id }); } catch (e) { return toast(e.message); }
  list = list.filter((d) => d.id !== j.driver_id);
  const offer = S.board.settings.assign_mode === "offer", shop = j.restaurant || j.pickup_name || "the restaurant";
  const row = (d) => { const b = onBoard(d.id), q = b && b.queue[0], n = short(d.id, d.name), free = !d.open_jobs;
    return `<button class="who" data-do="give" data-id="${esc(id)}" data-drv="${esc(d.id)}" data-name="${esc(n)}" type="button"><span class="ini ${n === "You" ? "me" : free ? "free" : ""}">${n === "You" ? "You" : esc(n[0])}</span><span class="g"><b>${esc(n)}</b><br><span class="s ${free ? "b gt" : "t2"}">${free ? "Free now" : plural(d.open_jobs, "job") + (q ? " · " + STATUS[q.status] : "")}</span></span>${d.km != null ? `<span class="t2">${kms(d.km)}</span>` : ""}</button>`; };
  const f = list[0], fn = f && short(f.id, f.name);
  pop(`${popHd(`Who takes ${j.order_code || "this order"}?`, `${shop} to ${j.dropoff_area || j.dropoff_fsa || j.dropoff_address || "the customer"}${j.ready_at ? " · ready " + hm(j.ready_at) : ""}`)}
    <div style="margin-top:8px">${list.map(row).join("") || `<p class="empty">${S.board.drivers.length ? "No other driver can take it right now." : "No drivers are on shift."}</p>`}</div>
    ${f ? `<button class="btn go" data-do="give" data-id="${esc(id)}" data-drv="${esc(f.id)}" data-name="${esc(fn)}" type="button" style="margin-top:8px">${fn === "You" ? "Take it yourself" : (offer ? "Offer to " : "Give to ") + esc(fn)}</button>` : ""}
    <button class="btn plain rt" data-do="cover" data-id="${esc(id)}" type="button" style="margin-top:8px">We can't cover this one</button>`);
}
function ptime(id) {
  const j = (S.stack.find((p) => p.j && p.id === id) || {}).j || jobOf(id) || {}, base = Math.max(Date.now(), new Date(j.eta_pickup_at || j.ready_at || Date.now()).getTime()); let add = 15;
  const at = () => new Date(base + add * 60000);
  const r = pop(`${popHd("Pickup time for " + (j.order_code || ""), (j.pickup_name || j.restaurant || "The restaurant") + " sees the new time right away.")}
    <div class="box row" style="margin:14px 0 12px"><span class="g"><span class="s t2">Now</span><br><b style="font-size:20px">${esc(hm(j.eta_pickup_at || j.ready_at) || "Not set")}</b></span><span class="t2">${I("chev")}</span><span class="g" style="text-align:right"><span class="s t2">New</span><br><b style="font-size:20px" id="ptNew"></b></span></div>
    <div class="rad r4">${[10, 15, 20, 30].map((m) => `<button data-add="${m}" type="button">+${m} min</button>`).join("")}</div>
    <label class="fl"><span>Note for the restaurant (optional)</span><input class="in" id="ptNote" maxlength="200" placeholder="Add a note"></label><div id="ptErr"></div><button class="btn go mt" id="ptGo" type="button"></button>`);
  const draw = () => { $("ptNew").textContent = hm(at()); $("ptGo").textContent = "Change to " + hm(at()); r.querySelectorAll("[data-add]").forEach((b) => b.classList.toggle("on", +b.dataset.add === add)); };
  r.querySelectorAll("[data-add]").forEach((b) => b.onclick = () => { add = +b.dataset.add; draw(); }); draw();
  $("ptGo").onclick = async () => { const t = at(); $("ptGo").disabled = true;
    try { await D.rpc("dispatch_update_time", { p_job: id, p_eta_pickup: t.toISOString(), p_note: $("ptNote").value.trim() || null }); closePop(); toast("Pickup is now " + hm(t) + "."); refresh(); } catch (e) { $("ptErr").innerHTML = err(e.message); $("ptGo").disabled = false; } };
}
function cover(id) {
  const j = jobOf(id) || {}, R = ["No drivers free", "Too far away", "We're closing soon", "Something else"]; let k = 0;
  const r = pop(`${popHd(`Can't cover ${j.order_code || "this order"}?`, `${j.restaurant || "The restaurant"} is told right away. If they work with another delivery company, the order goes there.`)}
    <p class="s b" style="margin:15px 0 7px">Why?</p><div class="why">${R.map((t, i) => `<button data-r="${i}" type="button"><span class="rd"></span>${t}</button>`).join("")}</div><input class="in" id="cvIn" maxlength="200" placeholder="Write the reason" aria-label="Reason" style="margin-top:8px" hidden><div id="cvErr"></div>
    <button class="btn bad mt" id="cvGo" type="button">Tell the restaurant</button><button class="btn plain" data-do="closepop" type="button" style="margin-top:8px">Keep the job</button>`);
  const draw = () => { r.querySelectorAll("[data-r]").forEach((b) => b.classList.toggle("on", +b.dataset.r === k)); $("cvIn").hidden = k !== 3; };
  r.querySelectorAll("[data-r]").forEach((b) => b.onclick = () => { k = +b.dataset.r; draw(); if (k === 3) $("cvIn").focus(); }); draw();
  $("cvGo").onclick = () => { const v = k === 3 ? $("cvIn").value.trim() : R[k]; if (v.length < 3) { $("cvErr").innerHTML = err("Write a short reason."); return; }
    closePop(); S.stack = S.stack.filter((p) => p.id !== id); run(() => D.rpc("dispatch_cannot_cover", { p_job: id, p_reason: v }), "The restaurant has been told."); };
}

/* ---------- the map: one map, moved to where it is needed ---------- */
let map = null, mapEl = null, mapReady = false, focusKey = "", route = null; const pins = new Map();
const dark = matchMedia("(prefers-color-scheme: dark)").matches;
/* Quieter map: no business dots, and the same night colours as the Driver app. */
function calmMap(m) {
  m.getStyle().layers.forEach((l) => {
    if (/poi/i.test(l.id)) m.setLayoutProperty(l.id, "visibility", "none");
    if (!dark) return; const set = (k, v) => { try { m.setPaintProperty(l.id, k, v); } catch (e) {} };
    if (l.type === "background") set("background-color", "#121722"); else if (l.type === "fill") set("fill-color", /water/.test(l.id) ? "#1b2b42" : "#171d29");
    else if (l.type === "line" && /highway|road|motorway|street/i.test(l.id)) set("line-color", /casing/.test(l.id) ? "#121722" : "#3a4558"); else if (l.type === "symbol") { set("text-color", "#9aa5b8"); set("text-halo-color", "#121722"); }
  });
}
function makeMap() {
  mapEl = document.createElement("div"); mapEl.id = "mapEl";
  if (!canMap()) { mapEl.innerHTML = `<p class="nomap">The map can't show on this device. Everything else still works.</p>`; return; }
  try { map = new maplibregl.Map({ container: mapEl, style: "https://tiles.openfreemap.org/styles/" + (dark ? "dark" : "positron"), center: [-63.6, 44.68], zoom: 11, attributionControl: false, fadeDuration: 0 }); mapEl.insertAdjacentHTML("beforeend", `<span class="credit">© OpenStreetMap · OpenFreeMap</span>`); }
  catch (e) { map = null; mapEl.innerHTML = `<p class="nomap">The map can't show on this device. Everything else still works.</p>`; return; }
  map.on("load", () => { mapReady = true; calmMap(map);
    map.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } }); map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": window.DUI.colourOf(S.company && S.company.color)[dark ? 3 : 0], "line-width": 4 } });
    map.resize(); focusKey = ""; drawMap(); });
  map.on("zoomend", spread); if (window.ResizeObserver) new ResizeObserver(() => { if (mapEl.isConnected) map.resize(); }).observe(mapEl);
}
const shownJob = () => { const p = [...S.stack].reverse().find((x) => x.k === "job"); return p && S.stack[S.stack.length - 1].k !== "driver" ? p.j : null; };
function placeMap() {
  const slot = !wide.matches && $("side").querySelector(".slot"), host = slot || $("mapHost"); if (!mapEl) makeMap();
  if (mapEl.parentNode !== host) { host.appendChild(mapEl); focusKey = ""; if (map) map.resize(); }
  const list = $("list"); document.documentElement.style.setProperty("--mapb", !wide.matches && !slot && S.tab === "live" ? list.offsetHeight + $("nav").offsetHeight + "px" : "0px"); drawMap();
}
function pin(key, lng, lat, cls, html, label, act) {
  if (lng == null || lat == null) return; let m = pins.get(key);
  if (!m) { const e = document.createElement("div"); e.setAttribute("role", "button"); e.tabIndex = 0; m = { e, mk: new maplibregl.Marker({ element: e }).setLngLat([lng, lat]).addTo(map) }; pins.set(key, m); e.onkeydown = (x) => { if (x.key === "Enter") m.act(); }; e.onclick = (x) => { x.stopPropagation(); m.act(); }; }
  m.act = act || (() => {}); m.at = [lng, lat]; m.used = true; m.mk.setLngLat([lng, lat]); m.e.setAttribute("aria-label", label);
  const c = [...m.e.classList].filter((x) => x.startsWith("maplibregl")).join(" ") + " " + cls; if (m.e.className !== c) m.e.className = c; if (m.e._h !== html) { m.e._h = html; m.e.innerHTML = html; }
}
/* Names that sit on top of each other are moved apart. */
function spread() { if (!map) return; const put = []; [...pins.entries()].filter(([k]) => k[0] === "d").sort().forEach(([, m]) => { const p = map.project(m.at), w = (m.e.offsetWidth || 50) / 2; let dy = 0; while (put.some((o) => Math.abs(o.x - p.x) < o.w + w + 2 && Math.abs(o.y - p.y - dy) < 34) && dy < 170) dy += 34; put.push({ x: p.x, y: p.y + dy, w }); m.mk.setOffset([0, dy]); }); }
function drawMap() {
  if (!map || !mapReady || !S.board) return; const j = shownJob(), b = [], me = meId(), top = S.stack[S.stack.length - 1], pick = top && top.k === "driver" ? top.id : null; pins.forEach((m) => m.used = false);
  const hot = new Set(groups().need.filter((x) => x.why !== "none").map((x) => x.j.driver_id));
  S.board.drivers.forEach((d) => { if (j && !wide.matches && d.id !== j.driver_id) return; if (j && j.closed_at) return; const n = short(d.id, d.name), c = d.id === pick ? "pick" : hot.has(d.id) ? "hot" : d.id === me ? "me" : d.queue.length ? "" : "free";
    pin("d" + d.id, d.lng, d.lat, `dm ${c} ${stale(d) ? "old" : ""}`, esc(n), n + (d.queue.length ? ", " + plural(d.queue.length, "job") : ", free"), () => open("driver", { id: d.id }));
    if (d.lat != null && (!j || d.id === j.driver_id) && (!pick || pick === d.id)) b.push([d.lng, d.lat]); });
  if (j) { if (!j.closed_at || j.pickup_lat != null) pin("s" + j.id, j.pickup_lng, j.pickup_lat, "pin", I("store"), j.pickup_name); pin("c" + j.id, j.dropoff_lng, j.dropoff_lat, "pin d", I("pin"), "Customer"); if (j.pickup_lat != null) b.push([j.pickup_lng, j.pickup_lat]); if (j.dropoff_lat != null) b.push([j.dropoff_lng, j.dropoff_lat]); }
  else groups().need.filter((x) => x.why === "none").forEach(({ j: x }) => { pin("s" + x.id, x.pickup_lng, x.pickup_lat, "pin hot", I("store"), x.order_code + " " + x.restaurant, () => choose(x.id)); if (x.pickup_lat != null && !pick) b.push([x.pickup_lng, x.pickup_lat]); });
  if (pick) (onBoard(pick) || { queue: [] }).queue.forEach((q) => { const x = jobOf(q.id); if (!x) return; const go = x.status === "picked_up", ln = go ? x.dropoff_lng : x.pickup_lng, la = go ? x.dropoff_lat : x.pickup_lat; pin("s" + x.id, ln, la, go ? "pin d" : "pin", I(go ? "pin" : "store"), x.order_code, () => open("job", { id: x.id })); if (la != null) b.push([ln, la]); });
  pins.forEach((m, k) => { if (!m.used) { m.mk.remove(); pins.delete(k); } });
  drawRoute(j); spread();
  if (j && route && route.key.startsWith(j.id) && route.box) b.push(...route.box);   // the whole road, not only its two ends
  if (Math.abs(map.getCanvas().clientWidth - mapEl.clientWidth) > 1 || Math.abs(map.getCanvas().clientHeight - mapEl.clientHeight) > 1) { map.resize(); focusKey = ""; }
  const key = [j ? j.id : pick || "all", wide.matches, S.tab, b.length && !j && !pick ? "x" : b.length].join(); if (key === focusKey || !b.length) return; focusKey = key;
  const bb = new maplibregl.LngLatBounds(); b.forEach((c) => bb.extend(c)); const slot = !wide.matches && j, side = wide.matches && !laptop.matches && S.stack.length;
  const h = mapEl.clientHeight, low = wide.matches || slot ? 60 : Math.min($("list").offsetHeight + 100, h * .66);
  map.fitBounds(bb, { padding: slot ? { top: 36, bottom: 40, left: 44, right: 44 } : { top: Math.min(90, h * .2), bottom: low, left: 50, right: side ? Math.min(440, mapEl.clientWidth * .6) : 50 }, maxZoom: 14, duration: 0 });
}
/* The road between restaurant and customer, from the same route service as the Driver app. The real track once it is delivered. */
function drawRoute(j) {
  const src = map.getSource("route"); if (!src) return; const set = (c) => src.setData({ type: "FeatureCollection", features: c && c.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: c } }] : [] });
  const key = j ? j.id + (j.closed_at ? "x" : "") : ""; if (route && route.key === key) return; route = { key }; set(null); if (!j) return;
  if (j.closed_at) return set(j.track); if ([j.pickup_lat, j.dropoff_lat].some((x) => x == null)) return;
  fetch(`https://router.project-osrm.org/route/v1/driving/${j.pickup_lng},${j.pickup_lat};${j.dropoff_lng},${j.dropoff_lat}?overview=full&geometries=geojson`).then((r) => r.json()).then((o) => { if (route.key !== key) return; const c = o.routes[0].geometry.coordinates; set(c); const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]); route.box = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]; drawMap(); }).catch(() => {});
}

/* ---------- taps ---------- */
function toDriver() { try { D.shareSession("driver"); } catch (e) {} location.href = "../driver/"; }
const ACT = {
  back, closepop: closePop, scrim: (el, e) => { if (e.target === el) closePop(); }, tab: (el) => setTab(el.dataset.tab), again: () => refresh(true), todriver: toDriver,
  job: (el) => open("job", { id: el.dataset.id, code: el.dataset.code }), jobfrom: (el) => { const i = S.stack.findIndex((p) => p.k === "job" && p.id === el.dataset.id); if (i >= 0) { S.stack.length = i + 1; render(); } else open("job", { id: el.dataset.id }); },
  chat: (el) => open("chat", { id: el.dataset.id }), timeline: (el) => open("timeline", { id: el.dataset.id, j: pageJob(el.dataset.id) }), others: (el) => open("others", { id: el.dataset.id, j: pageJob(el.dataset.id) }), driver: (el) => open("driver", { id: el.dataset.id }),
  quick: (el) => { const p = S.stack[S.stack.length - 1]; sendMsg(p, el.textContent); }, called: (el) => { setTimeout(() => { ackProblem(el.dataset.id); render(); }, 800); return true; },
  choose: (el) => choose(el.dataset.id), cover: (el) => cover(el.dataset.id), ptime: (el) => ptime(el.dataset.id),
  give: (el) => { const { id, drv, name } = el.dataset, offer = S.board.settings.assign_mode === "offer"; closePop(); run(() => D.rpc("dispatch_give", { p_job: id, p_driver: drv }), `${(jobOf(id) || {}).order_code || "Order"} ${offer ? "offered" : "given"} to ${name === "You" ? "you" : name}.`); },
  takeback: (el) => run(() => D.rpc("dispatch_take_back", { p_job: el.dataset.id }), "Taken back. It needs a driver again."),
  autopilot: () => { const on = !S.board.settings.autopilot; S.board.settings.autopilot = on; render(); run(() => D.rpc("company_update", co({ p: { autopilot: on } })), on ? "Autopilot is on. It gives out the jobs." : "Autopilot is off. You give out the jobs."); },
};
const pageJob = (id) => (S.stack.find((p) => p.id === id && p.j) || {}).j;
document.addEventListener("click", (e) => { const el = e.target.closest && e.target.closest("[data-do]"); if (!el || el.disabled) return; const f = ACT[el.dataset.do]; if (f) f(el, e); });
document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if ($("popRoot") && $("popRoot").innerHTML) closePop(); else if (S.stack.length && approved()) back(); });
[wide, laptop].forEach((m) => m.addEventListener("change", () => { focusKey = ""; S.root = null; if (D.signedIn() && S.company) render(); }));
