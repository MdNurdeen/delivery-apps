/* Dispatch app — for delivery companies.
   Board (needs a driver / drivers on shift / map), drivers and invite codes,
   restaurant requests, money, settings and service areas.
   Every action goes through a server function that checks the caller. */
"use strict";
const VERSION = "0.6.2";
const D = window.Delivery, { esc, money, clock, day, minsFrom, icon, toast, sheet, closeSheet, sheetOpen, authHtml, bindAuth, phoneTxt, plural } = window.DUI;
const $ = (id) => document.getElementById(id);
const S = { authMode: "signin", error: "", notice: "", companies: null, cid: null, company: null, view: "board",
  board: null, drivers: null, links: null, balances: null, loadError: "", busy: false, suggest: {}, seenJobs: null };
const LS_CO = "delivery-dispatch-company";
const STATUS = { new: "Needs a driver", offering: "Offered, waiting for an answer", assigned: "Going to the restaurant",
  at_restaurant: "At the restaurant", picked_up: "Delivering", delivered: "Delivered", cancelled: "Cancelled", cannot_cover: "Could not cover" };
/* All drivers deliver by car. */
const owner = () => S.company && S.company.role === "owner";
const approved = () => S.company && S.company.status === "approved";
const tel = (p) => String(p || "").replace(/[^+0-9]/g, "");
const dollars = (v) => { const n = parseFloat(String(v).replace(/[$,\s]/g, "")); return isFinite(n) ? Math.round(n * 100) : null; };
const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : null; };
const ago = (t) => { if (!t) return "never"; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : clock(t); };

/* ---------- loading ---------- */
async function loadCompanies() {
  try {
    S.companies = await D.rpc("my_companies");
    const saved = localStorage.getItem(LS_CO);
    const pick = S.companies.find((c) => c.id === saved) || S.companies[0];
    S.cid = pick ? pick.id : null; S.loadError = "";
    if (S.cid) await loadCompany();
  } catch (e) { S.loadError = e.message; }
}
async function loadCompany() {
  S.company = await D.rpc("company_get", { p_company: S.cid });
  try { localStorage.setItem(LS_CO, S.cid); } catch (e) {}
}
async function loadView() {
  if (!S.cid) return;
  try {
    if (S.view === "board" && approved()) { S.board = await D.rpc("dispatch_board", { p_company: S.cid }); await loadSuggestions(); }
    if (S.view === "drivers") S.drivers = await D.rpc("company_drivers", { p_company: S.cid });
    if (S.view === "restaurants") S.links = await D.rpc("company_links", { p_company: S.cid });
    if (S.view === "money" && owner()) S.balances = await D.rpc("money_balances", { p_company: S.cid });
    if (S.view === "settings" || S.view === "areas") await loadCompany();
    S.loadError = "";
  } catch (e) { S.loadError = e.message; }
}
async function loadSuggestions() {
  const open = (S.board.jobs || []).filter((j) => !j.driver_id && j.status === "new").slice(0, 12);
  const next = {};
  await Promise.all(open.map(async (j) => { try { next[j.id] = await D.rpc("dispatch_suggest", { p_job: j.id }); } catch (e) { next[j.id] = []; } }));
  S.suggest = next;
  // a short sound when a new job needs a driver
  const ids = new Set(open.map((j) => j.id));
  if (S.seenJobs && [...ids].some((id) => !S.seenJobs.has(id))) { chime(); notifyJob("New delivery job on the board."); }
  S.seenJobs = ids;
  // and when a driver writes
  const talk = S.board.jobs.reduce((n, j) => n + (j.unread || 0), 0);
  if (S.talk != null && talk > S.talk) { chime(); const j = S.board.jobs.find((x) => x.unread); notifyJob(`${(j && j.driver_name) || "A driver"} sent a message.`); }
  S.talk = talk;
}
const talkBadge = (j) => j.unread ? ` <span class="badge red">${j.unread} new message${j.unread > 1 ? "s" : ""}</span>` : "";
let audio = null;
function armAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch (e) {} }
["pointerdown", "touchend", "keydown"].forEach((ev) => document.addEventListener(ev, () => { armAudio(); askNotify(); }, { passive: true }));
/* Phones and browsers allow sound only after a tap; ask for one while the board is open and sound is blocked. */
/* No sound bar: the first tap anywhere turns sound on. If it is still locked (or the app is in the background), a phone notification rings instead. */
function soundGate() { const b = document.getElementById("soundGate"); if (b) b.remove(); }
let notifyAsked = false;
function askNotify() {
  if (notifyAsked || !("Notification" in window) || Notification.permission !== "default" || !D.signedIn()) return;
  notifyAsked = true; try { Notification.requestPermission(); } catch (e) {}
}
function notifyJob(line) {
  if (!(document.hidden || !audio || audio.state !== "running")) return;
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try { new Notification("Dispatch", { body: line, tag: "dispatch-job", icon: "icon-192.png" }); } catch (e) {}
}
/* Try sound straight away: installed apps and browsers that know this site allow it without a tap.
   Otherwise the first tap anywhere turns it on quietly; the bar only shows if no tap comes within a few seconds. */
armAudio();
var gateReady = false; setTimeout(() => { gateReady = true; soundGate(); }, 6000);
setInterval(soundGate, 2000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) armAudio(); setTimeout(soundGate, 300); });
function chime() {
  try {
    if (navigator.vibrate) navigator.vibrate([300, 120, 300]);
    armAudio(); if (!audio) return;
    [0, 0.18].forEach((t) => { const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.0001, audio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.45, audio.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t + 0.16);
      o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.17); });
  } catch (e) {}
}
async function refresh() { if (!D.signedIn()) return render(); if (S.companies === null) await loadCompanies(); await loadView(); if (!sheetOpen()) render(); }

/* ---------- shell ---------- */
function navItems() {
  const alerts = S.board ? S.board.jobs.filter((j) => j.no_driver_alert || j.unseen_alert || j.unread).length : 0;
  const req = S.links ? S.links.filter((l) => l.status === "requested").length : 0;
  const all = [["board", "Board", "list", alerts], ["drivers", "Drivers", "users", 0], ["restaurants", "Restaurants", "store", req]];
  if (owner()) all.push(["money", "Money", "money", 0], ["settings", "Settings", "gear", 0]);
  return all;
}
function shell(inner) {
  const items = navItems(), c = S.company;
  return `<div class="shell">
    <aside class="side"><div class="brand"><span class="brand-mark">${icon("car")}</span><span class="grow">${esc(c.name)}</span></div>
      ${items.map(([k, l, i, n]) => `<button class="nav ${S.view === k || (k === "settings" && S.view === "areas") ? "on" : ""}" data-view="${k}" type="button">${icon(i)}${l}${n ? `<span class="n">${n}</span>` : ""}</button>`).join("")}
      <div class="foot"><button class="btn btn-s" data-account type="button">Account</button><p class="version" style="margin-top:8px">Dispatch · v${VERSION}</p></div></aside>
    <div><header class="top menu-only"><span class="brand-mark">${icon("car")}</span><span class="name grow">${esc(c.name)}</span>
      <button class="icon-btn" data-account type="button" aria-label="Account">${icon("menu")}</button></header>
      <main class="main">${S.loadError ? `<div class="note note-err" role="alert">${esc(S.loadError)}</div>` : ""}${inner}
        <p class="version menu-only">Dispatch · v${VERSION}</p></main></div>
    <nav class="tabs" style="grid-template-columns:repeat(${items.length},1fr)">${items.map(([k, l, i, n]) => `<button class="${S.view === k || (k === "settings" && S.view === "areas") ? "on" : ""}" data-view="${k}" type="button">${icon(i)}${l}${n ? `<span class="n">${n}</span>` : ""}</button>`).join("")}</nav>
  </div>`;
}
function render() {
  const r = $("root");
  if (!D.signedIn()) { r.innerHTML = authHtml("Dispatch sign in", "For delivery companies.", S.authMode, S.error, S.notice); bindAuth(S, render, () => { S.companies = null; refresh(); }); return; }
  if (S.companies === null) { r.innerHTML = `<div class="wrap"><p class="empty">${S.loadError ? esc(S.loadError) : "Loading…"}</p>${S.loadError ? `<button class="btn btn-s btn-block" id="retryBtn" type="button">Try again</button>` : ""}</div>`; const b = $("retryBtn"); if (b) b.onclick = refresh; return; }
  if (!S.cid) { r.innerHTML = signupHtml(); bindSignup(); return; }
  const views = { board: boardHtml, drivers: driversHtml, restaurants: linksHtml, money: moneyHtml, settings: settingsHtml, areas: areasHtml };
  if (boardMapEl && boardMapEl.parentNode) boardMapEl.parentNode.removeChild(boardMapEl);
  if (areaMap && S.view !== "areas") { areaMap.destroy(); areaMap = null; }
  if (regMap && S.cid) { regMap.destroy(); regMap = null; }
  r.innerHTML = shell((views[S.view] || boardHtml)());
  bindShell();
  ({ board: bindBoard, drivers: bindDrivers, restaurants: bindLinks, money: bindMoney, settings: bindSettings, areas: bindAreas }[S.view] || (() => {}))();
}
function bindShell() {
  document.querySelectorAll("[data-view]").forEach((b) => b.onclick = async () => {
    S.view = b.dataset.view; S.loadError = ""; render(); await loadView(); render(); window.scrollTo(0, 0);
  });
  document.querySelectorAll("[data-account]").forEach((b) => b.onclick = accountSheet);
}
function accountSheet() {
  sheet(`<h2>${esc(D.name() || "Account")}</h2><p class="sub">${esc(D.email())}${S.company ? " · " + (owner() ? "Owner" : "Dispatcher") : ""}</p>
    ${S.companies && S.companies.length > 1 ? `<div class="pick">${S.companies.map((c) => `<button data-co="${esc(c.id)}" type="button"><span class="grow"><span class="t">${esc(c.name)}</span><br><span class="hint">${esc(c.status)}</span></span>${c.id === S.cid ? icon("tick") : ""}</button>`).join("")}</div>` : ""}
    <button class="btn btn-s btn-block" id="newCoBtn" type="button" style="margin-top:14px">Register another company</button>
    <button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:10px">Sign out</button>`);
  document.querySelectorAll("[data-co]").forEach((b) => b.onclick = async () => { closeSheet(); S.cid = b.dataset.co; S.board = S.drivers = S.links = S.balances = null; await loadCompany(); S.view = "board"; refresh(); });
  $("newCoBtn").onclick = () => { closeSheet(); S.cid = null; S.draft = null; render(); };
  $("outBtn").onclick = () => { closeSheet(); D.signOut(); Object.assign(S, { companies: null, cid: null, company: null, board: null }); render(); };
}

/* ---------- sign-up: a few steps, nothing is sent until "Send for approval" ---------- */
const LS_DRAFT = "delivery-dispatch-draft-v1";
const STEPS = ["Company", "Areas", "Prices", "Drivers", "Review"];
function draft() {
  if (!S.draft) {
    let d = null; try { d = JSON.parse(localStorage.getItem(LS_DRAFT) || "null"); } catch (e) {}
    S.draft = Object.assign({ step: 0, name: "", contact: "", email: D.email(), phone: "", areas: [],
      base: "5.00", km: "3", perkm: "1.00", cut: "fixed", cutv: "1.50", mode: "direct", drivers: [] }, d || {});
  }
  return S.draft;
}
const saveDraft = () => { try { localStorage.setItem(LS_DRAFT, JSON.stringify(S.draft)); } catch (e) {} };
let regMap = null;
function signupHtml() {
  const d = draft(), st = d.step;
  const f = (id, label, val, extra) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="text" value="${esc(val)}" ${extra || ""}></div>`;
  const body = [
    () => `<h1>Your company</h1><p class="sub">We check every company before it gets jobs. Set everything up first, then send it for approval at the end.</p>
      ${f("rName", "Company name", d.name, 'maxlength="80" autocomplete="organization"')}${f("rContact", "Your name", d.contact, 'maxlength="80" autocomplete="name"')}
      <div class="grid2">${f("rEmail", "Email", d.email, 'type="email" autocomplete="email"')}${f("rPhone", "Phone", d.phone, 'type="tel" autocomplete="tel"')}</div>
      <p class="hint" style="margin-top:6px">Your drivers see this phone number as "Call dispatch".</p>`,
    () => `<h1>Where you deliver</h1><p class="sub" id="regHint">Tap a postal area to serve it. Tap it again to stop.</p>
      <div id="regMap" style="margin-top:12px"></div>
      <div class="radius" id="regRadius" hidden><span class="label">Or turn on every area within</span>${[3, 5, 10, 15, 25].map((k) => `<button class="btn btn-s" data-rkm="${k}" type="button">${k} km</button>`).join("")}
        <span class="hint" style="flex-basis:100%">Measured from the middle of the map. Move the map first.</span></div>
      <h2 style="margin-top:16px">Picked <span class="muted" id="regCount">${d.areas.length}</span></h2><div class="chips" id="regChips"></div>
      <div class="row" style="margin-top:10px"><input id="rAreaIn" type="text" maxlength="3" placeholder="Or type one, like B4C" autocapitalize="characters" class="grow" aria-label="Postal area to add"><button class="btn btn-s" id="rAreaAdd" type="button">Add</button></div>`,
    () => `<h1>Your prices</h1><p class="sub">What restaurants pay you per delivery. You can agree a different price with each restaurant later.</p>
      <div class="grid3">${f("rB", "Base price", d.base, 'inputmode="decimal"')}${f("rK", "Covers km", d.km, 'inputmode="decimal"')}${f("rP", "Each extra km", d.perkm, 'inputmode="decimal"')}</div>
      <p class="hint" id="rEx" style="margin-top:8px"></p>
      <h2 style="margin-top:22px">Your cut</h2><p class="hint">What you keep from each delivery. The driver gets the rest, plus all of the tip.</p>
      <div class="seg" style="margin-top:10px"><button class="${d.cut === "fixed" ? "on" : ""}" data-rcut="fixed" type="button">Fixed amount</button><button class="${d.cut === "percent" ? "on" : ""}" data-rcut="percent" type="button">Percent</button></div>
      ${f("rCut", d.cut === "percent" ? "Percent you keep" : "Amount you keep", d.cutv, 'inputmode="decimal"')}
      <h2 style="margin-top:22px">How jobs reach drivers</h2>
      <div class="seg" style="margin-top:10px"><button class="${d.mode === "direct" ? "on" : ""}" data-rmode="direct" type="button">Direct</button><button class="${d.mode === "offer" ? "on" : ""}" data-rmode="offer" type="button">Offer</button></div>
      <p class="hint" style="margin-top:8px" id="rModeHint">${d.mode === "offer" ? "The driver gets an offer and has a few seconds to take it." : "The job goes straight to the driver, who taps Got it."}</p>`,
    () => `<h1>Your drivers</h1><p class="sub">Add the people who drive for you. After approval, you get a one-time code for each driver to join in the Driver app.</p>
      <ul class="list" id="rDrvList" style="margin-top:8px">${d.drivers.map((n, i) => `<li class="kv"><span>${esc(n)}</span><button class="icon-btn" data-rdel="${i}" type="button" aria-label="Remove ${esc(n)}">${icon("x")}</button></li>`).join("") || `<li class="hint" style="padding:10px 0">No drivers added yet. You can also add them later.</li>`}</ul>
      <div class="row" style="margin-top:12px"><input id="rDrvIn" type="text" maxlength="80" placeholder="Driver's name" class="grow" aria-label="Driver's name"><button class="btn btn-s" id="rDrvAdd" type="button">Add</button></div>`,
    () => { const cutTxt = d.cut === "percent" ? d.cutv + "% of each delivery" : "$" + Number(d.cutv).toFixed(2) + " per delivery";
      return `<h1>Check and send</h1><p class="sub">This is what we review. You can change any of it later in Settings.</p>
      <div class="kv"><span>Company</span><span>${esc(d.name)}<br><span class="hint">${esc(d.contact)} · ${esc(d.email)}${d.phone ? " · " + esc(phoneTxt(d.phone)) : ""}</span></span></div>
      <div class="kv"><span>Areas</span><span>${d.areas.length} postal area${d.areas.length === 1 ? "" : "s"}<br><span class="hint">${esc(d.areas.slice(0, 10).join(", "))}${d.areas.length > 10 ? "…" : ""}</span></span></div>
      <div class="kv"><span>Price</span><span>$${Number(d.base).toFixed(2)} for ${esc(d.km)} km, then $${Number(d.perkm).toFixed(2)} a km</span></div>
      <div class="kv"><span>Your cut</span><span>${esc(cutTxt)}</span></div>
      <div class="kv"><span>Jobs reach drivers</span><span>${d.mode === "offer" ? "Offer" : "Direct (Got it)"}</span></div>
      <div class="kv"><span>Drivers</span><span>${d.drivers.length ? esc(d.drivers.join(", ")) : "None yet"}</span></div>`; },
  ][st]();
  return `<div class="wrap"><div class="brand"><span class="brand-mark">${icon("car")}</span>Dispatch</div>
    <p class="hint">Step ${st + 1} of ${STEPS.length} · ${STEPS[st]}</p>
    <div class="seg" style="margin:8px 0 18px;grid-auto-columns:1fr;padding:3px;gap:3px" aria-hidden="true">${STEPS.map((_, i) => `<span style="height:6px;border-radius:3px;background:${i <= st ? "var(--amber)" : "var(--card-3)"}"></span>`).join("")}</div>
    ${body}<div id="regErr"></div>
    <div class="btn-row" style="margin-top:22px">${st ? `<button class="btn btn-s btn-big" id="rBack" type="button">Back</button>` : ""}
      <button class="btn btn-go btn-big" id="rNext" type="button">${st === STEPS.length - 1 ? "Send for approval" : "Next"}</button></div>
    ${S.companies && S.companies.length ? `<button class="btn btn-s btn-block" id="backBtn" type="button" style="margin-top:12px">Cancel</button>` : ""}
    <button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:12px">Sign out</button>
    <p class="version">Dispatch · v${VERSION}</p></div>`;
}
function bindSignup() {
  const d = draft(), err = (m) => { $("regErr").innerHTML = `<div class="note note-err" role="alert">${esc(m)}</div>`; };
  $("outBtn").onclick = () => { D.signOut(); S.companies = null; render(); };
  const bb = $("backBtn"); if (bb) bb.onclick = () => { S.cid = S.companies[0].id; refresh(); };
  if (regMap) { regMap.destroy(); regMap = null; }
  const v = (id) => ($(id) ? $(id).value.trim() : "");
  const collect = () => {
    if (d.step === 0) Object.assign(d, { name: v("rName"), contact: v("rContact"), email: v("rEmail"), phone: v("rPhone") });
    if (d.step === 2) Object.assign(d, { base: v("rB"), km: v("rK"), perkm: v("rP"), cutv: v("rCut") });
    saveDraft();
  };
  const check = () => {
    if (d.step === 0) {
      if (d.name.length < 2) return "Enter the company name.";
      if (d.contact.length < 2) return "Enter your name.";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return "Enter a valid email.";
    }
    if (d.step === 1 && !d.areas.length) return "Pick at least one postal area.";
    if (d.step === 2) {
      if ([d.base, d.km, d.perkm, d.cutv].some((x) => !isFinite(parseFloat(x)) || parseFloat(x) < 0)) return "Enter all the price numbers.";
      if (d.cut === "percent" && parseFloat(d.cutv) > 100) return "Your cut cannot be more than 100%.";
    }
    return "";
  };
  const go = (n) => { collect(); d.step = n; saveDraft(); render(); window.scrollTo(0, 0); };
  const back = $("rBack"); if (back) back.onclick = () => go(d.step - 1);
  $("rNext").onclick = async () => {
    collect(); const m = check(); if (m) return err(m);
    if (d.step < STEPS.length - 1) return go(d.step + 1);
    const btn = $("rNext"); btn.disabled = true; btn.textContent = "Sending…";
    try {
      const out = await D.rpc("company_register", { p_name: d.name, p_contact_name: d.contact, p_contact_email: d.email,
        p_contact_phone: d.phone, p_areas: d.areas, p_driver_names: d.drivers });
      const pct = d.cut === "percent";
      await D.rpc("company_update", { p_company: out.id, p: { base_cents: dollars(d.base), base_km: num(d.km), per_km_cents: dollars(d.perkm),
        cut_type: d.cut, cut_value: pct ? Math.round(parseFloat(d.cutv) * 100) : dollars(d.cutv), assign_mode: d.mode } })
        .catch(() => toast("Sent. Check your prices in Settings."));
      S.cid = out.id; S.companies = null; S.draft = null; try { localStorage.removeItem(LS_DRAFT); localStorage.setItem(LS_CO, out.id); } catch (er) {}
      toast("Sent for approval. We will check it soon."); await refresh();
    } catch (e) { btn.disabled = false; btn.textContent = "Send for approval"; err(e.message); }
  };
  if (d.step === 1) {
    const chips = () => { $("regCount").textContent = d.areas.length;
      $("regChips").innerHTML = d.areas.map((a) => `<span class="chip">${esc(a)}<button data-rrm="${esc(a)}" type="button" aria-label="Stop serving ${esc(a)}">${icon("x")}</button></span>`).join("") || `<span class="hint">None yet.</span>`;
      document.querySelectorAll("[data-rrm]").forEach((b) => b.onclick = () => setA(d.areas.filter((x) => x !== b.dataset.rrm))); };
    const setA = (l) => { d.areas = [...new Set(l)].sort(); saveDraft(); chips(); if (regMap) regMap.set(d.areas); };
    chips();
    $("rAreaAdd").onclick = () => { const a = v("rAreaIn").toUpperCase();
      if (!/^[A-Z]\d[A-Z]$/.test(a)) return err("Type the first 3 characters of a postal code, like B4C.");
      $("regErr").innerHTML = ""; $("rAreaIn").value = ""; setA([...d.areas, a]); };
    const box = $("regMap"), el = document.createElement("div"); el.className = "areamap"; box.appendChild(el);
    window.DeliveryAreas.mount({ el, served: d.areas, editable: true, onChange: (l) => { d.areas = l; saveDraft(); chips(); } }).then((m) => {
      if (!$("regMap") || d.step !== 1) { if (m) m.destroy(); return; }
      regMap = m;
      if (!m) { box.innerHTML = ""; $("regHint").textContent = "The map cannot show on this device. Type your postal areas below (the first 3 characters, like B4C)."; return; }
      $("regRadius").hidden = false;
      document.querySelectorAll("[data-rkm]").forEach((b) => b.onclick = () => { const n = m.radius(Number(b.dataset.rkm)); toast(n ? `Turned on ${n} more area${n > 1 ? "s" : ""}.` : "All areas inside that distance are already on."); });
    });
  }
  if (d.step === 2) {
    const ex = () => { const B = dollars(v("rB")), K = num(v("rK")), P = dollars(v("rP"));
      $("rEx").textContent = B != null && K != null && P != null ? `Example: a 6 km delivery costs ${money(B + Math.max(0, Math.ceil(6 - K)) * P)}.` : ""; };
    ["rB", "rK", "rP"].forEach((i) => $(i).oninput = ex); ex();
    document.querySelectorAll("[data-rcut]").forEach((b) => b.onclick = () => { collect(); d.cut = b.dataset.rcut; d.cutv = d.cut === "percent" ? "10" : "1.50"; saveDraft(); render(); });
    document.querySelectorAll("[data-rmode]").forEach((b) => b.onclick = () => { collect(); d.mode = b.dataset.rmode; saveDraft(); render(); });
  }
  if (d.step === 3) {
    const add = () => { const n = v("rDrvIn"); if (!n) return $("rDrvIn").focus(); d.drivers.push(n.slice(0, 80)); saveDraft(); render(); setTimeout(() => $("rDrvIn") && $("rDrvIn").focus(), 0); };
    $("rDrvAdd").onclick = add; $("rDrvIn").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
    document.querySelectorAll("[data-rdel]").forEach((b) => b.onclick = () => { d.drivers.splice(Number(b.dataset.rdel), 1); saveDraft(); render(); });
  }
}

/* ---------- board ---------- */
function statusHero() {
  const c = S.company, st = c.status;
  const t = { pending: ["Waiting for approval", "amber", "We are checking your company. Meanwhile, add your drivers, set your prices and pick your service areas."],
    rejected: ["Not approved", "red", "Your company was not approved."], suspended: ["Paused", "red", "Your company is paused and is not getting new jobs."] }[st] || [st, "", ""];
  return `<div class="status-hero"><span class="badge ${t[1]}">${esc(t[0])}</span><h1>${esc(c.name)}</h1>
    <p class="sub" style="margin-top:8px">${esc(t[2])}</p>${c.status_reason ? `<p class="note">${esc(c.status_reason)}</p>` : ""}
    ${owner() ? `<div class="stack" style="margin-top:20px"><button class="btn btn-s" data-view="drivers" type="button">${icon("users")}Add drivers</button>
      <button class="btn btn-s" data-view="areas" type="button">${icon("map")}Pick service areas</button>
      <button class="btn btn-s" data-view="settings" type="button">${icon("gear")}Set prices</button></div>` : ""}
    <button class="btn btn-ink btn-block" id="checkBtn" type="button" style="margin-top:12px">Check again</button></div>`;
}
function jobCard(j) {
  const sug = (S.suggest[j.id] || [])[0];
  const alert = j.no_driver_alert, late = j.ready_at && minsFrom(j.ready_at) < 0;
  return `<article class="card ${alert ? "alert" : j.problem ? "warn" : ""}" data-job="${esc(j.id)}">
    <div class="card-head"><span class="code grow">${esc(j.order_code)}</span>
      ${j.is_test ? `<span class="badge">Test</span>` : ""}
      ${j.status === "offering" ? `<span class="badge amber">Offered</span>` : ""}
      ${alert ? `<span class="badge red">No driver for ${Math.max(0, -minsFrom(j.created_at))} min</span>` : ""}
      ${j.problem ? `<span class="badge amber">${esc(j.problem)}</span>` : ""}</div>
    <div class="where"><b>${esc(j.restaurant)}</b><span>To ${esc(j.dropoff_area || j.dropoff_address || "")}${j.distance_km ? " · " + Number(j.distance_km).toFixed(1) + " km" : ""}</span>
      <span>${j.scheduled_for ? "Scheduled " + esc(day(j.scheduled_for)) + " " + esc(clock(j.scheduled_for)) + " · " : ""}${j.ready_at ? (late ? "Ready since " : "Ready at ") + esc(clock(j.ready_at)) : "Ready time not set"}</span></div>
    <div class="acts">
      ${sug ? `<button class="btn btn-go" data-give="${esc(sug.id)}" type="button">Give to ${esc(sug.name.split(" ")[0])}${sug.km != null ? ` · ${Number(sug.km).toFixed(1)} km` : ""}</button>` : ""}
      <button class="btn ${sug ? "btn-s" : "btn-go"}" data-choose type="button">${sug ? "Someone else" : "Choose a driver"}</button>
      <button class="btn btn-s" data-detail type="button">Details</button></div></article>`;
}
function driverCard(d) {
  const jobs = S.board.jobs;
  return `<article class="drv"><div class="row"><span class="dot green" aria-hidden="true"></span>
      <span class="grow"><b>${esc(d.name)}</b><br><span class="hint">${d.seen_at && Date.now() - new Date(d.seen_at) > 90000 ? "App closed or no signal. " : ""}Seen ${esc(ago(d.seen_at))}</span></span>
      <span class="badge ${d.queue.length ? "" : "green"}">${d.queue.length ? d.queue.length + " job" + (d.queue.length > 1 ? "s" : "") : "Free"}</span></div>
    ${d.queue.length ? `<ol class="q">${d.queue.map((q, i) => { const j = jobs.find((x) => x.id === q.id) || {};
      return `<li data-job="${esc(q.id)}"><span class="pos">${q.pos || "–"}</span>
        <button class="grow" data-detail type="button" style="text-align:left;min-height:44px"><b>${esc(q.order_code)}</b> · ${esc(STATUS[q.status] || q.status)}${talkBadge(j)}
          ${q.seen ? "" : `<br><span class="badge ${j.unseen_alert ? "red" : "amber"}">Not seen yet</span>`}</button>
        ${d.queue.length > 1 ? `<button class="icon-btn" data-move="${i}" type="button" aria-label="Move ${esc(q.order_code)} up" ${i === 0 ? "disabled" : ""}>${icon("up")}</button>
          <button class="icon-btn" data-move="${i + 2}" type="button" aria-label="Move ${esc(q.order_code)} down" ${i === d.queue.length - 1 ? "disabled" : ""}>${icon("down")}</button>` : ""}</li>`; }).join("")}</ol>` : ""}</article>`;
}
function boardHtml() {
  if (!approved()) return statusHero();
  if (!S.board) return `<p class="empty">Loading…</p>`;
  const need = S.board.jobs.filter((j) => !j.driver_id);
  const drivers = S.board.drivers;
  const s = S.board.settings;
  return `<div class="page-head"><h1>Board</h1><span class="badge ${s.autopilot ? "green" : ""}">${s.autopilot ? "Autopilot on" : "Autopilot off"}</span>
      <span class="badge">${s.assign_mode === "offer" ? "Offer mode" : "Direct mode"}</span></div>
    <div class="board">
      <section class="lane"><h2>Needs a driver <span class="count">${need.length}</span></h2>
        ${need.length ? need.map(jobCard).join("") : `<p class="empty">All jobs have a driver.</p>`}</section>
      <section class="lane"><h2>Drivers on shift <span class="count">${drivers.length}</span></h2>
        ${drivers.length ? drivers.map(driverCard).join("") : `<p class="empty">No drivers are online.</p>`}</section>
      <section class="lane mapcol"><h2>Map</h2><div id="mapSlot"></div>
        <div class="legend"><span><i style="background:var(--green)"></i>Driver</span><span><i style="background:var(--amber)"></i>Restaurant</span><span><i style="background:var(--red)"></i>Customer area</span></div></section>
    </div>`;
}
let boardMap = null, boardMapEl = null, markers = [], fitted = false;
function mountBoardMap() {
  const slot = $("mapSlot"); if (!slot) return;
  if (!window.DUI.canMap()) { slot.innerHTML = `<div class="mapbox"><p class="map-off">The map cannot show on this device. Everything else still works.</p></div>`; return; }
  if (!boardMapEl) { boardMapEl = document.createElement("div"); boardMapEl.className = "mapbox"; }
  slot.appendChild(boardMapEl);
  if (!boardMap) {
    try { boardMap = new maplibregl.Map({ container: boardMapEl, style: "https://tiles.openfreemap.org/styles/positron", center: [-63.65, 44.75], zoom: 10.5, attributionControl: { compact: true } }); }
    catch (e) { boardMapEl.innerHTML = `<p class="map-off">The map cannot show on this device. Everything else still works.</p>`; boardMap = null; return; }
    boardMap.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    /* First load could leave blank tiles when the box changed size after the map started (Muse). */
    boardMap.on("load", () => { boardMap.resize(); drawPins(); });
    if (window.ResizeObserver) new ResizeObserver(() => { if (boardMap && boardMapEl.isConnected) boardMap.resize(); }).observe(boardMapEl);
  } else { boardMap.resize(); drawPins(); }
}
function drawPins() {
  if (!boardMap || !S.board) return;
  markers.forEach((m) => m.remove()); markers = [];
  const b = new maplibregl.LngLatBounds();
  const add = (lng, lat, cls, label) => { if (lng == null || lat == null) return; const e = document.createElement("div"); e.className = "pin " + cls; e.title = label; e.setAttribute("aria-label", label);
    markers.push(new maplibregl.Marker({ element: e }).setLngLat([lng, lat]).setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setText(label)).addTo(boardMap)); b.extend([lng, lat]); };
  S.board.drivers.forEach((d) => add(d.lng, d.lat, "drv-pin", d.name));
  S.board.jobs.forEach((j) => { if (j.status !== "picked_up") add(j.pickup_lng, j.pickup_lat, "shop", j.restaurant + " · " + j.order_code); add(j.dropoff_lng, j.dropoff_lat, "drop", j.order_code + " · " + (j.dropoff_area || "")); });
  if (!fitted && !b.isEmpty()) { boardMap.fitBounds(b, { padding: 50, maxZoom: 14, duration: 0 }); fitted = true; }
}
async function run(fn, ok) {
  if (S.busy) return; S.busy = true;
  try { await fn(); if (ok) toast(ok); } catch (e) { toast(e.message); }
  S.busy = false; await loadView(); if (!sheetOpen()) render();
}
function bindBoard() {
  const cb = $("checkBtn"); if (cb) cb.onclick = async () => { await loadCompany(); S.companies = null; await refresh(); toast(approved() ? "Approved. You can take jobs now." : "Still waiting."); };
  document.querySelectorAll(".status-hero [data-view]").forEach((b) => b.onclick = async () => { S.view = b.dataset.view; render(); await loadView(); render(); });
  if (!S.board) return;
  mountBoardMap();
  document.querySelectorAll("[data-job]").forEach((el) => {
    const id = el.dataset.job, q = (s) => el.querySelector(s);
    const g = q(":scope > .acts [data-give]") || q("[data-give]"); if (g && el.classList.contains("card")) g.onclick = () => run(() => D.rpc("dispatch_give", { p_job: id, p_driver: g.dataset.give }), "Given to " + g.textContent.replace(/^Give to /, "").split(" ·")[0] + ".");
    const c = el.classList.contains("card") && q("[data-choose]"); if (c) c.onclick = () => chooseDriver(id);
    const d = q("[data-detail]"); if (d) d.onclick = () => jobSheet(id);
    el.querySelectorAll("[data-move]").forEach((m) => m.onclick = () => run(() => D.rpc("dispatch_queue_move", { p_job: id, p_pos: Number(m.dataset.move) })));
  });
}
async function chooseDriver(jobId) {
  let list = S.suggest[jobId];
  if (!list) { try { list = await D.rpc("dispatch_suggest", { p_job: jobId }); } catch (e) { return toast(e.message); } }
  const j = S.board.jobs.find((x) => x.id === jobId) || {};
  sheet(`<h2>Who takes ${esc(j.order_code || "this job")}?</h2><p class="sub">Free drivers first, then by distance to ${esc(j.restaurant || "the restaurant")}.</p>
    <div class="pick">${list.length ? list.map((d) => `<button data-pick="${esc(d.id)}" type="button"><span class="grow"><span class="t">${esc(d.name)}</span><br>
      <span class="hint">${d.open_jobs ? d.open_jobs + " job" + (d.open_jobs > 1 ? "s" : "") + " already" : "Free"}${d.km != null ? " · " + Number(d.km).toFixed(1) + " km away" : ""}</span></span>${icon("chev")}</button>`).join("")
      : `<p class="empty">No drivers are online.</p>`}</div>`);
  document.querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => { closeSheet(); run(() => D.rpc("dispatch_give", { p_job: jobId, p_driver: b.dataset.pick }), "Given to " + b.querySelector(".t").textContent + "."); });
}
/* Messages in an open job. Dispatch answers the driver; what the driver, restaurant and customer write to each other is read only. */
function talkHtml(j, party) {
  const ms = (j.messages || []).filter((m) => (m.party || "dispatch") === party);
  return ms.map((m) => `<div class="msg ${m.sender === "dispatch" ? "me" : ""}"><b>${esc(m.name)}</b> <span class="hint">${esc(clock(m.at))}${m.sender === "dispatch" && m.read ? " · Seen" : ""}</span><br>${esc(m.body)}</div>`).join("") || `<p class="hint">No messages.</p>`;
}
const otherTalk = (j) => [["restaurant", "Driver and restaurant"], ["customer", "Driver and customer"]].filter(([p]) => (j.messages || []).some((m) => m.party === p))
  .map(([p, l]) => `<h3 style="margin-top:18px">${l}</h3>${talkHtml(j, p)}`).join("");
async function loadTalk(id) {
  let j; try { j = await D.rpc("dispatch_job", { p_job: id }); } catch (e) { return; }
  const box = $("talk"); if (!box || S.talkJob !== id) return;
  const a = talkHtml(j, "dispatch"), b = otherTalk(j); [[box, a], [$("talkOther"), b]].forEach(([el, h]) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } });
  if ((j.messages || []).some((m) => m.sender === "driver" && (m.party || "dispatch") === "dispatch" && !m.read)) D.rpc("dispatch_chat_seen", { p_job: id }).catch(() => {});
}
setInterval(() => { if (S.talkJob && $("talk") && !document.hidden) loadTalk(S.talkJob); }, 5000);
async function jobSheet(id) {
  let j; try { j = await D.rpc("dispatch_job", { p_job: id }); } catch (e) { return toast(e.message); }
  const canBack = ["offering", "assigned", "at_restaurant"].includes(j.status), open = !j.closed_at;
  const ev = { created: "Job came in", assigned: "Given to driver", seen: "Driver saw it", at_restaurant: "Driver at restaurant", picked_up: "Food picked up",
    delivered: "Delivered", cancelled: "Cancelled", problem: "Driver reported a problem", eta: "Pickup time changed", offered: "Offered to a driver", moved_company: "Moved to another company" };
  sheet(`<h2>${esc(j.order_code)} <span class="badge">${esc(STATUS[j.status] || j.status)}</span></h2>
    <div class="kv"><span>Restaurant</span><span>${esc(j.pickup_name)}${j.pickup_phone ? `<br><a class="btn btn-s" href="tel:${esc(tel(j.pickup_phone))}" style="margin-top:4px">${icon("phone")}Call</a>` : ""}</span></div>
    <div class="kv"><span>Customer</span><span>${esc(j.dropoff_first_name || "")}<br>${esc(j.dropoff_address || j.dropoff_fsa || "")}${j.dropoff_unit ? ", unit " + esc(j.dropoff_unit) : ""}</span></div>
    ${j.dropoff_notes ? `<div class="kv"><span>Notes</span><span>${esc(j.dropoff_notes)}</span></div>` : ""}
    <div class="kv"><span>Driver</span><span>${esc(j.driver_name || "None yet")}</span></div>
    <div class="kv"><span>Ready</span><span>${j.ready_at ? esc(clock(j.ready_at)) : "Not set"}${j.eta_pickup_at ? `<br><span class="hint">Pickup about ${esc(clock(j.eta_pickup_at))}</span>` : ""}</span></div>
    <div class="kv"><span>Price</span><span>${money(j.price_cents)}${j.tip_cents ? ` + ${money(j.tip_cents)} tip` : ""}</span></div>
    ${j.cut_cents != null ? `<div class="kv"><span>You keep</span><span>${money(j.cut_cents)}</span></div>
    <div class="kv"><span>Driver gets</span><span>${money(j.driver_pay_cents != null ? j.driver_pay_cents : Math.max(0, j.price_cents - j.cut_cents) + (j.tip_cents || 0))}${j.tip_cents ? `<br><span class="hint">includes the ${money(j.tip_cents)} tip</span>` : ""}</span></div>
    <p class="hint">Your cut is set in Settings and fixed when the order arrives.</p>` : ""}
    ${j.proof ? `<h3 style="margin-top:18px">Proof</h3><p class="hint">${j.proof.kind === "door" ? "Left at the door" : "Handed to the customer"}${j.proof.distance_m != null ? ` · ${j.proof.distance_m} m from the address` : ""}</p>
      ${j.proof.note ? `<p class="note">${esc(j.proof.note)}</p>` : ""}<div id="proofImg"></div>` : ""}
    <h3 style="margin-top:18px">Timeline</h3><ul class="timeline">${(j.events || []).map((e) => `<li><span>${esc(clock(e.at))}</span><span>${esc(ev[e.event] || e.event.replace(/_/g, " "))}</span></li>`).join("")}</ul>
    <h3 style="margin-top:18px">Messages with the driver</h3>
    <div id="talk" aria-live="polite">${talkHtml(j, "dispatch")}</div>
    ${open && j.driver_id ? `<div class="field"><label for="msgIn">Message</label><textarea id="msgIn" maxlength="1000"></textarea></div>
      <button class="btn btn-s btn-block" id="msgBtn" type="button" style="margin-top:8px">Send to ${esc((j.driver_name || "driver").split(" ")[0])}</button>` : ""}
    <div id="talkOther">${otherTalk(j)}</div>
    ${open ? `<div class="stack" style="margin-top:18px">
      ${j.status !== "picked_up" ? `<button class="btn btn-go" id="chBtn" type="button">${j.driver_id ? "Give to another driver" : "Choose a driver"}</button>` : ""}
      ${canBack ? `<button class="btn btn-s" id="backBtn" type="button">Take it back</button>` : ""}
      <button class="btn btn-s" id="timeBtn" type="button">Change pickup time</button>
      ${j.status !== "picked_up" ? `<button class="btn btn-danger" id="ccBtn" type="button">We cannot cover this one</button>` : ""}</div>` : ""}`);
  if (j.proof && j.proof.photo_url) D.photoUrl(j.proof.photo_url).then((u) => { const el = $("proofImg"); if (el && u) el.innerHTML = `<img class="proof-img" src="${esc(u)}" alt="Delivery photo">`; }).catch(() => {});
  S.talkJob = id; if ((j.messages || []).some((m) => m.sender === "driver" && !m.read)) D.rpc("dispatch_chat_seen", { p_job: id }).then(() => { const x = S.board && S.board.jobs.find((y) => y.id === id); if (x) { S.talk = Math.max(0, (S.talk || 0) - (x.unread || 0)); x.unread = 0; } }).catch(() => {});
  const mb = $("msgBtn"); if (mb) mb.onclick = async () => { const v = $("msgIn").value.trim(); if (!v) return $("msgIn").focus(); try { await D.rpc("job_message", { p_job: id, p_body: v }); toast("Sent."); $("msgIn").value = ""; loadTalk(id); } catch (e) { toast(e.message); } };
  const ch = $("chBtn"); if (ch) ch.onclick = () => chooseDriver(id);
  const bk = $("backBtn"); if (bk) bk.onclick = () => { closeSheet(); run(() => D.rpc("dispatch_take_back", { p_job: id }), "Taken back. It needs a driver again."); };
  const tb = $("timeBtn"); if (tb) tb.onclick = () => timeSheet(j);
  const cc = $("ccBtn"); if (cc) cc.onclick = () => coverSheet(j);
}
function timeSheet(j) {
  const base = new Date(j.eta_pickup_at || j.ready_at || Date.now() + 15 * 60000);
  sheet(`<h2>Pickup time for ${esc(j.order_code)}</h2><p class="sub">The restaurant sees this time.</p>
    <div class="seg" id="addSeg">${[10, 15, 20, 30].map((m) => `<button data-add="${m}" type="button">+${m} min</button>`).join("")}</div>
    <div class="field"><label for="noteIn">Note for the restaurant <span class="hint">(optional)</span></label><input id="noteIn" type="text" maxlength="200"></div>
    <div id="tErr"></div>`);
  document.querySelectorAll("[data-add]").forEach((b) => b.onclick = async () => {
    const at = new Date(Math.max(Date.now(), base.getTime()) + Number(b.dataset.add) * 60000);
    try { await D.rpc("dispatch_update_time", { p_job: j.id, p_eta_pickup: at.toISOString(), p_note: $("noteIn").value || null }); closeSheet(); toast("Pickup about " + clock(at) + "."); refresh(); }
    catch (e) { $("tErr").innerHTML = `<div class="note note-err">${esc(e.message)}</div>`; }
  });
}
function coverSheet(j) {
  sheet(`<h2>Cannot cover ${esc(j.order_code)}?</h2><p class="sub">The restaurant is told right away, so they can call another company.</p>
    <div class="field"><label for="ccIn">Reason</label><input id="ccIn" type="text" maxlength="200" placeholder="e.g. No drivers free right now"></div>
    <div id="ccErr"></div><div class="btn-row" style="margin-top:16px"><button class="btn btn-s" id="ccNo" type="button">Keep it</button><button class="btn btn-danger" id="ccYes" type="button">Tell the restaurant</button></div>`);
  $("ccNo").onclick = closeSheet;
  $("ccYes").onclick = () => { const v = $("ccIn").value.trim(); if (v.length < 3) { $("ccErr").innerHTML = `<p class="err">Write a short reason.</p>`; return; }
    closeSheet(); run(() => D.rpc("dispatch_cannot_cover", { p_job: j.id, p_reason: v }), "The restaurant has been told."); };
}

/* ---------- drivers ---------- */
function driversHtml() {
  const list = S.drivers;
  const badge = (d) => d.status === "invited" ? `<span class="badge amber">Invited</span>` : d.status === "paused" ? `<span class="badge">Paused</span>` : d.status === "removed" ? `<span class="badge red">Removed</span>` : d.online ? `<span class="badge green">Online</span>` : `<span class="badge">Offline</span>`;
  return `<div class="page-head"><h1>Drivers</h1>${owner() ? `<button class="btn btn-go" id="addDrv" type="button">Add a driver</button>` : ""}</div>
    <p class="hint">Each driver joins with a one-time code from you, in the Driver app.</p>
    ${!list ? `<p class="empty">Loading…</p>` : list.length ? `<ul class="list">${list.map((d) => `<li><button class="item" data-drv="${esc(d.id)}" type="button" ${owner() ? "" : "disabled"}>
      <span class="dot ${d.online ? "green" : ""}" aria-hidden="true"></span><span class="grow"><span class="t">${esc(d.name)}</span><br>
      <span class="d">${d.joined ? (d.seen_at ? "Seen " + esc(ago(d.seen_at)) : "Joined") : d.invite_expires_at ? (new Date(d.invite_expires_at) < new Date() ? "Code expired. Make a new one." : "Code good until " + esc(untilTxt(d.invite_expires_at))) : "No code yet"}${d.open_jobs ? " · " + d.open_jobs + " open" : ""}</span></span>
      ${badge(d)}</button></li>`).join("")}</ul>` : `<p class="empty">No drivers yet.</p>`}`;
}
function bindDrivers() {
  const a = $("addDrv"); if (a) a.onclick = () => driverSheet(null);
  document.querySelectorAll("[data-drv]").forEach((b) => b.onclick = () => driverSheet(S.drivers.find((d) => d.id === b.dataset.drv)));
}
function driverSheet(d) {
  sheet(`<h2>${d ? esc(d.name) : "Add a driver"}</h2>
    <div class="field"><label for="dName">Name</label><input id="dName" type="text" maxlength="80" value="${esc(d ? d.name : "")}"></div>
    <div class="field"><label for="dPhone">Phone <span class="hint">(optional)</span></label><input id="dPhone" type="tel" value="${esc(d && d.phone || "")}"></div>
    <div id="dErr"></div>
    <button class="btn btn-go btn-block" id="dSave" type="button" style="margin-top:16px">${d ? "Save" : "Add and make a code"}</button>
    ${d && d.status !== "removed" ? `<div class="stack" style="margin-top:12px">
      <button class="btn btn-s" id="dCode" type="button">${d.joined ? "New code (for a new phone)" : "Make a new code"}</button>
      ${d.status === "active" ? `<button class="btn btn-s" id="dPause" type="button">Pause this driver</button>` : d.status === "paused" ? `<button class="btn btn-s" id="dResume" type="button">Let them drive again</button>` : ""}
      <button class="btn btn-danger" id="dRemove" type="button">Remove this driver</button></div>` : ""}`);
  const veh = "car";
  const err = (m) => { $("dErr").innerHTML = `<div class="note note-err" role="alert">${esc(m)}</div>`; };
  $("dSave").onclick = async () => {
    const name = $("dName").value.trim(), phone = $("dPhone").value.trim();
    if (!name) return err("Enter the driver's name.");
    try {
      if (!d) { const out = await D.rpc("company_driver_invite", { p_company: S.cid, p_driver: null, p_name: name, p_phone: phone || null, p_vehicle: veh || null }); showCode(name, out); }
      else { await D.rpc("company_driver_update", { p_company: S.cid, p_driver: d.id, p: { name, phone, vehicle: veh } }); closeSheet(); toast("Saved."); }
      await loadView(); if (!sheetOpen()) render();
    } catch (e) { err(e.message); }
  };
  const upd = (st, msg) => async () => { try { await D.rpc("company_driver_update", { p_company: S.cid, p_driver: d.id, p: { status: st } }); closeSheet(); toast(msg); await loadView(); render(); } catch (e) { err(e.message); } };
  const c = $("dCode"); if (c) c.onclick = async () => { try { const out = await D.rpc("company_driver_invite", { p_company: S.cid, p_driver: d.id }); showCode(d.name, out); loadView(); } catch (e) { err(e.message); } };
  const p = $("dPause"); if (p) p.onclick = upd("paused", "Paused. Their open jobs went back to the board.");
  const r = $("dResume"); if (r) r.onclick = upd("active", "They can drive again.");
  const rm = $("dRemove"); if (rm) rm.onclick = () => {
    sheet(`<h2>Remove ${esc(d.name)}?</h2><p class="sub">They are signed out of the Driver app and their open jobs go back to the board. Their past deliveries and money stay.</p>
      <div class="btn-row" style="margin-top:16px"><button class="btn btn-s" id="rmNo" type="button">Keep</button><button class="btn btn-danger" id="rmYes" type="button">Remove</button></div>`);
    $("rmNo").onclick = () => driverSheet(d); $("rmYes").onclick = upd("removed", "Removed.");
  };
}
/* "Tue, Dec 29, 4:05 p.m.": the day alone did not say when on that day a code stops working (#31). */
const untilTxt = (t) => new Date(t).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
function showCode(name, out) {
  const code = out.code, pretty = code.replace(/(.{5})(?=.)/g, "$1 ");
  const text = `Your driver code for ${S.company.name}: ${code} (good until ${untilTxt(out.expires_at)}). Open the Driver app, sign in, and type the code.`;
  sheet(`<h2>Code for ${esc(name)}</h2><p class="sub">Give this to ${esc(name.split(" ")[0])}. It works once, until ${esc(untilTxt(out.expires_at))}. You will not see it again.</p>
    <div class="code-box"><b>${esc(pretty)}</b></div>
    <div class="btn-row" style="margin-top:14px"><button class="btn btn-s" id="cpBtn" type="button">Copy code</button><button class="btn btn-s" id="cpMsg" type="button">Copy message</button></div>
    ${navigator.share ? `<button class="btn btn-s btn-block" id="shBtn" type="button" style="margin-top:8px">Share message</button>` : ""}
    <p class="hint" style="margin-top:8px">"Copy code" copies only ${esc(code)}. "Copy message" copies the code with sign-in steps.</p>
    <button class="btn btn-go btn-block" id="okBtn" type="button" style="margin-top:12px">Done</button>`);
  const copy = (t, done, btn, label) => {
    const ok = () => { toast(done); if (btn) { btn.textContent = "Copied"; setTimeout(() => { btn.textContent = label; }, 2000); } }, fallback = () => {
      const ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); let good = false; try { good = document.execCommand("copy"); } catch (e) {} ta.remove();
      good ? ok() : toast("Could not copy. Write it down instead.");
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(ok, fallback); else fallback();
  };
  $("cpBtn").onclick = () => copy(code, "Code copied: " + code, $("cpBtn"), "Copy code");
  $("cpMsg").onclick = () => copy(text, "Message with code copied.", $("cpMsg"), "Copy message");
  const sh = $("shBtn"); if (sh) sh.onclick = () => navigator.share({ text }).catch(() => {});
  $("okBtn").onclick = closeSheet;
}

/* ---------- restaurants ---------- */
function linksHtml() {
  const l = S.links;
  if (!l) return `<h1>Restaurants</h1><p class="empty">Loading…</p>`;
  const req = l.filter((x) => x.status === "requested"), con = l.filter((x) => x.status === "connected"), old = l.filter((x) => x.status === "declined" || x.status === "revoked");
  const price = (x) => x.base_cents != null ? `${money(x.base_cents)} for ${x.base_km} km, then ${money(x.per_km_cents)} a km` : "Your normal price";
  const row = (x, acts) => `<article class="card" data-link="${esc(x.id)}"><div class="card-head"><b class="grow">${esc(x.name)}</b>${x.rank ? `<span class="badge">Their choice #${x.rank}</span>` : ""}</div>
    <div class="where"><span>${esc(x.address || "")}${x.area ? " · " + esc(x.area) : ""}</span>${x.phone ? `<span>${esc(phoneTxt(x.phone))}</span>` : ""}<span>${esc(price(x))}</span></div>${acts.replace('<div class="acts">', `<div class="acts">${x.phone ? `<a class="btn btn-s" href="tel:${esc(tel(x.phone))}">${icon("phone")}Call</a>` : ""}`) || (x.phone ? `<div class="acts"><a class="btn btn-s" href="tel:${esc(tel(x.phone))}">${icon("phone")}Call</a></div>` : "")}</article>`;
  return `<h1>Restaurants</h1>
    <div class="section"><h2>Asking to connect</h2>${req.length ? req.map((x) => row(x, owner() ? `<div class="acts"><button class="btn btn-go" data-accept type="button">Accept</button><button class="btn btn-s" data-decline type="button">Decline</button></div>` : "")).join("") : `<p class="hint">No requests right now.</p>`}</div>
    <div class="section"><h2>Connected</h2>${con.length ? con.map((x) => row(x, owner() ? `<div class="acts"><button class="btn btn-s" data-price type="button">Change price</button></div>` : "")).join("") : `<p class="hint">No restaurants yet. Restaurants in your areas can find you once you are approved.</p>`}</div>
    ${old.length ? `<div class="section"><h2>Past</h2><ul class="list">${old.map((x) => `<li class="kv"><span>${esc(x.name)}</span><span class="badge">${x.status === "declined" ? "Declined" : "Disconnected"}</span></li>`).join("")}</ul></div>` : ""}`;
}
function bindLinks() {
  document.querySelectorAll("[data-link]").forEach((el) => {
    const x = S.links.find((l) => l.id === el.dataset.link), q = (s) => el.querySelector(s);
    if (q("[data-accept]")) q("[data-accept]").onclick = () => priceSheet(x, true);
    if (q("[data-price]")) q("[data-price]").onclick = () => priceSheet(x, false);
    if (q("[data-decline]")) q("[data-decline]").onclick = () => {
      sheet(`<h2>Decline ${esc(x.name)}?</h2><div class="field"><label for="decIn">Reason <span class="hint">(they see it)</span></label><input id="decIn" type="text" maxlength="200" placeholder="e.g. Outside our area"></div>
        <div class="btn-row" style="margin-top:16px"><button class="btn btn-s" id="decNo" type="button">Back</button><button class="btn btn-danger" id="decYes" type="button">Decline</button></div>`);
      $("decNo").onclick = closeSheet;
      $("decYes").onclick = () => { const r = $("decIn").value.trim(); closeSheet(); run(() => D.rpc("company_link_reply", { p_company: S.cid, p_link: x.id, p_accept: false, p_reason: r || null }), "Declined."); };
    };
  });
}
function priceSheet(x, accepting) {
  const c = S.company, b = x.base_cents ?? c.base_cents, k = x.base_km ?? c.base_km, p = x.per_km_cents ?? c.per_km_cents;
  sheet(`<h2>${accepting ? "Accept " + esc(x.name) : "Price for " + esc(x.name)}</h2><p class="sub">What ${esc(x.name)} pays you per delivery. The tip goes to the driver on top.</p>
    <div class="grid3"><div class="field"><label for="pB">Base price</label><input id="pB" type="text" inputmode="decimal" value="${(b / 100).toFixed(2)}"></div>
      <div class="field"><label for="pK">Covers km</label><input id="pK" type="text" inputmode="decimal" value="${esc(k)}"></div>
      <div class="field"><label for="pP">Each extra km</label><input id="pP" type="text" inputmode="decimal" value="${(p / 100).toFixed(2)}"></div></div>
    <p class="hint" id="pEx" style="margin-top:8px"></p>
    ${accepting ? "" : `<div class="field"><span class="label">Autopilot for this restaurant</span><div class="seg" id="apSeg">
      ${[["", "Company setting"], ["true", "Always on"], ["false", "Always off"]].map(([v, l]) => `<button class="${String(x.autopilot ?? "") === v ? "on" : ""}" data-ap="${v}" type="button">${l}</button>`).join("")}</div></div>`}
    <div id="pErr"></div><button class="btn btn-go btn-block" id="pSave" type="button" style="margin-top:16px">${accepting ? "Accept at this price" : "Save price"}</button>`);
  let ap = x.autopilot == null ? "" : String(x.autopilot);
  document.querySelectorAll("[data-ap]").forEach((bt) => bt.onclick = () => { ap = bt.dataset.ap; document.querySelectorAll("[data-ap]").forEach((y) => y.classList.toggle("on", y.dataset.ap === ap)); });
  const ex = () => { const B = dollars($("pB").value), K = num($("pK").value), P = dollars($("pP").value);
    $("pEx").textContent = B != null && K != null && P != null ? `Example: a 6 km delivery costs ${money(B + Math.max(0, Math.ceil(6 - K)) * P)}.` : ""; };
  ["pB", "pK", "pP"].forEach((i) => $(i).oninput = ex); ex();
  $("pSave").onclick = async () => {
    const B = dollars($("pB").value), K = num($("pK").value), P = dollars($("pP").value);
    if (B == null || K == null || P == null || B < 0 || K < 0 || P < 0) { $("pErr").innerHTML = `<p class="err">Enter the three numbers.</p>`; return; }
    try {
      if (accepting) await D.rpc("company_link_reply", { p_company: S.cid, p_link: x.id, p_accept: true, p_base_cents: B, p_base_km: K, p_per_km_cents: P });
      else await D.rpc("company_link_price", { p_company: S.cid, p_link: x.id, p_base_cents: B, p_base_km: K, p_per_km_cents: P, p_autopilot: ap === "" ? null : ap === "true" });
      closeSheet(); toast(accepting ? "Connected. Their delivery orders come to you now." : "Saved."); await loadView(); render();
    } catch (e) { $("pErr").innerHTML = `<div class="note note-err">${esc(e.message)}</div>`; }
  };
}

/* ---------- money ---------- */
function moneyHtml() {
  const m = S.balances;
  if (!m) return `<h1>Money</h1><p class="empty">Loading…</p>`;
  const tot = (a) => a.reduce((s, x) => s + Math.max(0, x.owed_cents), 0);
  return `<h1>Money</h1><p class="hint">People pay each other in cash or by e-transfer. Tap "Mark as paid" when money changes hands.</p>
    <div class="section"><h2>Restaurants owe you · ${money(tot(m.restaurants))}</h2>
      <ul class="list">${m.restaurants.map((r) => `<li class="kv" data-r="${esc(r.link_id)}"><span>${esc(r.name)}<br><span class="hint">${plural(r.jobs_this_week, "delivery", "deliveries")} this week</span></span>
        <span><b>${money(r.owed_cents)}</b><br>${r.owed_cents > 0 ? `<button class="btn btn-s" data-paid-r type="button">Mark as paid</button>` : ""}</span></li>`).join("") || `<li class="empty">No restaurants yet.</li>`}</ul></div>
    <div class="section"><h2>You owe drivers · ${money(tot(m.drivers))}</h2>
      <ul class="list">${m.drivers.map((d) => `<li class="kv" data-d="${esc(d.driver_id)}"><span>${esc(d.name)}</span>
        <span><b>${money(d.owed_cents)}</b><br>${d.owed_cents > 0 ? `<button class="btn btn-s" data-paid-d type="button">Mark as paid</button>` : d.owed_cents < 0 ? `<button class="btn btn-s" data-paid-dc type="button">They paid you</button>` : ""}</span></li>`).join("") || `<li class="empty">No drivers yet.</li>`}</ul></div>`;
}
function bindMoney() {
  document.querySelectorAll("[data-paid-r]").forEach((b) => { const id = b.closest("[data-r]").dataset.r, r = S.balances.restaurants.find((x) => x.link_id === id);
    b.onclick = () => paidSheet(`${r.name} paid you`, r.owed_cents, { p_from: "restaurant", p_to: "company", p_link: id }); });
  document.querySelectorAll("[data-paid-d]").forEach((b) => { const id = b.closest("[data-d]").dataset.d, d = S.balances.drivers.find((x) => x.driver_id === id);
    b.onclick = () => paidSheet(`You paid ${d.name}`, d.owed_cents, { p_from: "company", p_to: "driver", p_driver: id }); });
  document.querySelectorAll("[data-paid-dc]").forEach((b) => { const id = b.closest("[data-d]").dataset.d, d = S.balances.drivers.find((x) => x.driver_id === id);
    b.onclick = () => paidSheet(`${d.name} paid you`, -d.owed_cents, { p_from: "driver", p_to: "company", p_driver: id }); });
}
function paidSheet(title, cents, who) {
  let method = "etransfer";
  sheet(`<h2>${esc(title)}</h2>
    <div class="field"><label for="amIn">Amount</label><input id="amIn" type="text" inputmode="decimal" value="${(cents / 100).toFixed(2)}"></div>
    <div class="field"><span class="label">How</span><div class="seg">${[["etransfer", "E-transfer"], ["cash", "Cash"], ["other", "Other"]].map(([k, l]) => `<button class="${k === method ? "on" : ""}" data-m="${k}" type="button">${l}</button>`).join("")}</div></div>
    <div class="field"><label for="ntIn">Note <span class="hint">(optional)</span></label><input id="ntIn" type="text" maxlength="200"></div>
    <div id="mErr"></div><button class="btn btn-go btn-block" id="mSave" type="button" style="margin-top:16px">Mark as paid</button>`);
  document.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { method = b.dataset.m; document.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x.dataset.m === method)); });
  $("mSave").onclick = async () => {
    const a = dollars($("amIn").value);
    if (!a || a <= 0) { $("mErr").innerHTML = `<p class="err">Enter the amount.</p>`; return; }
    try { await D.rpc("money_mark_paid", Object.assign({ p_company: S.cid, p_amount_cents: a, p_method: method, p_link: null, p_driver: null, p_note: $("ntIn").value || null }, who));
      closeSheet(); toast("Saved: " + money(a) + "."); await loadView(); render(); }
    catch (e) { $("mErr").innerHTML = `<div class="note note-err">${esc(e.message)}</div>`; }
  };
}

/* ---------- settings ---------- */
function settingsHtml() {
  const c = S.company, offer = c.assign_mode === "offer", pct = c.cut_type === "percent";
  const f = (id, label, val, extra) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" type="text" value="${esc(val)}" ${extra || ""}></div>`;
  return `<div class="settings"><h1>Settings</h1>
    <button class="item" data-view="areas" type="button" style="border-bottom:1px solid var(--line)">${icon("map")}<span class="grow"><span class="t">Service areas</span><br><span class="d">${(c.areas || []).length} postal areas: ${esc((c.areas || []).slice(0, 8).join(", "))}${(c.areas || []).length > 8 ? "…" : ""}</span></span>${icon("chev")}</button>
    <div class="section"><h2>Your price</h2><p class="hint">What restaurants pay you per delivery, unless you agreed a different price with one.</p>
      <div class="grid3">${f("sB", "Base price", (c.base_cents / 100).toFixed(2), 'inputmode="decimal"')}${f("sK", "Covers km", c.base_km, 'inputmode="decimal"')}${f("sP", "Each extra km", (c.per_km_cents / 100).toFixed(2), 'inputmode="decimal"')}</div></div>
    <div class="section"><h2>Your cut</h2><p class="hint">What you keep from each delivery. The driver gets the rest, plus all of the tip.</p>
      <div class="seg" style="margin-top:10px"><button class="${pct ? "" : "on"}" data-cut="fixed" type="button">Fixed amount</button><button class="${pct ? "on" : ""}" data-cut="percent" type="button">Percent</button></div>
      ${f("sCut", pct ? "Percent you keep" : "Amount you keep", pct ? c.cut_value / 100 : (c.cut_value / 100).toFixed(2), 'inputmode="decimal"')}</div>
    <div class="section"><h2>How jobs reach drivers</h2>
      <div class="seg" style="margin-top:10px"><button class="${offer ? "" : "on"}" data-mode="direct" type="button">Direct</button><button class="${offer ? "on" : ""}" data-mode="offer" type="button">Offer</button></div>
      <p class="hint" style="margin-top:8px" id="modeHint">${offer ? "The driver gets an offer and has a few seconds to take it." : "The job goes straight to the driver, who taps Got it."}</p>
      <div id="offerBox" ${offer ? "" : "hidden"}>${f("sOs", "Seconds to answer an offer", c.offer_seconds, 'inputmode="numeric"')}</div>
      <div class="switch"><span class="grow"><b>Autopilot</b><br><span class="hint">Give jobs to the best free driver without you tapping.</span></span>
        <button class="sw ${c.autopilot ? "on" : ""}" id="sAp" type="button" role="switch" aria-checked="${!!c.autopilot}" aria-label="Autopilot"></button></div>
      ${c.max_queue != null ? `<div class="grid2">${f("sMq", "Most jobs per driver", c.max_queue, 'inputmode="numeric"')}${f("sLead", "Start this many minutes before ready", c.autopilot_lead_minutes, 'inputmode="numeric"')}</div>` : ""}</div>
    <div class="section"><h2>Alerts</h2><div class="grid2">${f("sAm", "Warn when no driver after (minutes)", c.alert_minutes, 'inputmode="numeric"')}${f("sSa", "Warn when not seen after (seconds)", c.seen_alert_seconds, 'inputmode="numeric"')}</div></div>
    <div class="section"><h2>Company</h2>${f("sName", "Company name", c.name, 'maxlength="80"')}${f("sCn", "Contact name", c.contact_name, 'maxlength="80"')}
      <div class="grid2">${f("sCe", "Contact email", c.contact_email, 'type="email"')}${f("sCp", "Contact phone", c.contact_phone || "", 'type="tel"')}</div>
      <p class="hint" style="margin-top:6px">Drivers see the contact phone as "Call dispatch".</p></div>
    <div id="sErr"></div><button class="btn btn-go btn-big btn-block" id="sSave" type="button" style="margin-top:20px">Save settings</button>
    <div class="section"><h2>Dispatchers</h2><p class="hint">People who can run the board. They need their own account first.</p>
      <div class="row" style="margin-top:10px"><input id="dispIn" type="email" placeholder="their@email.com" class="grow" aria-label="Dispatcher email"><button class="btn btn-s" id="dispBtn" type="button">Add</button></div></div>
  </div>`;
}
function bindSettings() {
  const c = S.company; let cut = c.cut_type, mode = c.assign_mode, ap = c.autopilot;
  document.querySelectorAll(".settings [data-view]").forEach((b) => b.onclick = async () => { S.view = "areas"; render(); });
  document.querySelectorAll("[data-cut]").forEach((b) => b.onclick = () => { cut = b.dataset.cut; document.querySelectorAll("[data-cut]").forEach((x) => x.classList.toggle("on", x === b)); $("sCut").previousElementSibling.textContent = cut === "percent" ? "Percent you keep" : "Amount you keep";
    /* Switching kind clears the number: $1.50 was being saved as 1.50% (Muse #26). */
    if (b.dataset.cut !== (S.company.cut_type === "percent" ? "percent" : "fixed")) { $("sCut").value = ""; $("sCut").placeholder = cut === "percent" ? "e.g. 10 (%)" : "e.g. 1.50 ($)"; $("sCut").focus(); }
    else $("sCut").value = cut === "percent" ? S.company.cut_value / 100 : (S.company.cut_value / 100).toFixed(2); });
  document.querySelectorAll("[data-mode]").forEach((b) => b.onclick = () => { mode = b.dataset.mode; document.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("on", x === b));
    $("offerBox").hidden = mode !== "offer"; $("modeHint").textContent = mode === "offer" ? "The driver gets an offer and has a few seconds to take it." : "The job goes straight to the driver, who taps Got it."; });
  $("sAp").onclick = () => { ap = !ap; $("sAp").classList.toggle("on", ap); $("sAp").setAttribute("aria-checked", ap); };
  $("sSave").onclick = async () => {
    const v = (id) => $(id) ? $(id).value.trim() : "";
    if (!v("sCut")) { toast(cut === "percent" ? "Enter the percent you keep." : "Enter the amount you keep."); $("sCut").focus(); return; }
    if (cut === "percent" && !(num(v("sCut")) >= 0 && num(v("sCut")) <= 100)) { toast("Your cut must be between 0% and 100%."); $("sCut").focus(); return; }
    const cutV = cut === "percent" ? Math.round((num(v("sCut")) ?? -1) * 100) : dollars(v("sCut"));
    const p = { name: v("sName"), contact_name: v("sCn"), contact_email: v("sCe"), contact_phone: v("sCp"),
      base_cents: dollars(v("sB")), base_km: num(v("sK")), per_km_cents: dollars(v("sP")), cut_type: cut, cut_value: cutV,
      assign_mode: mode, autopilot: ap, offer_seconds: parseInt(v("sOs"), 10), alert_minutes: parseInt(v("sAm"), 10), seen_alert_seconds: parseInt(v("sSa"), 10) };
    const bad = [["base_cents", "base price"], ["base_km", "km covered"], ["per_km_cents", "price per extra km"], ["cut_value", "your cut"], ["offer_seconds", "offer seconds"], ["alert_minutes", "no-driver warning"], ["seen_alert_seconds", "not-seen warning"]]
      .find(([k]) => p[k] == null || Number.isNaN(p[k]) || p[k] < 0);
    if (bad) { $("sErr").innerHTML = `<p class="err">Check the ${bad[1]}.</p>`; return; }
    if (cut === "percent" && cutV > 10000) { $("sErr").innerHTML = `<p class="err">Your cut cannot be more than 100%.</p>`; return; }
    /* Said plainly instead of keeping the old number without a word (Muse #7: 0 saved as "Settings saved"). */
    if ($("sMq")) {
      const mq = v("sMq"), ld = v("sLead");
      if (!/^\d+$/.test(mq) || +mq < 1 || +mq > 10) { $("sErr").innerHTML = `<p class="err">Most jobs per driver must be a whole number from 1 to 10.</p>`; $("sMq").focus(); return; }
      if (!/^\d+$/.test(ld) || +ld > 120) { $("sErr").innerHTML = `<p class="err">Minutes before ready must be a whole number from 0 to 120.</p>`; $("sLead").focus(); return; }
    }
    try {
      S.company = await D.rpc("company_update", { p_company: S.cid, p });
      if ($("sMq")) await D.rpc("company_set_dispatch", { p_company: S.cid, p_max_queue: parseInt(v("sMq"), 10), p_lead_minutes: parseInt(v("sLead"), 10) });
      $("sErr").innerHTML = ""; toast("Settings saved."); await loadCompany(); render();
    } catch (e) { $("sErr").innerHTML = `<div class="note note-err" role="alert">${esc(e.message)}</div>`; }
  };
  $("dispBtn").onclick = async () => { const e = $("dispIn").value.trim(); if (!e) return $("dispIn").focus();
    try { await D.rpc("company_add_dispatcher", { p_company: S.cid, p_email: e }); $("dispIn").value = ""; toast("Added. They can sign in to Dispatch now."); } catch (er) { toast(er.message); } };
}

/* ---------- service areas ---------- */
let areaMap = null, areaSave = null;
function areasHtml() {
  const c = S.company;
  return `<div class="page-head"><button class="icon-btn" data-view="settings" type="button" aria-label="Back to settings">${icon("left")}</button><h1>Service areas</h1></div>
    <p class="hint">${owner() ? "Tap a postal area to deliver there. Tap it again to stop. Changes save right away." : "The postal areas your company delivers to."} Restaurants and customers see the same map.</p>
    <div id="areaMapBox" style="margin-top:12px"></div>
    ${owner() ? `<div class="radius" id="radiusRow" hidden><span class="label">Turn on every area within</span>${[3, 5, 10, 15, 25].map((k) => `<button class="btn btn-s" data-km="${k}" type="button">${k} km</button>`).join("")}
      <span class="hint" style="flex-basis:100%">Measured from the middle of the map. Move the map first.</span></div>` : ""}
    <h2 style="margin-top:20px">Served <span class="muted" id="areaCount">${(c.areas || []).length}</span></h2>
    <div class="chips" id="areaChips"></div>
    ${owner() ? `<div class="row" style="margin-top:12px"><input id="areaIn" type="text" maxlength="3" placeholder="Add one, like B4C" autocapitalize="characters" class="grow" aria-label="Postal area to add"><button class="btn btn-s" id="areaAdd" type="button">Add</button></div>` : ""}
    <div id="areaErr"></div>`;
}
function drawChips(list) {
  $("areaCount").textContent = list.length;
  $("areaChips").innerHTML = list.map((a) => `<span class="chip">${esc(a)}${owner() ? `<button data-rm="${esc(a)}" type="button" aria-label="Stop serving ${esc(a)}">${icon("x")}</button>` : ""}</span>`).join("") || `<span class="hint">None yet.</span>`;
  document.querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => setAreas(list.filter((x) => x !== b.dataset.rm)));
}
function setAreas(list) {
  list = [...new Set(list)].sort();
  if (!list.length) { $("areaErr").innerHTML = `<p class="err">Keep at least one area.</p>`; if (areaMap) areaMap.set(S.company.areas); return; }
  $("areaErr").innerHTML = "";
  S.company.areas = list; drawChips(list); if (areaMap) areaMap.set(list);
  clearTimeout(areaSave);
  areaSave = setTimeout(async () => {
    try { S.company.areas = await D.rpc("company_set_areas", { p_company: S.cid, p_areas: list }); toast("Saved."); }
    catch (e) { $("areaErr").innerHTML = `<div class="note note-err" role="alert">${esc(e.message)}</div>`; }
  }, 700);
}
async function bindAreas() {
  document.querySelectorAll(".page-head [data-view]").forEach((b) => b.onclick = () => { S.view = "settings"; render(); });
  drawChips(S.company.areas || []);
  const add = $("areaAdd");
  if (add) add.onclick = () => { const v = $("areaIn").value.trim().toUpperCase();
    if (!/^[A-Z]\d[A-Z]$/.test(v)) { $("areaErr").innerHTML = `<p class="err">Type the first 3 characters of a postal code, like B4C.</p>`; return; }
    $("areaIn").value = ""; setAreas([...(S.company.areas || []), v]); };
  if (areaMap) { areaMap.destroy(); areaMap = null; }
  const box = $("areaMapBox"), el = document.createElement("div"); el.className = "areamap"; box.appendChild(el);
  areaMap = await window.DeliveryAreas.mount({ el, served: S.company.areas || [], editable: owner(), onChange: setAreas });
  if (!areaMap) { box.innerHTML = `<p class="note">${window.DUI.canMap() ? "The postal area map is not ready yet." : "The map cannot show on this device."} Add areas by typing them below.</p>`; return; }
  const rr = $("radiusRow"); if (rr) rr.hidden = false;
  document.querySelectorAll("[data-km]").forEach((b) => b.onclick = () => { const n = areaMap.radius(Number(b.dataset.km)); toast(n ? `Turned on ${n} more area${n > 1 ? "s" : ""}.` : "All areas inside that distance are already on."); });
}

/* ---------- start ---------- */
{ const le = D.linkError && D.linkError(); if (le) S.error = le; }
const link = D.takeLinkSession();
if (link && link.type === "recovery") window.DUI.recoveryScreen($("root"), refresh);
else { render(); refresh(); }
/* The board also refreshes in a tab that is in the background, every 30 s instead of every 6 s, so a
   new job is already there when the dispatcher looks (Dec 22: it showed only after a reload). */
let boardTick = 0;
setInterval(async () => {
  boardTick++;
  if (document.hidden && boardTick % 5) return;
  if (D.signedIn() && S.cid && S.view === "board" && !S.busy && !sheetOpen()) { await loadView(); if (!sheetOpen()) render(); }
}, 6000);
/* Coming back to the tab refreshes the page, but never Settings or Areas: the redraw threw away what
   the owner had typed (Dec 22, Muse: an emptied Percent cut came back as Fixed $1.50 and saved). */
const formView = () => ["settings", "areas"].includes(S.view);
window.addEventListener("focus", () => { if (D.signedIn() && !formView()) refresh(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && D.signedIn() && !formView()) refresh(); });
