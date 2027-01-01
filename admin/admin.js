/* Delivery admin — Noor approves, rejects and suspends delivery companies. */
"use strict";
const VERSION = "0.10.0"; window.ADMIN_VERSION = VERSION;
const D = window.Delivery, { esc, money, day, icon, toast, sheet, closeSheet, authHtml, bindAuth, phoneTxt, plural } = window.DUI;
const S = { authMode: "signin", error: "", notice: "", tab: "overview", ov: null, ovError: "", list: null, loadError: "", notAdmin: false, busy: "" };
const $ = (id) => document.getElementById(id);
const TABS = [["overview", "Overview"], ["pending", "Waiting"], ["approved", "Approved"], ["other", "Stopped"]];
const JOB_ST = { new: "Needs a driver", offering: "Offering", assigned: "Assigned", at_restaurant: "At restaurant", picked_up: "On the way", delivered: "Delivered", cancelled: "Cancelled", cannot_cover: "Not covered" };
const STATUS = { pending: ["Waiting for you", "amber"], approved: ["Approved", "green"], rejected: ["Rejected", "red"], suspended: ["Suspended", "red"] };

const missing = (e) => /could not find|does not exist|schema cache/i.test(e.message);
async function load() {
  if (window.PB_AREA && window.PB_AREA() !== "delivery") return;
  try { S.list = await D.rpc("admin_list_companies", { p_status: null }); S.loadError = ""; S.notAdmin = false; }
  catch (e) { if (/cannot do that|not allowed|admin/i.test(e.message)) S.notAdmin = true; else S.loadError = e.message; }
  if (!S.notAdmin && S.tab === "overview") {
    try { S.ov = await D.rpc("admin_overview"); S.ovError = ""; } catch (e) { S.ovError = missing(e) ? "The overview is being set up. Check back soon." : e.message; }
    try { S.settings = await D.rpc("admin_settings"); } catch (e) { S.settings = null; }
  }
  if (!document.getElementById("sheetBg")) render();
}
/* Job rows open a details sheet (Muse #30). Rows are kept here by number, so no job data sits in the page. */
const JOB_ROWS = [];
function jobRow(j, showCo) {
  const n = JOB_ROWS.push(j) - 1;
  return `<li><button class="kv job-tap" data-job="${n}" type="button" aria-label="Job ${esc(j.order_code)}, ${esc(JOB_ST[j.status] || j.status)}">
    <span><b>${esc(j.order_code)}</b> · ${esc(j.restaurant)}${showCo ? ` → ${esc(j.company)}` : ""}<br>
    <span class="hint">${esc(day(j.at))}${j.driver ? " · " + esc(j.driver) : ""}</span></span>
    <span class="num">${esc(JOB_ST[j.status] || j.status)}<br><span class="hint">${money(j.price_cents || 0)}</span></span></button></li>`;
}
function bindJobRows(companyName) {
  document.querySelectorAll("[data-job]").forEach((b) => b.onclick = () => {
    const j = JOB_ROWS[+b.dataset.job]; if (!j) return;
    const co = j.company || companyName || "";
    const c = (S.list || []).find((x) => x.name === co);
    const when = new Date(j.at).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    sheet(`<h2>Order ${esc(j.order_code)}</h2><p class="sub">${esc(JOB_ST[j.status] || j.status)}</p>
      <div class="kv"><span>Restaurant</span><span>${esc(j.restaurant || "")}</span></div>
      <div class="kv"><span>Delivery company</span><span>${esc(co)}</span></div>
      <div class="kv"><span>Driver</span><span>${esc(j.driver || "None yet")}</span></div>
      <div class="kv"><span>Price</span><span>${money(j.price_cents || 0)}${j.tip_cents ? ` + ${money(j.tip_cents)} tip` : ""}</span></div>
      ${j.cut_cents != null ? `<div class="kv"><span>Company keeps</span><span>${money(j.cut_cents)}</span></div>
      <div class="kv"><span>Driver gets</span><span>${money(j.pay_cents || 0)}${j.tip_cents ? `<br><span class="hint">includes the ${money(j.tip_cents)} tip</span>` : ""}</span></div>` : ""}
      <div class="kv"><span>Sent</span><span>${esc(when)}</span></div>
      ${c ? `<button class="btn btn-s btn-block" id="jobCo" type="button" style="margin-top:14px">Open ${esc(co)}</button>` : ""}`);
    const jc = $("jobCo"); if (jc) jc.onclick = () => detailSheet(c.id);
  });
}
function overviewHtml() {
  const o = S.ov;
  if (S.ovError) return `<p class="empty">${esc(S.ovError)}</p>`;
  if (!o) return `<p class="empty">Loading…</p>`;
  const co = o.companies || {};
  const tile = (n, l, warn) => `<div class="tile ${warn ? "warn" : ""}"><b>${n}</b><span>${l}</span></div>`;
  return `<div class="tiles">
      ${tile(co.pending || 0, "Companies waiting", co.pending)}
      ${tile(co.approved || 0, "Companies approved")}
      ${tile(o.restaurants || 0, "Restaurants connected")}
      ${tile(`${o.drivers_online || 0}<small> / ${o.drivers || 0}</small>`, "Drivers online now")}
      ${tile(o.open_jobs || 0, "Jobs in progress")}
      ${tile(o.waiting_jobs || 0, "Jobs without a driver", o.waiting_jobs)}
      ${tile(o.jobs_today || 0, "Jobs today")}
      ${tile(o.delivered_7d || 0, "Delivered, last 7 days")}
      ${tile(money(o.value_7d_cents || 0), "Delivery fees, last 7 days")}
      ${tile(o.problems_7d || 0, "Cancelled or not covered, 7 days", o.problems_7d)}
    </div>
    ${S.settings ? `<div class="switch" style="margin-top:20px"><span class="grow"><b>Move unclaimed orders</b><br>
      <span class="hint">If a company that is not on autopilot has no driver on an order after ${S.settings.move_after_minutes} minutes, the order goes to the restaurant's next company.</span></span>
      <button class="sw ${S.settings.auto_move ? "on" : ""}" id="moveSw" type="button" role="switch" aria-checked="${!!S.settings.auto_move}" aria-label="Move unclaimed orders"></button></div>
      <div class="field" style="margin-top:8px"><label for="moveMin">Minutes before moving</label>
      <div class="row"><input id="moveMin" type="number" inputmode="numeric" min="2" max="60" value="${esc(S.settings.move_after_minutes)}"><button class="btn btn-s" id="moveSave" type="button">Save</button></div></div>` : ""}
    <h2 style="margin-top:24px">Latest jobs</h2>
    <ul class="list">${(o.recent || []).map((j) => jobRow(j, true)).join("") || `<li class="empty">No jobs yet.</li>`}</ul>`;
}
async function detailSheet(id) {
  const c = S.list.find((x) => x.id === id); if (!c) return;
  sheet(`<h2>${esc(c.name)}</h2><p class="sub">Loading…</p>`);
  let d;
  try { d = await D.rpc("admin_company_detail", { p_company: id }); }
  catch (e) { sheet(`<h2>${esc(c.name)}</h2><p class="sub">${esc(missing(e) ? "Company details are being set up. Check back soon." : e.message)}</p>`); return; }
  sheet(`<h2>${esc(c.name)}</h2><p class="sub">${esc(c.contact_name)} · ${esc(c.contact_email)}</p>
    <h3 class="sub-h">Drivers (${d.drivers.length})</h3>
    <ul class="list">${d.drivers.map((x) => `<li class="kv"><span>${esc(x.name)}</span><span class="badge ${x.online ? "green" : ""}">${x.online ? "Online" : x.joined ? (x.status === "paused" ? "Paused" : "Offline") : "Invited"}</span></li>`).join("") || `<li class="empty">No drivers yet.</li>`}</ul>
    <h3 class="sub-h">Restaurants (${d.restaurants.length})</h3>
    <ul class="list">${d.restaurants.map((x) => `<li class="kv"><span>${esc(x.name)}${x.since ? `<br><span class="hint">since ${esc(day(x.since))}</span>` : ""}</span><span class="badge ${x.status === "connected" ? "green" : x.status === "requested" ? "amber" : "red"}">${esc(x.status === "connected" ? "Connected" : x.status === "requested" ? "Asked to connect" : x.status === "declined" ? "Declined" : "Ended")}</span></li>`).join("") || `<li class="empty">No restaurants yet.</li>`}</ul>
    <h3 class="sub-h">Latest jobs</h3>
    <ul class="list">${d.jobs.map((j) => jobRow(j, false)).join("") || `<li class="empty">No jobs yet.</li>`}</ul>`);
  bindJobRows(c.name);
}
function shown() {
  const l = S.list || [];
  if (S.tab === "pending") return l.filter((c) => c.status === "pending");
  if (S.tab === "approved") return l.filter((c) => c.status === "approved");
  return l.filter((c) => c.status === "rejected" || c.status === "suspended");
}
function price(p) { return p ? `${money(p.base_cents)} for ${esc(p.base_km)} km, then ${money(p.per_km_cents)} a km` : ""; }
function companyHtml(c) {
  const st = STATUS[c.status] || [c.status, ""];
  return `<article class="co">
    <div class="co-head"><div class="grow"><h2>${esc(c.name)}</h2>
      <div class="co-meta"><span>${esc(c.contact_name)} · ${esc(c.contact_email)}${c.contact_phone ? " · " + esc(phoneTxt(c.contact_phone)) : ""}</span>
      <span>Signed up ${esc(day(c.created_at))}${c.approved_at ? ", approved " + esc(day(c.approved_at)) : ""}</span>
      <span>${price(c.price)}</span></div></div>
      <span class="badge ${st[1]}">${esc(st[0])}</span></div>
    ${c.status_reason ? `<p class="note">${esc(c.status_reason)}</p>` : ""}
    <div class="chips">${(c.areas || []).map((a) => `<span class="badge">${esc(a)}</span>`).join("") || `<span class="muted">No areas</span>`}</div>
    <div class="stats"><span><b>${c.drivers}</b> ${c.drivers === 1 ? "driver" : "drivers"}</span><span><b>${c.restaurants}</b> ${c.restaurants === 1 ? "restaurant" : "restaurants"}</span><span><b>${c.jobs_7d}</b> ${c.jobs_7d === 1 ? "job" : "jobs"} this week</span></div>
    <div class="contact"><button class="btn btn-s" data-detail="${esc(c.id)}" type="button">Details</button><a class="btn btn-s" href="mailto:${esc(c.contact_email)}">Email</a>${c.contact_phone ? `<a class="btn btn-s" href="tel:${esc(c.contact_phone.replace(/[^+0-9]/g, ""))}">Call</a>` : ""}</div>
    <div class="switch"><span class="grow"><b>Free for launch</b><br><span class="hint">No platform fee while this is on.</span></span>
      <button class="sw ${c.launch_free ? "on" : ""}" data-free="${esc(c.id)}" type="button" role="switch" aria-checked="${!!c.launch_free}" aria-label="Free for launch, ${esc(c.name)}" ${S.busy ? "disabled" : ""}></button></div>
    <div class="btn-row">
      ${c.status !== "approved" ? `<button class="btn btn-ok" data-approve="${esc(c.id)}" type="button" ${S.busy ? "disabled" : ""}>${c.status === "pending" ? "Approve" : "Approve again"}</button>` : ""}
      ${c.status === "pending" ? `<button class="btn btn-danger" data-reason="rejected" data-id="${esc(c.id)}" type="button">Reject</button>` : ""}
      ${c.status === "approved" ? `<button class="btn btn-danger" data-reason="suspended" data-id="${esc(c.id)}" type="button">Suspend</button>` : ""}
    </div></article>`;
}
function render() {
  if (window.PB_AREA && window.PB_AREA() !== "delivery") return; /* the PlateBy part is on screen */
  const r = $("root");
  if (!D.signedIn()) { r.innerHTML = authHtml("Delivery admin", "For the platform owner only.", S.authMode, S.error, S.notice); bindAuth(S, render, () => { S.list = null; load(); }); return; }
  if (S.notAdmin) {
    r.innerHTML = `<div class="wrap"><h1>Not an admin account</h1>
      <p class="sub" style="margin-top:8px">${esc(D.email())} is signed in, but it is not the platform owner's account.</p>
      <button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:20px">Sign out</button>
      <p class="version">Delivery admin · v${VERSION}</p></div>`;
    $("outBtn").onclick = () => { D.signOut(); S.notAdmin = false; render(); }; return;
  }
  const counts = { overview: 0, pending: 0, approved: 0, other: 0 };
  (S.list || []).forEach((c) => { counts[c.status === "pending" ? "pending" : c.status === "approved" ? "approved" : "other"]++; });
  const list = shown();
  r.innerHTML = `<div class="wrap">
    <div class="top"><span class="brand-mark">${icon("car")}</span><h1 class="grow">${S.tab === "overview" ? "Delivery platform" : "Delivery companies"}</h1>
      <button class="icon-btn" id="menuBtn" type="button" aria-label="Account">${icon("menu")}</button></div>
    <div class="seg" role="tablist">${TABS.map(([k, l]) => `<button class="${S.tab === k ? "on" : ""}" data-tab="${k}" type="button" role="tab" aria-selected="${S.tab === k}">${l}${counts[k] ? " " + counts[k] : ""}</button>`).join("")}</div>
    ${S.loadError ? `<div class="note note-err" role="alert">${esc(S.loadError)} <button class="btn btn-s" id="retryBtn" type="button">Try again</button></div>` : ""}
    ${S.tab === "overview" ? overviewHtml()
      : S.list === null && !S.loadError ? `<p class="empty">Loading…</p>`
      : list.length ? list.map(companyHtml).join("")
      : `<p class="empty">${S.tab === "pending" ? "No companies are waiting." : "None here."}</p>`}
    <p class="version">Delivery admin · v${VERSION}</p></div>`;
  bind();
}
function bind() {
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { S.tab = b.dataset.tab; render(); if (S.tab === "overview") load(); });
  document.querySelectorAll("[data-detail]").forEach((b) => b.onclick = () => detailSheet(b.dataset.detail));
  bindJobRows();
  const saveMove = async (on, mins) => {
    try { await D.rpc("admin_set_auto_move", { p_on: on, p_minutes: mins }); S.settings = { auto_move: on, move_after_minutes: mins }; toast(on ? `Unclaimed orders move after ${mins} minutes.` : "Orders no longer move by themselves."); }
    catch (e) { toast(e.message); }
    render();
  };
  const ms = $("moveSw"); if (ms) ms.onclick = () => saveMove(!S.settings.auto_move, S.settings.move_after_minutes);
  const mv = $("moveSave"); if (mv) mv.onclick = () => { const n = parseInt($("moveMin").value, 10); if (!(n >= 2 && n <= 60)) return toast("Pick between 2 and 60 minutes."); saveMove(S.settings.auto_move, n); };
  const rb = $("retryBtn"); if (rb) rb.onclick = load;
  $("menuBtn").onclick = () => {
    sheet(`<h2>Account</h2><p class="sub">${esc(D.email())}</p><button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:16px">Sign out</button>`);
    $("outBtn").onclick = () => { closeSheet(); D.signOut(); S.list = null; render(); };
  };
  document.querySelectorAll("[data-approve]").forEach((b) => b.onclick = () => setStatus(b.dataset.approve, "approved", null));
  document.querySelectorAll("[data-reason]").forEach((b) => b.onclick = () => askReason(b.dataset.id, b.dataset.reason));
  document.querySelectorAll("[data-free]").forEach((b) => b.onclick = async () => {
    const c = S.list.find((x) => x.id === b.dataset.free); S.busy = "free"; render();
    try { await D.rpc("admin_set_launch_free", { p_company: c.id, p_free: !c.launch_free }); c.launch_free = !c.launch_free; toast(c.launch_free ? "Free for launch is on." : "Free for launch is off."); }
    catch (e) { toast(e.message); }
    S.busy = ""; render();
  });
}
function askReason(id, status) {
  const c = S.list.find((x) => x.id === id), verb = status === "rejected" ? "Reject" : "Suspend";
  sheet(`<h2>${verb} ${esc(c.name)}?</h2>
    <p class="sub">${status === "rejected" ? "They will see this reason in their dispatch app." : "They stop getting new jobs until you approve them again. They will see this reason."}</p>
    <div class="field"><label for="reasonIn">Reason</label><textarea id="reasonIn" maxlength="300"></textarea></div>
    <div id="reasonErr"></div>
    <div class="btn-row" style="margin-top:16px"><button class="btn btn-s" id="noBtn" type="button">Keep</button>
      <button class="btn btn-danger" id="yesBtn" type="button">${verb}</button></div>`);
  $("noBtn").onclick = closeSheet;
  $("yesBtn").onclick = async () => {
    const reason = $("reasonIn").value.trim();
    if (reason.length < 3) { $("reasonErr").innerHTML = `<p class="err">Write a short reason.</p>`; $("reasonIn").focus(); return; }
    closeSheet(); setStatus(id, status, reason);
  };
}
async function setStatus(id, status, reason) {
  S.busy = id; render();
  try {
    await D.rpc("admin_set_company_status", { p_company: id, p_status: status, p_reason: reason });
    toast(status === "approved" ? "Approved. They can start taking jobs." : status === "rejected" ? "Rejected." : "Suspended.");
    await load();
  } catch (e) { toast(e.message); }
  S.busy = ""; render();
}

{ const le = D.linkError && D.linkError(); if (le) S.error = le; }
const link = D.takeLinkSession();
if (link && link.type === "recovery") window.DUI.recoveryScreen($("root"), () => { render(); load(); });
else { render(); if (D.signedIn()) load(); }
window.DeliveryAdmin = { show() { render(); if (D.signedIn()) load(); } };
/* Coming back from the delivery sign-in: stay on Delivery. */
if (window.PlateByAdmin) window.PlateByAdmin.start();
setInterval(() => { if (D.signedIn() && !S.notAdmin && !document.getElementById("sheetBg")) load(); }, 30000);
