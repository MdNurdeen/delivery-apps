/* Delivery admin — Noor approves, rejects and suspends delivery companies. */
"use strict";
const VERSION = "0.3.2";
const D = window.Delivery, { esc, money, day, icon, toast, sheet, closeSheet, authHtml, bindAuth } = window.DUI;
const S = { authMode: "signin", error: "", notice: "", tab: "pending", list: null, loadError: "", notAdmin: false, busy: "" };
const $ = (id) => document.getElementById(id);
const TABS = [["pending", "Waiting"], ["approved", "Approved"], ["other", "Stopped"]];
const STATUS = { pending: ["Waiting for you", "amber"], approved: ["Approved", "green"], rejected: ["Rejected", "red"], suspended: ["Suspended", "red"] };

async function load() {
  try { S.list = await D.rpc("admin_list_companies", { p_status: null }); S.loadError = ""; S.notAdmin = false; }
  catch (e) { if (/cannot do that|not allowed|admin/i.test(e.message)) S.notAdmin = true; else S.loadError = e.message; }
  render();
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
      <div class="co-meta"><span>${esc(c.contact_name)} · ${esc(c.contact_email)}${c.contact_phone ? " · " + esc(c.contact_phone) : ""}</span>
      <span>Signed up ${esc(day(c.created_at))}${c.approved_at ? ", approved " + esc(day(c.approved_at)) : ""}</span>
      <span>${price(c.price)}</span></div></div>
      <span class="badge ${st[1]}">${esc(st[0])}</span></div>
    ${c.status_reason ? `<p class="note">${esc(c.status_reason)}</p>` : ""}
    <div class="chips">${(c.areas || []).map((a) => `<span class="badge">${esc(a)}</span>`).join("") || `<span class="muted">No areas</span>`}</div>
    <div class="stats"><span><b>${c.drivers}</b> drivers</span><span><b>${c.restaurants}</b> restaurants</span><span><b>${c.jobs_7d}</b> jobs this week</span></div>
    <div class="contact"><a class="btn btn-s" href="mailto:${esc(c.contact_email)}">Email</a>${c.contact_phone ? `<a class="btn btn-s" href="tel:${esc(c.contact_phone.replace(/[^+0-9]/g, ""))}">Call</a>` : ""}</div>
    <div class="switch"><span class="grow"><b>Free for launch</b><br><span class="hint">No platform fee while this is on.</span></span>
      <button class="sw ${c.launch_free ? "on" : ""}" data-free="${esc(c.id)}" type="button" role="switch" aria-checked="${!!c.launch_free}" aria-label="Free for launch, ${esc(c.name)}" ${S.busy ? "disabled" : ""}></button></div>
    <div class="btn-row">
      ${c.status !== "approved" ? `<button class="btn btn-ok" data-approve="${esc(c.id)}" type="button" ${S.busy ? "disabled" : ""}>${c.status === "pending" ? "Approve" : "Approve again"}</button>` : ""}
      ${c.status === "pending" ? `<button class="btn btn-danger" data-reason="rejected" data-id="${esc(c.id)}" type="button">Reject</button>` : ""}
      ${c.status === "approved" ? `<button class="btn btn-danger" data-reason="suspended" data-id="${esc(c.id)}" type="button">Suspend</button>` : ""}
    </div></article>`;
}
function render() {
  const r = $("root");
  if (!D.signedIn()) { r.innerHTML = authHtml("Delivery admin", "For the platform owner only.", S.authMode, S.error, S.notice); bindAuth(S, render, () => { S.list = null; load(); }); return; }
  if (S.notAdmin) {
    r.innerHTML = `<div class="wrap"><h1>Not an admin account</h1>
      <p class="sub" style="margin-top:8px">${esc(D.email())} is signed in, but it is not the platform owner's account.</p>
      <button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:20px">Sign out</button>
      <p class="version">Delivery admin · v${VERSION}</p></div>`;
    $("outBtn").onclick = () => { D.signOut(); S.notAdmin = false; render(); }; return;
  }
  const counts = { pending: 0, approved: 0, other: 0 };
  (S.list || []).forEach((c) => { counts[c.status === "pending" ? "pending" : c.status === "approved" ? "approved" : "other"]++; });
  const list = shown();
  r.innerHTML = `<div class="wrap">
    <div class="top"><span class="brand-mark">${icon("car")}</span><h1 class="grow">Delivery companies</h1>
      <button class="icon-btn" id="menuBtn" type="button" aria-label="Account">${icon("menu")}</button></div>
    <div class="seg" role="tablist">${TABS.map(([k, l]) => `<button class="${S.tab === k ? "on" : ""}" data-tab="${k}" type="button" role="tab" aria-selected="${S.tab === k}">${l}${counts[k] ? " " + counts[k] : ""}</button>`).join("")}</div>
    ${S.loadError ? `<div class="note note-err" role="alert">${esc(S.loadError)} <button class="btn btn-s" id="retryBtn" type="button">Try again</button></div>` : ""}
    ${S.list === null && !S.loadError ? `<p class="empty">Loading…</p>`
      : list.length ? list.map(companyHtml).join("")
      : `<p class="empty">${S.tab === "pending" ? "No companies are waiting." : "None here."}</p>`}
    <p class="version">Delivery admin · v${VERSION}</p></div>`;
  bind();
}
function bind() {
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { S.tab = b.dataset.tab; render(); });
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

const link = D.takeLinkSession();
if (link && link.type === "recovery") window.DUI.recoveryScreen($("root"), () => { render(); load(); });
else { render(); if (D.signedIn()) load(); }
setInterval(() => { if (D.signedIn() && !S.notAdmin && !document.getElementById("sheetBg")) load(); }, 30000);
