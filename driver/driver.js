/* Driver app — join with the company's code, go online, follow the job queue,
   deliver with proof, and see what the company owes. The customer's phone
   number never reaches this app. */
"use strict";
const VERSION = "0.4.11";
const D = window.Delivery, { esc, money, clock, day, minsFrom, icon, toast, sheet, closeSheet, sheetOpen, authHtml, bindAuth } = window.DUI;
const $ = (id) => document.getElementById(id);
const S = { authMode: "signin", error: "", notice: "", me: null, notDriver: false, jobs: null, money: null,
  tab: "jobs", loadError: "", busy: "", lastPing: 0, pos: null, watch: null, wake: null };

/* ---------- data ---------- */
async function loadMe() {
  try { S.me = await D.rpc("driver_me"); S.notDriver = false; S.paused = null; S.loadError = ""; S.newCode = false; try { localStorage.removeItem(JOINED); } catch (e) {} }
  catch (e) {
    if (/active driver|cannot do that/i.test(e.message)) {
      S.me = null;
      /* Paused by the company is not "not a driver" (Muse #9): show who paused them, not the join screen. */
      try { const st = await D.rpc("driver_standing"); S.paused = st && st.status === "paused" ? st : null; } catch (er) { S.paused = null; }
      S.notDriver = !S.paused;
    } else S.loadError = e.message;
  }
}
async function loadJobs() {
  try { S.jobs = await D.rpc("driver_jobs"); S.loadError = ""; } catch (e) { S.loadError = e.message; }
}
async function loadTrips(more) {
  try {
    const before = more && S.trips && S.trips.length ? S.trips[S.trips.length - 1].at : null;
    const page = await D.rpc("driver_trips", { p_before: before, p_limit: 30 });
    S.trips = more ? (S.trips || []).concat(page || []) : (page || []);
    S.tripsDone = !page || page.length < 30; S.tripsError = "";
  } catch (e) { S.tripsError = /could not find|does not exist|schema cache/i.test(e.message) ? "Trip history is being set up. Check back soon." : e.message; }
}
async function loadMoney() {
  try { S.money = await D.rpc("driver_money"); } catch (e) { S.loadError = e.message; }
}
async function refresh() {
  if (!D.signedIn()) return render();
  await loadMe();
  if (S.me) { await loadJobs(); if (S.tab === "money") await loadMoney(); if (S.tab === "trips" && !S.trips) await loadTrips(); noticeNew(); }
  if (S.me && S.me.online) startTracking(); else stopTracking();
  if (!sheetOpen()) render();
}

/* ---------- new-job alerts: sound, vibration, banner, phone notification ---------- */
let known = null, actx = null, ringTimer = null;
function armSound() {
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch (e) {}
}
["pointerdown", "touchend", "keydown"].forEach((ev) => document.addEventListener(ev, armSound, { passive: true }));
/* Phones allow sound only after a tap and mute it again in the background, so ask for a tap whenever it is blocked. */
/* No sound bar: the first tap anywhere turns sound on (like Roadmate). If sound is still locked, a phone notification rings instead. */
function soundGate() { const b = document.getElementById("soundGate"); if (b) b.remove(); }
/* Try sound straight away: installed apps and browsers that know this site allow it without a tap.
   Otherwise the first tap anywhere turns it on quietly; the bar only shows if no tap comes within a few seconds. */
armSound();
var gateReady = false; setTimeout(() => { gateReady = true; soundGate(); }, 6000);
setInterval(soundGate, 2000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) armSound(); setTimeout(soundGate, 300); });
function ringOnce() {
  try { if (navigator.vibrate) navigator.vibrate([350, 150, 350, 150, 350]); } catch (e) {}
  if (!actx) return;
  try {
    if (actx.state === "suspended") actx.resume();
    const t = actx.currentTime;
    [[988, 0], [1319, 0.18], [1760, 0.36], [988, 0.9], [1319, 1.08], [1760, 1.26]].forEach(([f, at]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "triangle"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.5, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.3);
      o.connect(g).connect(actx.destination); o.start(t + at); o.stop(t + at + 0.32);
    });
  } catch (e) {}
}
function stopRing() { clearInterval(ringTimer); ringTimer = null; }
function noticeNew() {
  const q = (S.jobs && S.jobs.queue) || [], offers = (S.jobs && S.jobs.offers) || [];
  const now = new Set([...q.map((j) => "j" + j.id), ...offers.map((o) => "o" + o.id)]);
  const unseen = q.some((j) => !j.seen && (j.status === "assigned" || j.status === "offering")) || offers.length > 0;
  if (known && S.me && S.me.online) {
    const fresh = [...now].filter((k) => !known.has(k));
    if (fresh.length) {
      const o = offers.find((x) => fresh.includes("o" + x.id)), j = q.find((x) => fresh.includes("j" + x.id));
      const line = o ? "New offer: " + ((o.pickup || {}).name || "a delivery") : "New job: " + ((j && (j.pickup || {}).name) || "a delivery");
      ringOnce(); toast(line);
      if ((document.hidden || !actx || actx.state !== "running") && "Notification" in window && Notification.permission === "granted" && navigator.serviceWorker) {
        navigator.serviceWorker.ready.then((r) => r.showNotification("Driver", { body: line, tag: "job", renotify: true, icon: "icon-192.png" })).catch(() => {});
      }
    }
  }
  /* Keep ringing every 20 s until the driver taps Got it or answers the offer. */
  if (S.me && S.me.online && unseen) { if (!ringTimer) ringTimer = setInterval(() => { if (!document.hidden) ringOnce(); }, 20000); }
  else stopRing();
  known = now;
}
async function askNotify() {
  if (!("Notification" in window) || Notification.permission !== "default") return;
  try { await Notification.requestPermission(); } catch (e) {}
}

/* ---------- location while online ---------- */
function startTracking() {
  if (S.watch != null || !navigator.geolocation) return;
  S.watch = navigator.geolocation.watchPosition((p) => {
    S.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }; drawMap();
    if (Date.now() - S.lastPing < 12000) return;
    S.lastPing = Date.now();
    D.rpc("driver_ping", { p_lat: S.pos.lat, p_lng: S.pos.lng, p_heading: p.coords.heading, p_speed: p.coords.speed, p_accuracy: p.coords.accuracy }).catch(() => {});
  }, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  if ("wakeLock" in navigator && !S.wake) navigator.wakeLock.request("screen").then((w) => { S.wake = w; w.addEventListener("release", () => { S.wake = null; }); }).catch(() => {});
}
function stopTracking() {
  if (S.watch != null) { navigator.geolocation.clearWatch(S.watch); S.watch = null; }
  if (S.wake) { S.wake.release().catch(() => {}); S.wake = null; }
}
let lastLocErr = 0; // 1 = blocked for this site, 2 = no location from the phone, 3 = too slow
function hereOnce() {
  return new Promise((ok) => {
    if (!navigator.geolocation) { lastLocErr = 2; return ok(null); }
    navigator.geolocation.getCurrentPosition((p) => { lastLocErr = 0; ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); },
      (e) => { lastLocErr = (e && e.code) || 2; ok(null); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
}
/* Go online needs location. Once a browser has blocked it, the page cannot ask again, so the
   driver is shown how to allow it for this phone (Noor, Dec 22: "no option to allow location"). */
function locationHelp() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && "ontouchend" in document);
  const blocked = lastLocErr === 1;
  const steps = !blocked
    ? `<ol class="steps"><li>Turn on Location in your phone's settings.</li><li>Go outside or near a window if you are indoors.</li><li>Come back and tap Try again.</li></ol>`
    : ios
    ? `<ol class="steps"><li>Open the <b>Settings</b> app, then <b>Privacy &amp; Security</b>, then <b>Location Services</b>. Make sure it is on.</li>
        <li>In the same list, tap your browser (<b>Safari Websites</b> or <b>Chrome</b>) and choose <b>While Using the App</b>.</li>
        <li>In Safari, tap <b>aA</b> in the address bar, then <b>Website Settings</b>, then set <b>Location</b> to <b>Allow</b>.</li>
        <li>Come back and tap Try again.</li></ol>`
    : `<ol class="steps"><li>Tap the icon at the left of the address bar (a lock or two sliders).</li>
        <li>Tap <b>Permissions</b> or <b>Site settings</b>, then set <b>Location</b> to <b>Allow</b>.</li>
        <li>If Location is greyed out, turn on Location in your phone's settings first.</li>
        <li>Come back and tap Try again.</li></ol>`;
  sheet(`<h2>${blocked ? "Location is blocked for this app" : "We could not find your location"}</h2>
    <p class="sub">Dispatch needs to see where you are while you are online. It is shared with your company only while you are online.</p>
    ${steps}
    <button class="btn btn-go btn-big btn-block" id="locRetry" type="button" style="margin-top:14px">Try again</button>`);
  const b = $("locRetry");
  if (b) b.onclick = () => { closeSheet(); const on = $("onlineBtn"); if (on) on.click(); };
}

/* ---------- views ---------- */
const nav = (lat, lng, addr) => lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(lat + "," + lng)}`
  : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addr || "")}`;
const tel = (p) => String(p || "").replace(/[^+0-9]/g, "");
function payChip(j) {
  return `<span class="pay">${money(j.pay_cents)}${j.tip_cents ? `<small>includes ${money(j.tip_cents)} tip</small>` : ""}</span>`;
}
function readyLine(j) {
  if (!j.ready_at) return "";
  const m = minsFrom(j.ready_at);
  return m > 0 ? `Ready at ${clock(j.ready_at)}, in ${m} min` : `Ready since ${clock(j.ready_at)}`;
}
function currentJob(j) {
  const p = j.pickup || {}, d = j.dropoff || {};
  const toCustomer = j.status === "picked_up";
  let body = "";
  if (!j.seen && j.status === "assigned") {
    body = `<p class="step-label">New job · ${esc(j.order_code)}</p>
      <div class="offer-top">${payChip(j)}<span class="offer-km">${j.distance_km ? `${Number(j.distance_km).toFixed(1)} km` : "Distance unknown"}</span></div>
      <ol class="offer-route">
        <li><span class="label">Pick up</span><b>${esc(p.name)}</b><span class="hint">${esc(p.address || "")}</span>${j.ready_at ? `<span class="hint">${esc(readyLine(j))}</span>` : ""}</li>
        <li><span class="label">Deliver to</span><b>${esc(d.address || "")}</b></li></ol>
      <button class="btn btn-go btn-block got-it" data-act="gotit" type="button" style="margin-top:16px">Got it</button>`;
  } else if (!toCustomer) {
    const here = j.status === "at_restaurant";
    body = `<p class="step-label">${here ? "At the restaurant" : "Pick up from"}</p>
      <div class="place"><b>${esc(p.name)}</b><span>${esc(p.address || "")}</span></div>
      ${j.ready_at ? `<p class="hint" style="margin-top:6px">${esc(readyLine(j))}</p>` : ""}
      ${here ? `<div class="say"><span class="hint">Say this code at the counter</span><b>${esc(j.handoff_code)}</b><span class="hint">Order ${esc(j.order_code)}${j.bag_count ? ` · ${j.bag_count} bag${j.bag_count > 1 ? "s" : ""}` : ""}</span></div>` : ""}
      ${j.dispatch_note ? `<p class="note-line">${esc(j.dispatch_note)}</p>` : ""}
      ${payChip(j)}
      <div class="btn-row">
        ${here ? "" : `<a class="btn btn-s" href="${esc(nav(p.lat, p.lng, p.address))}" target="_blank" rel="noopener">${icon("map")}Directions</a>`}
        ${p.phone ? `<a class="btn btn-s" href="tel:${esc(tel(p.phone))}">${icon("phone")}Call</a>` : ""}
      </div>
      <button class="btn btn-go btn-big btn-block" data-act="${here ? "picked" : "arrived"}" type="button" style="margin-top:12px">${here ? "I have the food" : "I am at the restaurant"}</button>`;
  } else {
    body = `<p class="step-label">Deliver to</p>
      <div class="place"><b>${esc(d.first_name || "Customer")}</b><span>${esc(d.address || "")}${d.unit ? ", unit " + esc(d.unit) : ""}</span></div>
      ${d.notes ? `<p class="note-line">${esc(d.notes)}</p>` : ""}
      <p class="hint" style="margin-top:8px">${d.handoff_mode === "door" ? "Leave it at the door and take a photo." : "Hand it to the customer."}</p>
      ${payChip(j)}
      <div class="btn-row"><a class="btn btn-s" href="${esc(nav(d.lat, d.lng, d.address))}" target="_blank" rel="noopener">${icon("map")}Directions</a></div>
      <button class="btn btn-go btn-big btn-block" data-act="deliver" type="button" style="margin-top:12px">Delivered</button>`;
  }
  return `<section class="job" data-job="${esc(j.id)}">
    <div class="job-head"><span class="code grow">${esc(j.order_code)}</span>${j.distance_km ? `<span class="hint">${Number(j.distance_km).toFixed(1)} km</span>` : ""}
      <button class="icon-btn" data-act="more" type="button" aria-label="More for ${esc(j.order_code)}">${icon("menu")}</button></div>
    ${body}</section>`;
}
function offerHtml(o) {
  const left = Math.max(0, Math.round((new Date(o.expires_at).getTime() - Date.now()) / 1000));
  /* Pay and distance first, then where from and where to (Muse #6). */
  const to = [o.dropoff_street, o.dropoff_area].filter(Boolean).join(", ") || "nearby";
  return `<section class="offer" data-offer="${esc(o.id)}">
    <div class="row"><b class="grow">New job${o.order_code ? " · " + esc(o.order_code) : ""}</b><span class="timer" data-expires="${esc(o.expires_at)}">${left}s</span></div>
    <div class="offer-top">${payChip(o)}<span class="offer-km">${o.distance_km ? `${Number(o.distance_km).toFixed(1)} km` : "Distance unknown"}</span></div>
    <ol class="offer-route">
      <li><span class="label">Pick up</span><b>${esc(o.pickup_name)}</b>${o.ready_at ? `<span class="hint">${esc(readyLine(o))}</span>` : ""}</li>
      <li><span class="label">Deliver to</span><b>${esc(to)}</b></li></ol>
    <div class="btn-row"><button class="btn btn-s" data-offer-no="${esc(o.id)}" type="button">Pass</button>
      <button class="btn btn-go" data-offer-yes="${esc(o.id)}" type="button">Take it</button></div></section>`;
}
function jobsView() {
  const me = S.me, q = (S.jobs && S.jobs.queue) || [], offers = (S.jobs && S.jobs.offers) || [];
  if (!me.online) return `<div class="offline-hero"><h2>You are offline</h2>
      <p class="sub">Go online to get jobs from ${esc(me.company)}.</p>
      <button class="go-pill" id="onlineBtn" type="button"><span class="live-dot" aria-hidden="true"></span>GO ONLINE</button>
      <p class="hint" style="margin-top:12px">Your location is shared with ${esc(me.company)} only while you are online.</p></div>`;
  const [first, ...rest] = q;
  return `${offers.map(offerHtml).join("")}
    ${first ? currentJob(first) : offers.length ? "" : `<div class="empty"><h2>Waiting for a job</h2><p class="hint" style="margin-top:6px">${me.assign_mode === "offer" ? "Offers show up here." : "New jobs show up here."} Keep this screen open.</p></div>`}
    ${rest.length ? `<h2 style="margin-top:24px">Next</h2><ul class="list">${rest.map((j) => `<li class="next">
      <span class="grow"><b>${esc(j.order_code)}</b> · ${esc((j.pickup || {}).name)}<br><span class="hint">${esc(readyLine(j))}</span></span>
      ${j.seen ? `<span class="badge">Seen</span>` : `<button class="btn btn-go" data-gotit="${esc(j.id)}" type="button">Got it</button>`}</li>`).join("")}</ul>` : ""}
    ${q.length ? "" : `<button class="go-pill off" id="offlineBtn" type="button" style="margin-top:20px">GO OFFLINE</button>`}`;
}
function moneyView() {
  const m = S.money;
  if (!m) return `<p class="empty">Loading…</p>`;
  const wk = m.week_jobs || [], earned = wk.reduce((s, j) => s + (j.pay_cents || 0), 0), tips = wk.reduce((s, j) => s + (j.tip_cents || 0), 0);
  const due = (m.payments || []).filter((p) => p.status === "recorded");
  return `<h1 class="page-title">Money</h1>
    <div class="owed-card"><span>${esc(S.me.company)} owes you</span><b>${money(m.owed_cents)}</b><span class="hint">Your company pays you directly. Confirm each payment below when you get it.</span></div>
    <div class="stat-row"><div class="stat"><b>${wk.length}</b><span>Deliveries this week</span></div>
      <div class="stat"><b>${money(earned)}</b><span>Earned this week</span></div>
      <div class="stat"><b>${money(tips)}</b><span>Tips this week</span></div></div>
    ${due.length ? `<div class="note" style="margin-top:16px"><b>${due.length === 1 ? "A payment needs" : due.length + " payments need"} your answer.</b> Did you get it?</div>` : ""}
    <div class="section"><h2>Payments from ${esc(S.me.company)}</h2>
      <ul class="list">${(m.payments || []).map((p) => `<li class="kv"><span><b>${money(p.amount_cents)}</b> · ${p.method === "etransfer" ? "E-transfer" : p.method === "cash" ? "Cash" : "Other"}<br><span class="hint">${esc(day(p.at))}</span></span>
        ${p.status === "recorded" ? `<span class="pay-acts"><button class="btn btn-s" data-pay-no="${esc(p.id)}" type="button">Not received</button><button class="btn btn-ok" data-pay-yes="${esc(p.id)}" type="button">Got it</button></span>`
          : `<span class="badge ${p.status === "confirmed" ? "green" : "red"}">${p.status === "confirmed" ? "Confirmed" : "Not received"}</span>`}</li>`).join("") || `<li class="empty">No payments recorded yet.</li>`}</ul></div>
    <div class="section"><h2>This week's deliveries</h2>
      <ul class="list">${wk.map((j) => `<li class="kv"><span>${esc(j.order_code)} · ${esc(j.restaurant)}<br><span class="hint">${esc(day(j.delivered_at))}, ${esc(clock(j.delivered_at))}</span></span>
        <span class="num">${money(j.pay_cents)}${j.tip_cents ? `<br><span class="hint">incl. ${money(j.tip_cents)} tip</span>` : ""}</span></li>`).join("") || `<li class="empty">No deliveries yet this week.</li>`}</ul>
      <button class="btn btn-s btn-block" data-tab="trips" type="button" style="margin-top:12px">${icon("clock")}See all trips</button></div>`;
}
const TRIP_STATUS = { delivered: ["Delivered", "green"], cancelled: ["Cancelled", "red"], cannot_cover: ["Not covered", "red"] };
function tripsView() {
  const t = S.trips;
  if (S.tripsError && !t) return `<h1 class="page-title">Trips</h1><p class="empty">${esc(S.tripsError)}</p>`;
  if (!t) return `<h1 class="page-title">Trips</h1><p class="empty">Loading…</p>`;
  let lastDay = "";
  const rows = t.map((x) => {
    const d = day(x.at), head = d !== lastDay ? `<li class="day-head">${esc(d)}</li>` : ""; lastDay = d;
    const st = TRIP_STATUS[x.status] || [x.status, ""];
    return `${head}<li><button class="trip" data-trip="${esc(x.id)}" type="button">
      <span class="trip-route">${icon("route")}</span>
      <span class="grow"><b>${esc(x.pickup_name)}</b><span class="hint">to ${esc(x.dropoff_address || x.dropoff_area || "customer")}</span><span class="hint">${esc(clock(x.at))} · ${esc(x.order_code)}${x.distance_km ? ` · ${Number(x.distance_km).toFixed(1)} km` : ""}</span></span>
      <span class="trip-pay">${x.status === "delivered" ? `<b>${money(x.pay_cents)}</b>` : `<span class="badge ${st[1]}">${esc(st[0])}</span>`}</span></button></li>`;
  }).join("");
  return `<h1 class="page-title">Trips</h1><p class="sub">Every trip you finished, newest first. Tap one for details.</p>
    <ul class="list trips">${rows || `<li class="empty">No trips yet. Finished deliveries show up here.</li>`}</ul>
    ${t.length && !S.tripsDone ? `<button class="btn btn-s btn-block" id="moreTrips" type="button" style="margin-top:12px">Show older trips</button>` : ""}`;
}
function tripSheet(x) {
  if (!x) return;
  const st = TRIP_STATUS[x.status] || [x.status, ""];
  sheet(`<h2>${esc(x.order_code)}</h2><p class="sub">${esc(day(x.at))}, ${esc(clock(x.at))} · <span class="badge ${st[1]}">${esc(st[0])}</span></p>
    <ol class="stops">
      <li><span class="dot-stop shop"></span><span><span class="label">Picked up from</span><b>${esc(x.pickup_name)}</b><span class="hint">${esc(x.pickup_address || "")}</span>${x.picked_up_at ? `<span class="hint">at ${esc(clock(x.picked_up_at))}</span>` : ""}</span></li>
      <li><span class="dot-stop drop"></span><span><span class="label">Delivered to</span><b>${esc(x.dropoff_address || x.dropoff_area || "Customer")}</b>${x.delivered_at ? `<span class="hint">at ${esc(clock(x.delivered_at))}${x.proof ? (x.proof === "door" ? ", left at the door" : ", handed to the customer") : ""}</span>` : ""}</span></li>
    </ol>
    <dl class="kv-list">${x.distance_km ? `<div><dt>Distance</dt><dd>${Number(x.distance_km).toFixed(1)} km</dd></div>` : ""}
      <div><dt>Your pay</dt><dd>${money(x.pay_cents || 0)}</dd></div>
      ${x.tip_cents ? `<div><dt>Includes tip</dt><dd>${money(x.tip_cents)}</dd></div>` : ""}</dl>
    <button class="btn btn-s btn-block" id="tripOk" type="button" style="margin-top:16px">Close</button>`);
  $("tripOk").onclick = closeSheet;
}
const JOINED = "delivery-driver-joined";
function joinedPending() {
  try { const j = JSON.parse(localStorage.getItem(JOINED) || "null"); return j && j.email === D.email() ? j : null; } catch (e) { return null; }
}
function waitingView(j) {
  return `<div class="wrap"><div class="brand"><span class="brand-mark">${icon("car")}</span>Driver</div>
    <h1>You have joined ${esc(j.company)}</h1>
    <p class="sub" style="margin-top:8px">${esc(j.company)} is still waiting for approval. You can go online and get jobs as soon as they are approved.</p>
    <button class="btn btn-go btn-big btn-block" id="againBtn" type="button" style="margin-top:20px">Check again</button>
    <button class="btn btn-s btn-block" id="codeBtn" type="button" style="margin-top:12px">I have a different code</button>
    <button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:12px">Sign out (${esc(D.email())})</button>
    <p class="version">Driver · v${VERSION}</p></div>`;
}
function joinView() {
  return `<div class="wrap"><div class="brand"><span class="brand-mark">${icon("car")}</span>Driver</div>
    <h1>Join your delivery company</h1>
    <p class="sub">Your dispatcher gives you a 10-character code.</p>
    <form id="joinForm" novalidate><div class="field"><label for="joinCode">Code</label>
      <input id="joinCode" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="14"></div>
      <div id="joinErr"></div>
      <button class="btn btn-go btn-big btn-block" type="submit" style="margin-top:18px">Join</button></form>
    <button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:14px">Sign out (${esc(D.email())})</button>
    <p class="version">Driver · v${VERSION}</p></div>`;
}
/* ---------- the map (lives outside #root so re-renders do not reload it) ---------- */
let dmap = null, dmapEl = null, meMk = null, jobMks = [], fittedJob = null, centredMe = false;
const CAR = '<svg viewBox="0 0 32 20" aria-hidden="true"><path d="M4 13.5h24v3.5H4z M6.5 13.5l3-6.5h12.5l4 6.5" fill="#0d121b"/><circle cx="10" cy="17" r="2.6" fill="#0d121b"/><circle cx="22.5" cy="17" r="2.6" fill="#0d121b"/></svg>';
function showMap(on) {
  if (!on) { if (dmapEl) dmapEl.hidden = true; return; }
  if (!dmapEl) {
    dmapEl = document.createElement("div"); dmapEl.className = "dmap"; document.body.prepend(dmapEl);
    try {
      dmap = new maplibregl.Map({ container: dmapEl, style: "https://tiles.openfreemap.org/styles/positron", center: [-63.65, 44.75], zoom: 11, attributionControl: { compact: true } });
      dmap.on("load", drawMap);
    } catch (e) { dmap = null; }
  }
  dmapEl.hidden = false;
  if (dmap) { dmap.resize(); drawMap(); }
}
function sheetH() { const w = document.querySelector(".dsheet-wrap"); return w ? Math.round(window.innerHeight - w.getBoundingClientRect().top) : 0; }
function pinEl(cls, html, label) { const e = document.createElement("div"); e.className = cls; e.innerHTML = html || ""; e.setAttribute("aria-label", label); e.title = label; return e; }

/* ---------- turn-by-turn: road route + next-turn banner (OSRM, same service as Roadmate) ---------- */
const RT = { key: "", coords: null, steps: [], idx: 1, at: 0, busy: false, fail: 0 };
const metres = (a, b) => { const R = 6371000, r = Math.PI / 180, dLa = (b[1] - a[1]) * r, dLo = (b[0] - a[0]) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const distTxt = (m) => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + " km" : (m >= 100 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10)) + " m";
function turnText(st) {
  const m = st.maneuver || {}, mod = (m.modifier || "").replace("sharp ", "sharp ").replace("slight ", "slight "), road = st.name ? " onto " + st.name : "";
  switch (m.type) {
    case "arrive": return "Arrive at the destination";
    case "depart": return "Head " + (m.bearing_after != null ? ["north","northeast","east","southeast","south","southwest","west","northwest"][Math.round(m.bearing_after / 45) % 8] : "out") + road;
    case "roundabout": case "rotary": return "At the roundabout, take exit " + (m.exit || 1) + road;
    case "merge": return "Merge" + (mod ? " " + mod : "") + road;
    case "on ramp": return "Take the ramp" + (mod ? " on the " + mod.replace("slight ", "") : "") + road;
    case "off ramp": return "Take the exit" + (mod ? " on the " + mod.replace("slight ", "") : "") + road;
    case "fork": return "Keep " + (mod.includes("left") ? "left" : "right") + " at the fork" + road;
    case "end of road": return "At the end of the road, turn " + (mod || "") + road;
    case "continue": case "new name": return (mod && mod !== "straight" ? "Keep " + mod : "Continue straight") + road;
    default: return mod === "uturn" ? "Make a U-turn" + road : mod === "straight" ? "Continue straight" + road : "Turn " + (mod || "") + road;
  }
}
const ARROW = { left: "M15 6l-6 6 6 6", right: "M9 6l6 6-6 6", straight: "M12 19V5M6 11l6-6 6 6", uturn: "M8 20V9a4 4 0 0 1 8 0v4M12 16l4 4 4-4" };
function arrowFor(st) { const m = (st && st.maneuver) || {}, mod = m.modifier || "straight";
  const k = m.type === "arrive" ? "straight" : mod.includes("uturn") ? "uturn" : mod.includes("left") ? "left" : mod.includes("right") ? "right" : "straight";
  return `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROW[k]}"/></svg>`; }
async function fetchRoute(key, a, b) {
  if (RT.busy) return; RT.busy = true;
  try {
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson&steps=true`);
    const j = await r.json(); const rt = j && j.routes && j.routes[0];
    if (!rt) throw new Error("no route");
    RT.key = key; RT.coords = rt.geometry.coordinates; RT.steps = (rt.legs[0] && rt.legs[0].steps) || []; RT.idx = 1; RT.at = Date.now(); RT.fail = 0;
    RT.total = rt.distance; RT.secs = rt.duration;
  } catch (e) { RT.fail++; RT.at = Date.now(); }
  RT.busy = false; drawMap();
}
function offRoute(here) {
  if (!RT.coords) return true; let best = Infinity;
  for (let i = 0; i < RT.coords.length; i += Math.max(1, Math.floor(RT.coords.length / 400))) best = Math.min(best, metres(here, RT.coords[i]));
  return best > 80;
}
function updateTurn(here, dest) {
  const el = document.getElementById("turnBar"); if (!el) return;
  if (!here || !RT.coords || !RT.steps.length) { el.hidden = true; return; }
  while (RT.idx < RT.steps.length - 1 && metres(here, RT.steps[RT.idx].maneuver.location) < 25) RT.idx++;
  const st = RT.steps[Math.min(RT.idx, RT.steps.length - 1)], d = metres(here, st.maneuver.location), left = metres(here, dest);
  el.hidden = false;
  el.innerHTML = `<span class="turn-ico">${arrowFor(st)}</span><span class="grow"><b>${esc(distTxt(d))}</b><span>${esc(turnText(st))}</span></span><span class="turn-left">${esc(distTxt(left))}<br><span>to go</span></span>`;
}
function drawMap() {
  if (!dmap || !dmap.loaded()) return;
  const me = S.me || {}, pos = S.pos;
  if (pos) {
    if (!meMk) meMk = new maplibregl.Marker({ element: pinEl("carpin", CAR + `<span class="sig ${me.online ? "on" : ""}"></span><span class="you">YOU</span>`, "You") }).setLngLat([pos.lng, pos.lat]).addTo(dmap);
    else meMk.setLngLat([pos.lng, pos.lat]);
    meMk.getElement().querySelector(".sig").classList.toggle("on", !!me.online);
  }
  jobMks.forEach((m) => m.remove()); jobMks = [];
  const j = me.online && S.jobs && S.jobs.queue && S.jobs.queue[0];
  const src = dmap.getSource("leg");
  const line = { type: "FeatureCollection", features: [] };
  if (j) {
    const p = j.pickup || {}, d = j.dropoff || {}, toCustomer = j.status === "picked_up";
    if (p.lat != null && !toCustomer) jobMks.push(new maplibregl.Marker({ element: pinEl("jpin shop", icon("store"), p.name || "Restaurant") }).setLngLat([p.lng, p.lat]).addTo(dmap));
    if (d.lat != null) jobMks.push(new maplibregl.Marker({ element: pinEl("jpin drop", icon("pin"), "Customer") }).setLngLat([d.lng, d.lat]).addTo(dmap));
    const a = pos || null, b = toCustomer ? d : p;
    if (a && b.lat != null) {
      const here = [a.lng, a.lat], dest = [b.lng, b.lat], rkey = j.id + ":" + toCustomer;
      const stale = RT.key !== rkey || (offRoute(here) && Date.now() - RT.at > 15000);
      if (stale && !RT.busy && (RT.fail < 3 || Date.now() - RT.at > 60000)) fetchRoute(rkey, here, dest);
      const road = RT.key === rkey && RT.coords;
      line.features.push({ type: "Feature", geometry: { type: "LineString", coordinates: road ? RT.coords : [here, dest] }, properties: { road: road ? 1 : 0 } });
      updateTurn(road ? here : null, dest);
    } else updateTurn(null);
    const key = j.id + ":" + toCustomer;
    if (fittedJob !== key) {
      const bb = new maplibregl.LngLatBounds();
      if (pos) bb.extend([pos.lng, pos.lat]); if (p.lat != null && !toCustomer) bb.extend([p.lng, p.lat]); if (d.lat != null) bb.extend([d.lng, d.lat]);
      if (!bb.isEmpty()) { dmap.fitBounds(bb, { padding: { top: 100, bottom: sheetH() + 40, left: 50, right: 50 }, maxZoom: 15, duration: 600 }); fittedJob = key; }
    }
  } else { updateTurn(null); }
  if (!j && pos && !centredMe) { dmap.jumpTo({ center: [pos.lng, pos.lat], zoom: 14, padding: { top: 60, bottom: sheetH(), left: 0, right: 0 } }); centredMe = true; }
  if (src) src.setData(line);
  else { dmap.addSource("leg", { type: "geojson", data: line });
    dmap.addLayer({ id: "leg-road", type: "line", source: "leg", filter: ["==", ["get", "road"], 1], layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#ffb21a", "line-width": 7 } });
    dmap.addLayer({ id: "leg", type: "line", source: "leg", filter: ["!=", ["get", "road"], 1], paint: { "line-color": "#0d121b", "line-width": 3, "line-dasharray": [1.5, 1.5] } }); }
}

function render() {
  const r = $("root");
  if (!(D.signedIn() && S.me && !S.notDriver)) showMap(false);
  if (!D.signedIn()) { r.innerHTML = authHtml("Driver sign in", "Sign in to see your jobs.", S.authMode, S.error, S.notice); bindAuth(S, render, refresh); return; }
  if (S.notDriver && joinedPending() && !S.newCode) {
    r.innerHTML = waitingView(joinedPending());
    $("againBtn").onclick = async () => { await refresh(); if (S.notDriver) toast("Still waiting for approval."); };
    $("codeBtn").onclick = () => { S.newCode = true; render(); };
    $("outBtn").onclick = () => { D.signOut(); S.notDriver = false; render(); };
    return;
  }
  if (S.paused) {
    const p = S.paused;
    r.innerHTML = `<div class="wrap"><div class="offline-hero"><h2>Paused by ${esc(p.company)}</h2>
      <p class="sub">You can't go online or get jobs until ${esc(p.company)} turns you back on. You keep your account and your trips; you don't need a new code.</p>
      ${p.company_phone ? `<a class="btn btn-s btn-block" href="tel:${esc(tel(p.company_phone))}" style="margin-top:14px">${icon("phone")}Call ${esc(p.company)}</a>` : ""}
      <button class="btn btn-go btn-block" id="pausedAgain" type="button" style="margin-top:10px">Check again</button>
      <button class="btn btn-s btn-block" id="pausedOut" type="button" style="margin-top:10px">Sign out (${esc(D.email())})</button></div></div>`;
    $("pausedAgain").onclick = async () => { await refresh(); if (S.paused) toast("Still paused."); };
    $("pausedOut").onclick = () => { D.signOut(); S.paused = null; S.notDriver = false; render(); };
    return;
  }
  if (S.notDriver) { r.innerHTML = joinView(); bindJoin(); return; }
  if (!S.me) { r.innerHTML = `<div class="wrap"><p class="empty">${S.loadError ? esc(S.loadError) : "Loading…"}</p>${S.loadError ? `<button class="btn btn-s btn-block" id="retryBtn" type="button">Try again</button>` : ""}</div>`;
    const rb = $("retryBtn"); if (rb) rb.onclick = refresh; return; }
  const me = S.me, mapMode = S.tab === "jobs" && window.DUI.canMap();
  const tabs = `<nav class="tabbar"><button class="${S.tab === "jobs" ? "on" : ""}" data-tab="jobs" type="button">${icon("list")}Jobs</button>
      <button class="${S.tab === "trips" ? "on" : ""}" data-tab="trips" type="button">${icon("clock")}Trips</button>
      <button class="${S.tab === "money" ? "on" : ""}" data-tab="money" type="button">${icon("money")}Money</button></nav>`;
  const callBtn = (cls) => me.company_phone ? `<a class="${cls}" href="tel:${esc(tel(me.company_phone))}" aria-label="Call dispatch">${icon("phone")}</a>` : "";
  showMap(mapMode);
  if (mapMode) {
    r.innerHTML = `<div class="dv">
      <header class="dtop"><button class="circ" id="menuBtn" type="button" aria-label="Account">${icon("menu")}</button>
        <span class="pill-status"><span class="dot ${me.online ? "green" : ""}" aria-hidden="true"></span><span class="grow">${me.online ? "Online" : "Offline"} · ${esc(me.company)}</span></span>
        ${callBtn("circ")}</header>
      <div class="turn-bar" id="turnBar" role="status" aria-live="polite" hidden></div>
      <div class="dsheet-wrap"><button class="circ locate" id="locBtn" type="button" aria-label="Show where I am">${icon("pin")}</button>
        <section class="dsheet"><span class="handle" aria-hidden="true"></span>${S.loadError ? `<div class="note note-err" role="alert">${esc(S.loadError)}</div>` : ""}
          ${jobsView()}<p class="version">Driver · v${VERSION}</p></section></div></div>${tabs}`;
  } else {
    r.innerHTML = `<header class="top"><span class="dot ${me.online ? "green" : ""}" aria-hidden="true"></span>
      <span class="who grow"><b>${esc(me.name)}</b><span>${esc(me.company)} · ${me.online ? "Online" : "Offline"}</span></span>
      ${callBtn("icon-btn")}
      <button class="icon-btn" id="menuBtn" type="button" aria-label="Account">${icon("menu")}</button></header>
    <main class="page">${S.loadError ? `<div class="note note-err" role="alert">${esc(S.loadError)}</div>` : ""}
      ${S.tab === "money" ? moneyView() : S.tab === "trips" ? tripsView() : jobsView()}
      <p class="version">Driver · v${VERSION}</p></main>${tabs}`;
  }
  bind();
}

/* ---------- actions ---------- */
async function act(fn, done) {
  if (S.busy) return; S.busy = "1";
  document.querySelectorAll("main button").forEach((b) => b.disabled = true);
  try { await fn(); if (done) toast(done); } catch (e) { toast(e.message); }
  S.busy = ""; await refresh();
}
function bind() {
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = async () => { S.tab = b.dataset.tab; render(); window.scrollTo(0, 0);
    if (S.tab === "money") { await loadMoney(); render(); }
    if (S.tab === "trips") { await loadTrips(); render(); } });
  document.querySelectorAll("[data-trip]").forEach((b) => b.onclick = () => tripSheet((S.trips || []).find((t) => t.id === b.dataset.trip)));
  const mt = $("moreTrips"); if (mt) mt.onclick = async () => { mt.disabled = true; mt.textContent = "Loading…"; await loadTrips(true); render(); };
  const lb = $("locBtn");
  if (lb) lb.onclick = async () => {
    const here = S.pos || await hereOnce();
    if (!here) return toast("Allow location to see where you are.");
    S.pos = S.pos || here; drawMap(); if (dmap) dmap.flyTo({ center: [here.lng, here.lat], zoom: 15 });
  };
  $("menuBtn").onclick = () => {
    const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    sheet(`<h2>${esc(S.me.name)}</h2><p class="sub">${esc(S.me.company)} · ${esc(D.email())}</p>
      ${installed ? "" : `<div class="note" style="margin-top:14px"><b>Put Driver on your home screen</b><br>
        ${installPrompt ? "Tap Install below." : ios ? "In Safari, tap the Share button, then Add to Home Screen." : "Open your browser menu, then tap Install app or Add to Home screen."}
        It then opens full screen, like any other app.</div>
        ${installPrompt ? `<button class="btn btn-go btn-block" id="instBtn" type="button" style="margin-top:10px">Install</button>` : ""}`}
      <button class="btn btn-s btn-block" id="soundBtn" type="button" style="margin-top:16px">${icon("bell")}Test the new-job sound</button>
      <p class="hint" style="margin-top:8px">Keep this app open on screen while you are online. Phones pause web apps in the background, so a job can only ring while Driver is open.</p>
      <button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:16px">Sign out</button>`);
    $("soundBtn").onclick = () => { armSound(); askNotify(); ringOnce(); };
    const ib = $("instBtn"); if (ib) ib.onclick = async () => { closeSheet(); installPrompt.prompt(); await installPrompt.userChoice.catch(() => {}); installPrompt = null; };
    $("outBtn").onclick = () => { if (S.me.online) { toast("Go offline before signing out."); return; } closeSheet(); stopTracking(); D.signOut(); S.me = null; render(); };
  };
  const on = $("onlineBtn");
  if (on) on.onclick = async () => {
    armSound();
    /* Ask for location first, on its own: the notification prompt shown at the same moment could
       hide the browser's location question. */
    on.disabled = true; const label = on.innerHTML; on.innerHTML = "Finding your location\u2026";
    const here = await hereOnce();
    on.disabled = false; on.innerHTML = label;
    if (!here) { locationHelp(); return; }
    S.pos = here;
    act(async () => { await D.rpc("driver_set_online", { p_online: true, p_lat: here.lat, p_lng: here.lng }); askNotify(); }, "You are online.");
  };
  const off = $("offlineBtn");
  if (off) off.onclick = () => act(() => D.rpc("driver_set_online", { p_online: false }), "You are offline.");
  document.querySelectorAll("[data-gotit]").forEach((b) => b.onclick = () => act(() => D.rpc("driver_got_it", { p_job: b.dataset.gotit })));
  document.querySelectorAll("[data-offer-yes]").forEach((b) => b.onclick = () => act(() => D.rpc("driver_offer_reply", { p_offer: b.dataset.offerYes, p_accept: true }), "The job is yours."));
  document.querySelectorAll("[data-offer-no]").forEach((b) => b.onclick = () => act(() => D.rpc("driver_offer_reply", { p_offer: b.dataset.offerNo, p_accept: false })));
  document.querySelectorAll("[data-pay-yes]").forEach((b) => b.onclick = () => act(() => D.rpc("driver_confirm_payment", { p_settlement: b.dataset.payYes, p_ok: true }), "Payment confirmed."));
  document.querySelectorAll("[data-pay-no]").forEach((b) => b.onclick = () => act(() => D.rpc("driver_confirm_payment", { p_settlement: b.dataset.payNo, p_ok: false }), "Marked as not received. Talk to your dispatcher."));
  document.querySelectorAll(".job [data-act]").forEach((b) => b.onclick = () => {
    const id = b.closest("[data-job]").dataset.job, a = b.dataset.act;
    const job = S.jobs.queue.find((j) => j.id === id);
    if (a === "gotit") return act(() => D.rpc("driver_got_it", { p_job: id }));
    if (a === "arrived") return act(() => D.rpc("driver_step", { p_job: id, p_step: "arrived" }));
    if (a === "picked") {
      /* Before the ready time, a second tap is needed (Dec 22: "Picked up" was allowed before the
         food was ready). The kitchen may hand it over early, so it is a check, not a block. */
      const early = job && job.ready_at && minsFrom(job.ready_at) > 2;
      if (early && b.dataset.sure !== "1") {
        b.dataset.sure = "1";
        b.textContent = `Ready at ${clock(job.ready_at)}. Tap again if you have it`;
        setTimeout(() => { if (b.isConnected) { b.dataset.sure = ""; b.textContent = "I have the food"; } }, 6000);
        return;
      }
      return act(() => D.rpc("driver_step", { p_job: id, p_step: "picked_up" }), "On the way.");
    }
    if (a === "deliver") return deliverSheet(job);
    if (a === "more") return moreSheet(job);
  });
}
function bindJoin() {
  $("outBtn").onclick = () => { D.signOut(); S.notDriver = false; render(); };
  $("joinForm").onsubmit = async (e) => {
    e.preventDefault();
    const raw = $("joinCode").value, inMsg = raw.match(/:\s*([0-9A-Fa-f][0-9A-Fa-f\s-]{7,})\s*\(/);
    const code = (inMsg ? inMsg[1] : raw).replace(/[\s-]/g, "").toUpperCase();
    if (code.length < 8) { $("joinErr").innerHTML = `<p class="err">Type the code from your dispatcher.</p>`; return; }
    try { const r = await D.rpc("driver_join", { p_code: code }); try { localStorage.setItem(JOINED, JSON.stringify({ company: r.company, email: D.email() })); } catch (er) {}
      toast("Welcome to " + r.company + "."); await refresh(); }
    catch (err) { $("joinErr").innerHTML = `<div class="note note-err" role="alert">${esc(err.message)}</div>`; }
  };
}
function moreSheet(j) {
  const before = j.status === "assigned" || j.status === "at_restaurant";
  const problems = [["restaurant_late", "The restaurant is late"], ["cannot_find_address", "I cannot find the address"], ["customer_not_answering", "The customer is not answering"], ["other", "Something else"]];
  sheet(`<h2>${esc(j.order_code)}</h2><p class="sub">Tell dispatch what is going on.</p>
    <div class="choice">${problems.map(([k, l]) => `<button data-problem="${k}" type="button">${l}</button>`).join("")}</div>
    <div class="field"><label for="msgIn">Message dispatch</label><textarea id="msgIn" maxlength="500"></textarea></div>
    <button class="btn btn-s btn-block" id="msgBtn" type="button" style="margin-top:10px">Send message</button>
    ${before ? `<button class="btn btn-danger btn-block" id="handBtn" type="button" style="margin-top:20px">Give this job back</button>
      <p class="hint" style="margin-top:6px">Only before you pick up the food. Dispatch gives it to someone else.</p>` : ""}`);
  document.querySelectorAll("[data-problem]").forEach((b) => b.onclick = () => { closeSheet(); act(() => D.rpc("driver_problem", { p_job: j.id, p_problem: b.dataset.problem }), "Dispatch can see the problem."); });
  $("msgBtn").onclick = () => { const v = $("msgIn").value.trim(); if (!v) { $("msgIn").focus(); return; } closeSheet(); act(() => D.rpc("job_message", { p_job: j.id, p_body: v }), "Message sent."); };
  const hb = $("handBtn"); if (hb) hb.onclick = () => { closeSheet(); act(() => D.rpc("driver_hand_back", { p_job: j.id, p_reason: "handed back by driver" }), "Job given back to dispatch."); };
}
function deliverSheet(j) {
  const door = (j.dropoff || {}).handoff_mode === "door";
  const st = { kind: door ? "door" : "handed", file: null };
  const draw = () => `<h2>How was it delivered?</h2>
    <div class="choice"><button class="${st.kind === "handed" ? "on" : ""}" data-kind="handed" type="button">Handed to the customer</button>
      <button class="${st.kind === "door" ? "on" : ""}" data-kind="door" type="button">Left at the door</button></div>
    <div class="field"><span class="label">Photo ${st.kind === "door" ? "" : "<span class='hint'>(optional)</span>"}</span>
      <label class="btn btn-s btn-block" for="photoIn">${icon("camera")}${st.file ? "Take it again" : "Take a photo"}</label>
      <input id="photoIn" type="file" accept="image/*" capture="environment" hidden>
      ${st.file ? `<img class="photo-prev" src="${URL.createObjectURL(st.file)}" alt="Delivery photo">` : ""}</div>
    <div class="field"><label for="noteIn">Note ${st.kind === "door" && !st.file ? "<span class='hint'>(needed if no photo)</span>" : "<span class='hint'>(optional)</span>"}</label>
      <textarea id="noteIn" maxlength="300" placeholder="${st.kind === "door" ? "e.g. Left by the side door" : ""}"></textarea></div>
    <div id="dlvErr"></div>
    <button class="btn btn-go btn-big btn-block" id="doneBtn" type="button" style="margin-top:16px">Finish delivery</button>`;
  const paint = () => {
    const note = $("noteIn") ? $("noteIn").value : "";
    sheet(draw()); $("noteIn").value = note;
    document.querySelectorAll("[data-kind]").forEach((b) => b.onclick = () => { st.kind = b.dataset.kind; paint(); });
    $("photoIn").onchange = (e) => { st.file = e.target.files[0] || null; paint(); };
    $("doneBtn").onclick = finish;
  };
  const finish = async () => {
    const note = $("noteIn").value.trim(), btn = $("doneBtn");
    if (st.kind === "door" && !st.file && note.length < 3) { $("dlvErr").innerHTML = `<p class="err">Take a photo at the door, or write a note.</p>`; return; }
    btn.disabled = true; btn.textContent = "Saving…";
    try {
      let path = null;
      if (st.file) {
        const blob = await shrink(st.file);
        path = `${S.me.id}/${j.id}/${Date.now()}.jpg`;
        await D.upload(path, blob);
      }
      const here = S.pos || await hereOnce();
      await D.rpc("driver_deliver", { p_job: j.id, p_kind: st.kind, p_photo_url: path, p_note: note || null,
        p_lat: here ? here.lat : null, p_lng: here ? here.lng : null, p_accuracy: here ? here.acc : null });
      closeSheet(); toast("Delivered. Nice work."); refresh();
    } catch (e) { btn.disabled = false; btn.textContent = "Finish delivery"; $("dlvErr").innerHTML = `<div class="note note-err" role="alert">${esc(e.message)}</div>`; }
  };
  paint();
}
/* Photos are shrunk to about 1600px and JPEG before upload (the bucket takes up to 6 MB). */
function shrink(file) {
  return new Promise((ok) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => { URL.revokeObjectURL(url); ok(b || file); }, "image/jpeg", 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); ok(file); };
    img.src = url;
  });
}

/* ---------- start ---------- */
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; });
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
{ const le = D.linkError && D.linkError(); if (le) S.error = le; }
const link = D.takeLinkSession();
if (link && link.type === "recovery") window.DUI.recoveryScreen($("root"), refresh);
else { render(); refresh(); }
setInterval(() => { if (D.signedIn() && S.me && !S.busy && !sheetOpen()) refresh(); }, 8000);
setInterval(() => document.querySelectorAll("[data-expires]").forEach((el) => {
  const left = Math.max(0, Math.round((new Date(el.dataset.expires).getTime() - Date.now()) / 1000));
  el.textContent = left + "s"; if (!left) refresh();
}), 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && D.signedIn()) refresh(); });
