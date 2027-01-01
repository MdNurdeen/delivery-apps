/* Driver app. One screen per step: offline, waiting, new job, drive, at the restaurant,
   drive, at the customer, photo, delivered. One big button each. The customer's phone number
   never reaches this app. Look and rules: delivery-platform/mockups/driver. */
"use strict";
const VERSION = "0.10.0";
const D = window.Delivery, { esc, money, clock, day, minsFrom, icon, toast, sheet, closeSheet, sheetOpen, authHtml, bindAuth, colourOf, coBadge, brand } = window.DUI;
const $ = (id) => document.getElementById(id);
const S = { authMode: "signin", error: "", notice: "", me: null, notDriver: false, jobs: null, money: null,
  tab: "jobs", loadError: "", busy: "", lastPing: 0, pos: null, watch: null, wake: null,
  flow: null,   // the finish-delivery page while it is open: { job, kind, file, url, note, error, saving }
  done: null,   // the job just delivered, until the driver moves on
  page: "",     // a page inside Earnings: "", "trips", "payments", "trip", "photo"
  trip: null,
  chat: null,   // the open chat: { job, party, msgs, open, draft, out }
  companies: [], adding: false };   // every delivery company this driver belongs to; one is active at a time

/* ---------- data ---------- */
async function loadMe() {
  try { S.me = await D.rpc("driver_me"); S.notDriver = false; S.paused = null; S.wait = null; S.loadError = ""; S.newCode = false; try { localStorage.removeItem(JOINED); } catch (e) {} }
  catch (e) {
    if (/active driver|cannot do that/i.test(e.message)) {
      S.me = null;
      /* Paused by the company is not "not a driver" (Muse #9): show who paused them, not the join screen. */
      try { const st = await D.rpc("driver_standing"); S.paused = st && st.status === "paused" ? st : null; S.wait = st && st.status === "active" && st.company_status !== "approved" ? st : null; } catch (er) { S.paused = null; S.wait = null; }
      S.notDriver = !S.paused;
    } else S.loadError = e.message;
  }
}
async function loadCompanies() { try { S.companies = (await D.rpc("driver_companies")) || []; } catch (e) {} }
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
  await sendSaved();
  await loadMe();
  if (!S.me || !S.companies.length) await loadCompanies();
  if (S.me) { await loadJobs(); await lastTrip(); noticeMessages(); if (!S.money || S.tab === "money" || S.done) await loadMoney(); noticeNew(); }
  if (S.me && S.me.online) startTracking(); else stopTracking();
  if (S.me) pushOn();
  /* The finish page holds a photo and a half-typed note: leave it alone unless the job is gone. */
  if (S.flow) {
    if (S.flow.saving || S.loadError || !S.jobs || S.jobs.queue.some((j) => j.id === S.flow.job.id)) return;
    closeFlow(); toast("Dispatch changed this job.");
  }
  if (!sheetOpen()) return render();
  /* "Who do you need?" open: show new message counts on it. */
  if (S.contactJob && document.querySelector("#sheetRoot .who1, #sheetRoot .who2")) {
    const j = queue().find((x) => x.id === S.contactJob);
    if (j && PARTIES.map((k) => unread(j, k)).join() !== S.contactSig) contactSheet(j);
  }
}

/* ---------- "No new orders" during a trip ----------
   The server only knows online and offline, and going offline would stop the location dispatch and the customer
   follow. So the driver stays online until the last job is done: offers are passed on at once, then the app goes
   offline by itself. A job the dispatcher assigns by hand still arrives. */
const STOPKEY = "delivery-driver-last-trip";
const stopNew = () => { try { return localStorage.getItem(STOPKEY) === "1"; } catch (e) { return !!S.stopNew; } };
const setStop = (on) => { S.stopNew = on; try { on ? localStorage.setItem(STOPKEY, "1") : localStorage.removeItem(STOPKEY); } catch (e) {} };
let ending = false;
async function lastTrip() {
  if (!stopNew() || ending) return;
  if (!S.me.online) return setStop(false);
  if (S.loadError || !S.jobs) return;
  ending = true;
  try {
    const left = [];
    for (const o of S.jobs.offers || []) { try { await D.rpc("driver_offer_reply", { p_offer: o.id, p_accept: false }); } catch (e) { left.push(o); } }
    S.jobs.offers = left;
    if (!(S.jobs.queue || []).length && !left.length && stopNew()) {
      await D.rpc("driver_set_online", { p_online: false }); setStop(false); S.me.online = false; toast("Last trip done. You are offline."); }
  } catch (e) { /* the next refresh tries again */ } finally { ending = false; }
}
function menuSheet() {
  const off = stopNew();
  sheet(`<h2>Menu</h2><ul class="list">
      <li><button class="li" data-menu="money" type="button">${icon("money")}<b class="grow">Earnings</b></button></li>
      <li><button class="li" data-menu="account" type="button">${icon("user")}<b class="grow">Account</b></button></li></ul>
    <p class="hint gap-top">${off ? "This is your last trip. You go offline by yourself when it is done." : "Finish this trip, then go offline. New offers are passed to other drivers."}</p>
    <button class="btn ${off ? "btn-go" : "btn-s"} btn-big btn-block gap-top" id="stopBtn" type="button">${off ? "Take new orders again" : "Stop new orders"}</button>`, render);
  document.querySelectorAll("[data-menu]").forEach((b) => b.onclick = async () => { closeSheet(); go(b.dataset.menu); if (S.tab === "money") { await loadMoney(); render(); } });
  $("stopBtn").onclick = () => { setStop(!off); closeSheet(); toast(off ? "You can get new orders again." : "No new orders after this trip."); refresh(); };
}
const menuBtn = (cls) => `<button class="${cls || "circ"}" data-act="menu" type="button" aria-label="Menu">${icon("menu")}</button>`;
const stopLine = () => stopNew() ? `<p class="last-trip"><b>Last trip.</b> You go offline after this.</p>` : "";

/* ---------- deliveries saved on the phone when there is no signal ----------
   Kept in the phone's own database (photos are too big for localStorage) and sent again on every
   refresh. The server stamps the time it receives them, so the real time is added to the note. */
let saved = [], sending = false;
const isOffline = (e) => !navigator.onLine || e instanceof TypeError || /connection|did not upload/i.test(e && e.message || "");
function store(mode, fn) {
  return new Promise((ok, no) => {
    const o = indexedDB.open("delivery-driver", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("deliveries", { keyPath: "job_id" });
    o.onerror = () => no(o.error);
    o.onsuccess = () => { const t = o.result.transaction("deliveries", mode), q = fn(t.objectStore("deliveries"));
      t.oncomplete = () => { o.result.close(); ok(q && q.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; };
  });
}
async function loadSaved() { try { saved = (await store("readonly", (s) => s.getAll())) || []; } catch (e) { saved = []; } }
const mySaved = () => saved.filter((x) => S.me ? x.driver_id === S.me.id : true);
async function sendOne(x) {
  if (x.blob && !x.path) {
    const path = `${x.driver_id}/${x.job_id}/${Date.now()}.jpg`;
    await D.upload(path, x.blob); x.path = path;
  }
  await D.rpc("driver_deliver", { p_job: x.job_id, p_kind: x.kind, p_photo_url: x.path || null, p_note: x.note || null,
    p_lat: x.lat, p_lng: x.lng, p_accuracy: x.acc });
}
async function sendSaved(force) {
  if (sending || !saved.length || !navigator.onLine) return;
  sending = true;
  try {
    const me = S.me || await D.rpc("driver_me").catch(() => null);
    for (const x of saved.slice()) {
      if (!me || x.driver_id !== me.id || (x.error && !force)) continue;
      const late = Object.assign({}, x, { note: [x.note, `Delivered at ${clock(x.at)}, sent later (no signal)`].filter(Boolean).join(". ") });
      try { await sendOne(late); await store("readwrite", (s) => s.delete(x.job_id)); toast(`${x.order_code} sent.`); }
      catch (e) {
        x.path = late.path;
        if (isOffline(e)) { await store("readwrite", (s) => s.put(x)).catch(() => {}); break; }
        /* "job not found": either an earlier try did arrive and only the reply was lost, or dispatch closed the job. */
        if (/job not found/i.test(e.message)) {
          const t = await D.rpc("driver_trips", { p_before: null, p_limit: 100 }).catch(() => []);
          if ((t || []).some((y) => y.id === x.job_id && y.status === "delivered")) { await store("readwrite", (s) => s.delete(x.job_id)).catch(() => {}); continue; }
        }
        x.error = /job not found/i.test(e.message) ? "This job is already closed." : e.message;
        await store("readwrite", (s) => s.put(x)).catch(() => {});
      }
    }
  } finally { await loadSaved(); sending = false; }
}

/* ---------- new-job alerts: sound, vibration, banner, phone notification ---------- */
let known = null, actx = null, ringTimer = null, ringOut = null;
const RING_EVERY = 2500;   // one ring lasts 1.6 s, so this is a steady ring with a short breath between
/* iPhones cut a web app's sound in the background and after a call. Coming back, the old sound engine can stay stopped, or say
   "running" while its clock stands still. Then it is thrown away and a new one is made. */
let ctxAt = -1, ctxDead = false;
function armSound(tap) {
  try {
    if (actx && (actx.state === "closed" || ctxDead || (tap === true && actx.state !== "running" && actx.tried))) { const old = actx; actx = null; ctxDead = false; ctxAt = -1; if (old.state !== "closed") old.close().catch(() => {}); }
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state !== "running") { const c = actx; c.resume().then(() => soundHint(), () => {}); setTimeout(() => { c.tried = c.state !== "running"; }, 400); }
  } catch (e) {}
}
/* A tap always counts as permission for sound. If an offer is waiting, that same tap starts the ring. */
const tapSound = () => { const quiet = !actx || actx.state !== "running" || ctxDead; armSound(true); if (quiet && ringTimer) setTimeout(() => { if (ringTimer) ringOnce(); }, 150); };
["pointerdown", "touchend", "keydown"].forEach((ev) => document.addEventListener(ev, tapSound, { passive: true }));
/* While ringing, count as a "playback" app so the iPhone's silent switch does not mute the ring; afterwards let the driver's music be. */
const soundMode = (m) => { try { if (navigator.audioSession) navigator.audioSession.type = m; } catch (e) {} };
/* Only while something rings and the phone blocks the sound: say what to do. Gone at the first tap. */
function soundHint() {
  const need = !!ringTimer && !document.hidden && (!actx || actx.state !== "running" || ctxDead); let b = $("soundHint");
  if (!need) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("div"); b.id = "soundHint"; b.setAttribute("role", "status"); b.innerHTML = icon("bell") + "<span>Tap anywhere for sound</span>"; document.body.appendChild(b); }
}
/* Phones allow sound only after a tap and mute it again in the background, so ask for a tap whenever it is blocked. */
/* No sound bar: the first tap anywhere turns sound on (like Roadmate). If sound is still locked, a phone notification rings instead. */
function soundGate() { const b = document.getElementById("soundGate"); if (b) b.remove(); }
/* Try sound straight away: installed apps and browsers that know this site allow it without a tap.
   Otherwise the first tap anywhere turns it on quietly; the bar only shows if no tap comes within a few seconds. */
armSound();
var gateReady = false; setTimeout(() => { gateReady = true; soundGate(); }, 6000);
setInterval(soundGate, 2000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { armSound(); if (ringTimer) setTimeout(() => { if (ringTimer && !document.hidden) ringOnce(); }, 300); } setTimeout(soundGate, 300); });
function ringOnce() {
  try { if (navigator.vibrate) navigator.vibrate([350, 150, 350, 150, 350]); } catch (e) {}
  soundMode("playback");
  if (actx && actx.state === "running") { ctxDead = actx.currentTime === ctxAt; ctxAt = actx.currentTime; }   // its clock must move between two rings
  if (!actx || actx.state !== "running" || ctxDead) { armSound(); setTimeout(soundHint, 500); }
  if (!actx || actx.state !== "running") return;   // nothing is queued up while blocked, so rings never pile up
  soundHint();
  try {
    const t = actx.currentTime, out = ringOut = actx.createGain(); out.connect(actx.destination);
    [[988, 0], [1319, 0.18], [1760, 0.36], [988, 0.9], [1319, 1.08], [1760, 1.26]].forEach(([f, at]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "triangle"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.5, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.3);
      o.connect(g).connect(out); o.start(t + at); o.stop(t + at + 0.32);
    });
  } catch (e) {}
}
function stopRing() {
  if (!ringTimer) return;   // nothing ringing: leaves the "hear the sound" test alone
  clearInterval(ringTimer); ringTimer = null;
  soundHint(); soundMode("auto");
  try { if (ringOut) ringOut.disconnect(); if (navigator.vibrate) navigator.vibrate(0); } catch (e) {}
}
/* Something still waits for this driver's answer. An offer whose time ran out no longer does. */
const needsAnswer = () => queue().some((j) => !j.seen && (j.status === "assigned" || j.status === "offering")) ||
  ((S.jobs && S.jobs.offers) || []).some((o) => !o.expires_at || new Date(o.expires_at).getTime() > Date.now());
/* Silence the moment the driver answers, before the server replies. If the answer fails, the next refresh rings again. */
document.addEventListener("click", (e) => { if (e.target.closest && e.target.closest("[data-offer-yes],[data-offer-no],[data-gotit]")) stopRing(); }, true);
function noticeNew() {
  const q = queue(), offers = (S.jobs && S.jobs.offers) || [];
  const now = new Set([...q.map((j) => "j" + j.id), ...offers.map((o) => "o" + o.id)]);
  if (known && S.me && S.me.online) {
    const fresh = [...now].filter((k) => !known.has(k));
    if (fresh.length) {
      const o = offers.find((x) => fresh.includes("o" + x.id)), j = q.find((x) => fresh.includes("j" + x.id));
      const line = o ? "New offer: " + (o.pickup_name || "a delivery") : "New job: " + ((j && (j.pickup || {}).name) || "a delivery");
      if (S.tab !== "jobs" && !S.flow) { S.tab = "jobs"; S.page = ""; }   // show the job, wherever the driver was
      else if (S.flow || S.done || S.savedPage) toast(line);
      if ((document.hidden || !actx || actx.state !== "running") && "Notification" in window && Notification.permission === "granted" && navigator.serviceWorker) {
        navigator.serviceWorker.ready.then((r) => r.showNotification("Driver", { body: line, tag: "job", renotify: true, icon: "icon-192.png" })).catch(() => {});
      }
    }
  }
  /* Keep ringing until the driver taps Got it, answers the offer, or its time runs out. */
  if (S.me && S.me.online && needsAnswer()) { if (!ringTimer) { ringTimer = setInterval(() => { if (!needsAnswer()) stopRing(); else if (!document.hidden) ringOnce(); }, RING_EVERY); if (!document.hidden) ringOnce(); } }
  else stopRing();
  known = now;
}
async function askNotify() {
  if (!("Notification" in window) || Notification.permission !== "default") return;
  try { await Notification.requestPermission(); } catch (e) {}
  await pushOn();
}
/* Register this phone for alerts that arrive while it is locked. Quiet when the browser cannot (iPhone: only from the home screen). */
let pushFor = "";
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
async function pushOn() {
  if (!canPush() || Notification.permission !== "granted" || !D.signedIn() || pushFor === D.email()) return;
  const who = D.email();
  try {
    const key = await D.rpc("push_key"); if (!key) return;
    const reg = await navigator.serviceWorker.ready, raw = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))) !== btoa(String.fromCharCode(...raw))) { await sub.unsubscribe(); sub = null; }
    sub = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    const j = sub.toJSON(); await D.rpc("push_subscribe", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    pushFor = who; if (S.tab === "account") render();
  } catch (e) { console.warn("alerts:", e.message); }
}
/* Before signing out, so the next person on this phone does not get this driver's alerts. */
async function pushOff() {
  pushFor = ""; if (!canPush()) return;
  try { const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription(); if (sub) { await D.rpc("push_unsubscribe", { p_endpoint: sub.endpoint }); await sub.unsubscribe(); } } catch (e) {}
}

/* ---------- location while online ---------- */
function startTracking() {
  if (S.watch != null || !navigator.geolocation) return;
  S.watch = navigator.geolocation.watchPosition((p) => {
    S.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, heading: p.coords.heading, speed: p.coords.speed }; drawMap();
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
/* Jobs still to do. One delivered without signal waits in `saved` and is no longer work for the driver. */
const queue = () => ((S.jobs && S.jobs.queue) || []).filter((j) => !saved.some((x) => x.job_id === j.id && !x.error));
const AT_DOOR = "delivery-driver-at-door";
const atDoor = (id) => { try { return localStorage.getItem(AT_DOOR) === id; } catch (e) { return S.door === id; } };
const setDoor = (id) => { S.door = id; try { id ? localStorage.setItem(AT_DOOR, id) : localStorage.removeItem(AT_DOOR); } catch (e) {} };
const navTo = (lat, lng, addr) => encodeURIComponent(lat != null ? lat + "," + lng : !addr || /canada/i.test(addr) ? addr || "" : addr + ", Canada");
const nav = (lat, lng, addr) => `https://www.google.com/maps/dir/?api=1&destination=${navTo(lat, lng, addr)}&travelmode=driving`;
/* iPhone: the web link can leave the Google Maps app stuck on "Loading…", so ask the app for driving directions directly.
   If the app does not open (not installed), the next tap uses the web link. */
const isIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let webMaps = false;
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest("[data-gmap]"); if (!a || !isIphone || webMaps) return;
  e.preventDefault();
  const t = setTimeout(() => { if (!document.hidden) { webMaps = true; toast("Google Maps did not open. Tap Navigate again."); } }, 4000);
  document.addEventListener("visibilitychange", () => { clearTimeout(t); webMaps = false; }, { once: true });
  location.href = `comgooglemaps://?daddr=${a.dataset.gmap}&directionsmode=driving`;
});
Object.assign(window.DUI.ICONS || {}, {
  bag: '<path d="M5 8h14l1 12.5H4zM9 10.5V7a3 3 0 0 1 6 0v3.5"/>', locate: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20.5a8 8 0 0 1 16 0"/>', out: '<path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4"/>', nav: '<path d="M12 3 19 20l-7-4-7 4z"/>',
  send: '<path d="M4 12 20 4l-5 16-3.5-6.5z"/>', swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  head: '<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z"/>',
  nosig: '<path d="M3 3l18 18M5 12a10 10 0 0 1 4-2.4M19 12a10 10 0 0 0-5-2.8M2 8.5a15 15 0 0 1 4-2.6M22 8.5A15 15 0 0 0 11 5M8.5 15.5a5 5 0 0 1 6 0M12 19v.1"/>' });
const tel = (p) => String(p || "").replace(/[^+0-9]/g, "");
const hm = (t) => clock(t).replace(/\s*[ap]\.?\s?m\.?$/i, "");   // 8:27, for tight places on a live job
const km = (n) => n ? `${Number(n).toFixed(1)} km` : "";
const payLine = (j) => `<div class="payline"><span class="pay">${money(j.pay_cents)}</span>${j.tip_cents ? `<span class="chip tip">includes ${money(j.tip_cents)} tip</span>` : ""}</div>`;
const isReady = (j) => !j.ready_at || minsFrom(j.ready_at) <= 2;   // same 2 minutes as the server
const readyShort = (j) => j.ready_at ? (minsFrom(j.ready_at) > 0 ? "Ready " + hm(j.ready_at) : "Ready now") : "";
const custName = (j) => (j.dropoff || {}).first_name || "Customer";
const addr = (d) => esc(d.address || "") + (d.unit ? ", unit " + esc(d.unit) : "");
const bags = (j) => j.bag_count ? `${j.bag_count} bag${j.bag_count > 1 ? "s" : ""}` : "";
const mk = (kind) => `<span class="mk ${kind}">${icon(kind === "shop" ? "store" : "pin")}</span>`;
const stop = (kind, title, sub, right) => `<li>${mk(kind)}<span class="grow"><b>${title}</b>${sub ? `<span class="hint">${sub}</span>` : ""}</span>${right ? `<b class="right">${right}</b>` : ""}</li>`;
const unread = (j, k) => ((j.chats || {})[k] || {}).unread || 0;
const unreadAll = (j) => PARTIES.reduce((n, k) => n + unread(j, k), 0);
const dotN = (n) => n ? `<span class="n-dot">${n}</span>` : "";
const contactBtn = (j) => `<button class="sq" data-act="contact" type="button">${icon("chat")}${dotN(unreadAll(j))}<small>Contact</small></button>`;
const errLine = () => S.loadError ? `<div class="note note-err" role="alert">${esc(S.loadError)}</div>` : "";
const savedLine = () => mySaved().length ? `<button class="note note-warn saved-line" id="savedBtn" type="button">${mySaved().length === 1 ? "1 delivery is" : mySaved().length + " deliveries are"} waiting to send. Tap to see.</button>` : "";

/* Tab screens on the map */
function offlineView(me) {
  const t = today();
  return `<div class="topbar"><button class="pill co-pill" id="coPill" type="button">${coBadge(me.company, me.color, "sm")}<span class="ell">Offline · ${esc(me.company)}</span>${icon("swap")}</button><span class="grow"></span>${callCirc(me)}</div>
    <section class="panel up">${dispBtn()}${errLine()}${savedLine()}<div class="grid2">
      <button class="box" data-tab="money" type="button"><span class="hint">Today</span><b class="fig">${S.money ? money(t.cents) : "…"}</b><span class="hint">${t.jobs.length} ${t.jobs.length === 1 ? "delivery" : "deliveries"}</span></button>
      <button class="box" data-tab="money" type="button"><span class="hint">Owed to you</span><b class="fig">${S.money ? money(S.money.owed_cents) : "…"}</b><span class="hint ell">by ${esc(me.company)}</span></button></div>
      <button class="btn btn-go main" id="onlineBtn" type="button">Go online</button>
      <p class="hint center">${queue().length ? `You have ${queue().length === 1 ? "a job" : queue().length + " jobs"} waiting. Go online to see ${queue().length === 1 ? "it" : "them"}.` : "Dispatch sees your location only while you are online. A customer sees it while you bring their food."}</p></section>`;
}
const callCirc = (me) => me.company_phone ? `<a class="circ" href="tel:${esc(tel(me.company_phone))}" aria-label="Call dispatch">${icon("phone")}</a>` : "";
/* "Switch to dispatch": only for someone who also runs a delivery company. */
const dispBtn = () => { const d = S.disp; return d && d.who === D.email() ? `<button class="own" id="dispBtn" type="button"><span class="ic">${icon("swap")}</span><span><b>Switch to dispatch</b><br><span class="${d.n ? "red-t" : "hint"}">${d.n == null ? esc(d.name) : d.n ? `${d.n} ${d.n === 1 ? "order needs" : "orders need"} you` : "Nothing needs you"}</span></span></button>` : ""; };
async function loadDisp() {
  if (!D.signedIn()) { S.disp = null; return; }
  try {
    if (!S.disp || S.disp.who !== D.email() || Date.now() - S.disp.at > 600000) { const l = (await D.rpc("my_companies")).filter((c) => c.status === "approved"); let want = null; try { want = localStorage.getItem("delivery-dispatch-company"); } catch (e) {}
      const c = l.find((x) => x.id === want) || l[0]; if (!c) { S.disp = null; S.dispNone = Date.now(); return; } S.disp = { id: c.id, name: c.name, n: null, at: Date.now(), who: D.email() }; }
    const b = await D.rpc("dispatch_board", { p_company: S.disp.id });
    S.disp.n = b.jobs.filter((j) => j.driver_id ? j.unread || j.unseen_alert : j.no_driver_alert || (!b.settings.autopilot && j.status === "new" && (!j.ready_at || minsFrom(j.ready_at) < 45))).length;
  } catch (e) { /* the driver's own work never waits for this */ }
}
let dispTick = 0;
setTimeout(() => { if (D.signedIn()) loadDisp().then(() => { if (S.me && !S.busy && S.tab === "jobs" && !sheetOpen()) render(); }); }, 1200);
setInterval(() => { if (document.hidden || !S.me || (S.dispNone && Date.now() - S.dispNone < 600000 && !S.disp)) return; if (S.disp ? dispTick++ % 2 === 0 : true) loadDisp().then(() => { if (!S.busy && S.tab === "jobs" && !sheetOpen()) render(); }); }, 10000);
document.addEventListener("click", (e) => { if (!e.target.closest || !e.target.closest("#dispBtn")) return; D.shareSession("dispatch"); location.href = "../dispatch/"; });
const locFab = (extra) => `<div class="fab">${extra || ""}<button class="circ" id="locBtn" type="button" aria-label="Show where I am">${icon("locate")}</button></div>`;
function waitingJobView(me) {
  return `<div class="topbar"><span class="pill co-pill">${coBadge(me.company, me.color, "sm")}<span class="dot green"></span><span class="ell">Online · ${esc(me.company)}</span></span><span class="grow"></span>${S.money ? `<span class="pill">${money(today().cents)} today</span>` : ""}</div>
    <section class="panel up">${dispBtn()}${locFab()}${errLine()}${savedLine()}<div class="row"><span class="grow"><b class="t17">Waiting for a job</b><br><span class="hint">Keep this screen open. It rings when one comes in.</span></span>
      <button class="btn btn-s" id="offlineBtn" type="button">Go offline</button></div></section>`;
}
/* A new job takes over the whole screen. Direct: Got it. Offer (companies that chose it): Take it or Pass. */
function newJobView(j, offer) {
  const p = offer ? { name: j.pickup_name, address: j.pickup_address } : j.pickup || {}, d = j.dropoff || {};
  const to = offer ? [j.dropoff_street, j.dropoff_area].filter(Boolean).join(", ") || "Nearby" : addr(d);
  return `<section class="panel tall">${errLine()}<div class="row"><b class="grow t17">${offer ? "New offer" : "New job"}</b><span class="hint">${j.order_code ? "Order " + esc(j.order_code) : ""}</span></div>
    ${payLine(j)}<p class="hint" id="tripTxt">${tripText(j)}</p>
    <ol class="stops">${stop("shop", esc(p.name), esc(p.address || ""), esc(readyShort(j)))}
      ${stop("drop", to, offer ? "Full address after you take it" : d.handoff_mode === "door" ? "Leave at door" : "Hand to the customer")}</ol>
    ${offer ? `<div class="row timer-row"><span class="prog"><i data-bar="${esc(j.expires_at)}" data-id="${esc(j.id)}"></i></span><b data-expires="${esc(j.expires_at)}"></b></div>
      <div class="act-row"><button class="btn btn-s pass" data-offer-no="${esc(j.id)}" type="button">Pass</button><button class="btn btn-go main" data-offer-yes="${esc(j.id)}" type="button"${distWait(j) ? " disabled" : ""}>Take it</button></div>`
      : `<button class="btn btn-go main" data-gotit="${esc(j.id)}" type="button">Got it</button>`}</section>`;
}
/* Something new while already on a job: a card under the turn banner, never over the whole map. */
function popCard(q, offers) {
  const m = newMessage();
  const o = offers[0], j = q.slice(1).find((x) => !x.seen);
  if (o) return `<div class="pop"><div class="row"><b class="grow">New offer · ${money(o.pay_cents)}</b><b data-expires="${esc(o.expires_at)}"></b></div><p class="hint">${esc(o.pickup_name)}${o.distance_km ? " · " + km(o.distance_km) : ""}</p>
    <div class="act-row"><button class="btn btn-s pass" data-offer-no="${esc(o.id)}" type="button">Pass</button><button class="btn btn-go grow" data-offer-yes="${esc(o.id)}" type="button">Take it</button></div></div>`;
  if (j) return `<div class="pop"><b>Next job added · ${money(j.pay_cents)}</b><p class="hint">${esc((j.pickup || {}).name)}${j.ready_at ? " · " + esc(readyShort(j)) : ""}</p>
    <button class="btn btn-go btn-block" data-gotit="${esc(j.id)}" type="button">Got it</button></div>`;
  if (m) { const w = WHO[m.party], quick = w.quick(m.job)[0];
    return `<div class="pop talk ${w.cls}" data-mj="${esc(m.job.id)}" data-mp="${m.party}" data-mid="${esc(m.last_id)}"><button class="phead" data-open-chat="${m.party}" type="button">${icon(w.ic)}<b class="grow">${w.role}</b><span class="ell">${esc(w.name(m.job))}</span></button>
      <p class="pmsg">${esc(m.last)}</p><div class="row pbtns"><button class="btn sendq grow" data-quick="${esc(quick)}" data-party="${m.party}" type="button">${esc(quick)}</button><button class="btn btn-s" data-open-chat="${m.party}" type="button">Reply</button><button class="icon-btn" data-hush type="button" aria-label="Close this message">${icon("x")}</button></div></div>`; }
  return "";
}
function driveView(j, q, offers) {
  const toCustomer = j.status === "picked_up", p = j.pickup || {}, d = j.dropoff || {}, to = toCustomer ? d : p;
  const tag = toCustomer ? (d.handoff_mode === "door" ? "Leave at door" : "Hand over") : readyShort(j);
  return `<div class="turn-bar" id="turnBar" role="status" aria-live="polite" hidden></div>${popCard(q, offers)}
    <section class="panel drive" data-job="${esc(j.id)}">${dispBtn()}<div class="fab">${menuBtn()}<button class="circ" id="locBtn" type="button" aria-label="Show where I am">${icon("locate")}</button><a class="navgo" data-gmap="${esc(navTo(to.lat, to.lng, to.address))}" href="${esc(nav(to.lat, to.lng, to.address))}" target="_blank" rel="noopener">${icon("nav")}Navigate</a></div>
      <button class="handle" data-act="details" type="button" aria-label="Job details"></button>${errLine()}${savedLine()}${stopLine()}
      <p class="eta" id="etaTxt">${to.lat == null ? "No map point for this address" : "Finding the way…"}</p>
      <button class="row place-row" data-act="details" type="button">${mk(toCustomer ? "drop" : "shop")}<span class="grow"><b>${toCustomer ? addr(d) : esc(p.name)}</b><span class="hint ell">${toCustomer ? esc(custName(j)) : esc(p.address || "")}</span></span>${tag ? `<span class="chip">${esc(tag)}</span>` : ""}</button>
      <div class="act-row">${contactBtn(j)}<button class="btn btn-go main" data-act="${toCustomer ? "atdoor" : "arrived"}" type="button">I'm here</button></div></section>`;
}
function restaurantView(j, q, offers) {
  const p = j.pickup || {}, d = j.dropoff || {}, ready = isReady(j), m = j.ready_at ? minsFrom(j.ready_at) : 0;
  const code = String(j.order_code || ""), tail = /\d{3}$/.test(code) ? code.slice(-3) : "";
  return `<header class="hd" data-job="${esc(j.id)}"><h1 class="grow">At the restaurant</h1>${p.phone ? `<a class="icon-btn" href="tel:${esc(tel(p.phone))}" aria-label="Call the restaurant">${icon("phone")}</a>` : ""}${menuBtn("icon-btn")}</header>
    <main class="page with-foot" data-job="${esc(j.id)}">${popCard(q, offers)}${errLine()}${savedLine()}${stopLine()}<div class="row place-row">${mk("shop")}<span class="grow"><b>${esc(p.name)}</b><span class="hint">${esc(p.address || "")}</span></span></div>
      <div class="code"><span class="hint">Picking up order</span><b>${tail ? esc(code.slice(0, -3)) + `<u>${esc(tail)}</u>` : esc(code)}</b><span class="hint">${tail ? "Show this, or say the last 3 digits" : "Show this at the counter"}</span></div>
      <div class="grid2">${j.bag_count ? `<div class="box row">${icon("bag")}<span><b>${esc(bags(j))}</b><br><span class="hint">Count them</span></span></div>` : ""}
        ${j.ready_at ? `<div class="box row ${ready ? "good" : ""}">${icon(ready ? "tick" : "clock")}<span><b>${ready ? (m > 0 ? "Almost ready" : "Should be ready") : m + " min"}</b><br><span class="hint">${m > 0 ? "Ready at" : "Since"} ${esc(hm(j.ready_at))}</span></span></div>` : ""}</div>
      ${j.dispatch_note ? `<h2>Note from dispatch</h2><p>${esc(j.dispatch_note)}</p>` : ""}
      <h2>Then deliver to</h2><p>${addr(d)}${j.distance_km ? ` <span class="hint">· ${km(j.distance_km)}</span>` : ""}</p></main>
    <div class="foot" data-job="${esc(j.id)}">${ready ? "" : `<p class="hint center">You can pick up when the food is almost ready.</p>`}
      <div class="act-row">${contactBtn(j)}<button class="btn btn-go main ${ready ? "" : "dim"}" data-act="picked" type="button">I have the food</button></div></div>`;
}
function customerView(j, q, offers) {
  const d = j.dropoff || {}, door = d.handoff_mode === "door", who = esc(custName(j));
  return `${popCard(q, offers)}<section class="panel tall" data-job="${esc(j.id)}"><div class="fab">${menuBtn()}</div>${errLine()}${stopLine()}<h1 class="addr">${esc(d.address || "Address not given")}</h1>
    <div class="chips">${d.unit ? `<span class="chip"><b>Unit ${esc(d.unit)}</b></span>` : ""}<span class="chip">${who}</span>${j.bag_count ? `<span class="chip">${esc(bags(j))}</span>` : ""}<span class="chip">${esc(j.order_code)}</span></div>
    ${d.notes ? `<div class="box warn"><b>${esc(d.notes)}</b><br><span class="small">Note from ${who}</span></div>` : ""}
    <p class="ask"><b>${door ? `${who} asked you to leave it at the door` : `Hand it to ${who}`}</b><br><span class="hint">${door ? "Take a photo so everyone knows it arrived." : "A photo is optional."}</span></p>
    <button class="btn btn-go main" data-act="${door ? "door" : "handed"}" type="button">${door ? icon("camera") + "Leave at door" : "Handed to " + who}</button>
    <div class="grid2 gap-top"><button class="btn btn-s" data-act="${door ? "handed" : "door"}" type="button">${door ? "Handed to " + who : "Leave at door"}</button><button class="btn btn-s" data-act="contact" type="button">${icon("chat")}Contact${dotN(unreadAll(j))}</button></div>
    <button class="linkish" data-act="notyet" type="button">Not there yet? Back to the map</button></section>`;
}
/* Finish page: photo (needed at the door, or a note), then one button. */
function finishView(f) {
  const door = f.kind === "door";
  return `<header class="hd"><button class="icon-btn" id="flowBack" type="button" aria-label="Back">${icon("left")}</button><h1 class="grow">${door ? "Left at the door" : "Handed to " + esc(custName(f.job))}</h1></header>
    <main class="page with-foot">${f.url ? `<img class="photo-prev" src="${esc(f.url)}" alt="Your delivery photo">` : `<label class="photo-empty" for="photoIn">${icon("camera")}<b>Take a photo</b><span class="hint">${door ? "Show the food and the door" : "Optional"}</span></label>`}
      ${f.url ? `<label class="btn btn-s btn-block gap-top" for="photoIn">${icon("camera")}Take it again</label>` : ""}
      <input id="photoIn" type="file" accept="image/*" capture="environment" hidden>
      <div class="field"><label for="noteIn">Note <span class="hint">${door && !f.url ? "(needed if you can't take a photo)" : "(optional)"}</span></label><input id="noteIn" type="text" maxlength="300" value="${esc(f.note)}" placeholder="${door ? "By the side door" : ""}"></div>
      <div id="dlvErr" role="alert">${f.error ? `<div class="note note-err">${esc(f.error)}</div>` : ""}</div></main>
    <div class="foot"><button class="btn btn-go main" id="doneBtn" type="button" ${f.saving ? "disabled" : ""}>${f.saving ? "Saving…" : "Finish delivery"}</button></div>`;
}
function savedView() {
  const next = queue()[0];
  return `<header class="hd"><h1 class="grow">${mySaved().length === 1 ? "Delivery saved" : "Deliveries saved"}</h1></header>
    <main class="page with-foot"><div class="box warn row top-align">${icon("nosig")}<span><b>Not sent yet. You can drive on.</b><br><span class="small">The photo and place are saved on this phone. They send by themselves when you have signal and this app is open.</span></span></div>
      <h2>Waiting to send</h2><ul class="list">${mySaved().map((x) => `<li class="li">${mk("drop")}<span class="grow"><b>${esc(x.address || x.order_code)}</b><span class="hint">${esc(x.order_code)} · ${x.kind === "door" ? "left at the door" : "handed over"} at ${esc(clock(x.at))}${x.blob ? " · photo saved" : ""}</span>${x.error ? `<span class="err">${esc(x.error)}</span>` : ""}</span>${x.error ? `<button class="btn btn-s" data-drop-saved="${esc(x.job_id)}" type="button">Remove</button>` : ""}</li>`).join("")}</ul>
      <p class="hint gap-top">Dispatch still sees ${mySaved().length === 1 ? "this job" : "these jobs"} as on the way until then.</p></main>
    <div class="foot"><button class="btn btn-go main" id="savedOk" type="button">${next ? "Start next job" : "Back to the map"}</button><button class="btn btn-s btn-block gap-top" id="savedTry" type="button">Try sending now</button></div>`;
}
function doneView(j) {
  const next = queue()[0], t = today();
  return `<main class="page with-foot done"><span class="big-tick">${icon("tick")}</span><h1>Delivered</h1><p class="hint">${addr(j.dropoff || {})} at ${esc(clock(j.done_at))}</p>
    ${payLine(j)}<dl class="kv-list"><div><dt>Today</dt><dd>${S.money ? `${money(t.cents)} · ${t.jobs.length} ${t.jobs.length === 1 ? "delivery" : "deliveries"}` : "…"}</dd></div><div><dt>Owed to you</dt><dd>${S.money ? money(S.money.owed_cents) : "…"}</dd></div></dl>
    ${next ? `<h2>Up next</h2><div class="box row">${mk("shop")}<span class="grow"><b>${esc((next.pickup || {}).name)}</b><span class="hint">${esc(next.order_code)}${next.ready_at ? " · " + esc(readyShort(next)) : ""}</span></span><b>${money(next.pay_cents)}</b></div>` : ""}</main>
    <div class="foot"><button class="btn btn-go main" id="nextBtn" type="button">${next ? "Start next job" : "Back to the map"}</button></div>`;
}

/* ---------- Earnings: one tab for money, trips and payments ---------- */
const localDay = (t) => { const d = new Date(t); return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); };
function today() {
  const jobs = ((S.money && S.money.week_jobs) || []).filter((j) => localDay(j.delivered_at) === localDay(Date.now()));
  return { jobs, cents: jobs.reduce((n, j) => n + (j.pay_cents || 0), 0) };
}
const pageHd = (t, right) => `<header class="hd"><button class="icon-btn" id="pageBack" type="button" aria-label="Back">${icon("left")}</button><h1 class="grow">${t}</h1>${right || ""}</header>`;
const jobRow = (name, sub, right, attr) => `<li><button class="li" ${attr} type="button"><span class="grow"><b>${esc(name)}</b><span class="hint ell">${sub}</span></span>${right}</button></li>`;
const METHOD = { etransfer: "E-transfer", cash: "Cash" };
function moneyView() {
  const m = S.money, head = `<header class="hd"><h1 class="grow">Earnings</h1></header>`;
  if (!m) return `${head}<main class="page"><p class="empty">${S.loadError ? esc(S.loadError) : "Loading…"}</p></main>`;
  const wk = m.week_jobs || [], sum = (a, k) => a.reduce((n, j) => n + (j[k] || 0), 0), t = today();
  const start = new Date(m.week_start + "T12:00:00"), days = [...Array(7)].map((_, i) => { const d = new Date(start); d.setDate(d.getDate() + i);
    return { d, c: sum(wk.filter((j) => localDay(j.delivered_at) === localDay(d)), "pay_cents"), on: localDay(d) === localDay(Date.now()) }; });
  const top = Math.max(1, ...days.map((x) => x.c)), due = (m.payments || []).filter((p) => p.status === "recorded");
  return `${head}<main class="page">${errLine()}<p class="hint">Owed to you by ${esc(S.me.company)}</p><p class="owed">${money(m.owed_cents)}</p>
    ${due.map((p) => `<div class="box warn gap-top"><b>Did you get ${money(p.amount_cents)}${METHOD[p.method] ? " by " + METHOD[p.method].toLowerCase() : ""}?</b><br><span class="small">${esc(S.me.company)} marked it paid on ${esc(day(p.at))}.</span>
      <div class="grid2 gap-top"><button class="btn plain" data-pay-no="${esc(p.id)}" type="button">Not received</button><button class="btn btn-ok" data-pay-yes="${esc(p.id)}" type="button">Yes, got it</button></div></div>`).join("")}
    <h2 class="row"><span class="grow">This week</span><span>${money(sum(wk, "pay_cents"))}</span></h2><p class="hint">${wk.length} ${wk.length === 1 ? "delivery" : "deliveries"} · ${money(sum(wk, "tip_cents"))} in tips</p>
    <div class="bars">${days.map((x) => `<div class="${x.on ? "on" : ""}"><span>${x.c ? "$" + Math.round(x.c / 100) : ""}</span><i style="height:${x.c ? Math.max(6, Math.round(x.c / top * 66)) : 3}px"></i>${x.d.toLocaleDateString([], { weekday: "narrow" })}</div>`).join("")}</div>
    <h2 class="row"><span class="grow">Today</span><span>${money(t.cents)}</span></h2>
    <ul class="list">${t.jobs.map((j) => jobRow(j.restaurant, `${esc(clock(j.delivered_at))} · ${esc(j.order_code)}`, `<b>${money(j.pay_cents)}</b>`, `data-code="${esc(j.order_code)}"`)).join("") || `<li class="hint pad">No deliveries yet today.</li>`}</ul>
    <h2>History</h2><ul class="list"><li><button class="li" data-page="trips" type="button">${icon("clock")}<b class="grow">Past trips</b>${icon("chev")}</button></li>
      <li><button class="li" data-page="payments" type="button">${icon("money")}<b class="grow ell">Payments from ${esc(S.me.company)}</b>${icon("chev")}</button></li></ul></main>`;
}
const TRIP_STATUS = { delivered: ["Delivered", "green"], cancelled: ["Cancelled", "red"], cannot_cover: ["Not covered", "red"] };
function tripsView() {
  const t = S.trips; let last = "";
  const rows = (t || []).map((x) => { const d = day(x.at), head = d !== last ? `<li class="day-head">${esc(d)}</li>` : ""; last = d;
    const st = TRIP_STATUS[x.status] || [x.status, ""];
    return head + jobRow(x.pickup_name, `${esc(clock(x.at))} · ${esc(x.dropoff_address || x.dropoff_area || "customer")}`, x.status === "delivered" ? `<b>${money(x.pay_cents)}</b>` : `<span class="badge ${st[1]}">${esc(st[0])}</span>`, `data-trip="${esc(x.id)}"`); }).join("");
  return `${pageHd("Past trips")}<main class="page">${S.tripsError ? `<div class="note note-err">${esc(S.tripsError)}</div>` : ""}
    ${t ? `<ul class="list">${rows || `<li class="empty">No trips yet. Finished deliveries show up here.</li>`}</ul>` : S.tripsError ? "" : `<p class="empty">Loading…</p>`}
    ${t && t.length && !S.tripsDone ? `<button class="btn btn-s btn-block gap-top" id="moreTrips" type="button">Show older trips</button>` : ""}</main>`;
}
function paymentsView() {
  const ps = (S.money && S.money.payments) || [];
  return `${pageHd("Payments")}<main class="page"><p class="hint">${esc(S.me.company)} pays you directly. You confirm each payment.</p>
    <ul class="list gap-top">${ps.map((p) => `<li class="li"><span class="grow"><b>${money(p.amount_cents)}</b><span class="hint">${METHOD[p.method] || "Other"} · ${esc(day(p.at))}</span></span>
      <span class="badge ${p.status === "confirmed" ? "green" : p.status === "recorded" ? "amber" : "red"}">${p.status === "confirmed" ? "You got it" : p.status === "recorded" ? "Needs your answer" : "Not received"}</span></li>`).join("") || `<li class="empty">No payments recorded yet.</li>`}</ul></main>`;
}
/* Order details. The proof comes first: it is what protects the driver if someone says it never arrived. */
const far = (m) => m == null ? "" : m >= 1000 ? (m / 1000).toFixed(1) + " km" : m + " m";
function tripView(x) {
  const st = TRIP_STATUS[x.status] || [x.status, ""], base = (x.pay_cents || 0) - (x.tip_cents || 0);
  const proof = x.status !== "delivered" ? "" : `<h2 class="first">Proof of delivery</h2>
    ${x.photo_url ? `<button class="proof" id="openPhoto" type="button" aria-label="Open the delivery photo">${S.photo && S.photo.id === x.id && S.photo.url ? `<img src="${esc(S.photo.url)}" alt="Delivery photo"><span class="chip">Tap to open</span>` : `<span class="hint">${S.photo && S.photo.id === x.id && S.photo.error ? esc(S.photo.error) : "Loading the photo…"}</span>`}</button>`
      : `<div class="box row"><span class="ok-dot">${icon("tick")}</span><span class="grow"><b>${x.proof === "door" ? "Left at the door" : x.proof === "handed" ? "Handed to the customer" : "Delivered"}</b></span></div>`}
    <dl class="kv-list"><div><dt>${x.photo_url ? (x.proof === "door" ? "Left at the door" : "Handed to the customer") : "Time"}</dt><dd>${esc(clock(x.delivered_at))}</dd></div>
      ${x.distance_m != null ? `<div><dt>Distance from the address</dt><dd class="${x.distance_m <= 100 ? "good-t" : ""}">${far(x.distance_m)}</dd></div>` : ""}
      ${x.note ? `<div><dt>Your note</dt><dd>${esc(x.note)}</dd></div>` : ""}</dl>`;
  return `${pageHd("Order " + esc(x.order_code), `<span class="badge ${st[1]}">${esc(st[0])}</span>`)}<main class="page">${proof}
    <h2>Trip</h2><ol class="stops">${stop("shop", esc(x.pickup_name), esc(x.pickup_address || ""), esc(hm(x.picked_up_at)))}${stop("drop", esc(x.dropoff_address || x.dropoff_area || "Customer"), km(x.distance_km), esc(hm(x.delivered_at)))}</ol>
    ${x.status === "delivered" ? `<h2>Pay</h2><dl class="kv-list"><div><dt>Delivery</dt><dd class="reg">${money(base)}</dd></div><div><dt>Tip</dt><dd class="reg">${money(x.tip_cents || 0)}</dd></div><div><dt><b>You earned</b></dt><dd>${money(x.pay_cents || 0)}</dd></div></dl>` : ""}</main>`;
}
function photoView(x) {
  return `${pageHd("Delivery photo")}<main class="page"><img class="photo-full" src="${esc((S.photo || {}).url || "")}" alt="Delivery photo">
    <p class="gap-top"><b>${x.proof === "door" ? "Left at the door" : "Handed to the customer"}</b>${x.note ? ". " + esc(x.note) : ""}</p><p class="hint">${esc(x.order_code)} · ${esc(day(x.delivered_at))} at ${esc(clock(x.delivered_at))}</p>
    ${x.proof_lat != null ? `<h2>Where you were</h2><div class="proof-map" id="proofMap"><span class="credit">© OpenStreetMap · OpenFreeMap</span></div>` : ""}
    ${x.distance_m != null ? `<p class="gap-top"><b class="${x.distance_m <= 100 ? "good-t" : ""}">${far(x.distance_m)} from the address.</b> <span class="hint">${esc(x.dropoff_address || "")}</span></p>` : ""}</main>`;
}

/* ---------- Account ---------- */
function accountView(me) {
  const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone, ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const perm = "Notification" in window ? Notification.permission : "none";
  return `<header class="hd"><h1 class="grow">Account</h1></header><main class="page"><div class="row"><span class="face">${esc(me.name.split(/\s+/).map((w) => w[0] || "").slice(0, 2).join("").toUpperCase())}</span><span class="grow"><b>${esc(me.name)}</b><span class="hint ell">${esc(me.company)} · ${esc(D.email())}</span></span></div>
    <h2>Alerts</h2><ul class="list"><li class="li">${icon("bell")}<span class="grow"><b>New-job alerts</b><span class="hint">${pushFor ? "They also reach you when your phone is locked." : ios && !installed ? "To get them on a locked iPhone, add Driver to your home screen and open it from there." : perm === "denied" ? "Blocked. Allow notifications for this app in your phone's settings." : "Turn them on to hear about jobs when your phone is locked."}</span></span>${perm === "granted" ? `<span class="badge green">On</span>` : perm === "default" ? `<button class="btn btn-s" id="notifyBtn" type="button">Turn on</button>` : `<span class="badge">Off</span>`}</li>
      <li><button class="li" id="soundBtn" type="button">${icon("bell")}<b class="grow">Test the sound</b>${icon("chev")}</button></li></ul>
    ${installed ? "" : `<h2>App</h2><div class="box"><b>Put Driver on your home screen</b><br><span class="hint">${installPrompt ? "It then opens full screen, like any other app." : ios ? "In Safari, tap the Share button, then Add to Home Screen." : "Open your browser menu, then tap Install app or Add to Home screen."}</span>${installPrompt ? `<button class="btn btn-go btn-block gap-top" id="instBtn" type="button">Install</button>` : ""}</div>`}
    <h2>Delivery companies</h2>${companyList()}<ul class="list">${me.company_phone ? `<li><a class="li" href="tel:${esc(tel(me.company_phone))}">${icon("phone")}<b class="grow ell">Call ${esc(me.company)}</b>${icon("chev")}</a></li>` : ""}
      <li><button class="li" id="outBtn" type="button">${icon("out")}<span class="grow"><b>Sign out</b>${me.online ? `<span class="hint">Go offline first</span>` : ""}</span></button></li></ul>
    <p class="version">Driver · v${VERSION}</p></main>`;
}
/* The driver's companies. Jobs, chats, pay and location stay inside the active one. */
function companyList() {
  return `<ul class="list cos">${S.companies.map((c) => { const ok = c.status === "active" && c.company_status === "approved";
    return `<li class="li">${coBadge(c.company, c.color)}<span class="grow"><b>${esc(c.company)}</b>${!ok ? `<span class="hint">${c.status === "paused" ? "They paused you" : "Waiting for approval"}</span>` : c.current ? `<span class="hint">You drive for them now</span>` : ""}</span>
      ${c.current ? `<span class="badge ${ok ? "green" : ""}">${ok ? "Active" : "Selected"}</span>` : ok ? `<button class="btn btn-s" data-switch="${esc(c.id)}" type="button">Switch</button>` : ""}</li>`; }).join("")}
    <li><button class="li" data-add-co type="button">${icon("plus")}<b class="grow">Add a company</b>${icon("chev")}</button></li></ul>`;
}
function bindCompanies(root) {
  root.querySelectorAll("[data-switch]").forEach((b) => b.onclick = () => switchTo(b.dataset.switch));
  root.querySelectorAll("[data-add-co]").forEach((b) => b.onclick = () => { closeSheet(); S.adding = true; render(); scrollTo(0, 0); });
}
async function companySheet() {
  await loadCompanies(); sheet(`<h2>Who are you driving for?</h2><p class="hint">You see one company's jobs at a time. Pay is kept separate for each.</p>${companyList()}`, render);
  bindCompanies($("sheetRoot"));
}
async function switchTo(id) {
  const c = S.companies.find((x) => x.id === id); if (!c || S.busy) return;
  if (S.me && queue().length) return toast("Finish or give back your job before switching.");
  if (S.me && mySaved().some((x) => !x.error)) return toast("A delivery is still waiting to send. Get signal first, then switch.");
  S.busy = "1"; const wasOn = S.me && S.me.online;
  try { await D.rpc("driver_switch", { p_driver: id }); }
  catch (e) { S.busy = ""; return toast(e.message); }
  S.busy = ""; closeSheet(); forget(); await refresh();
  toast(`You now drive for ${c.company}.${wasOn ? " Go online when you are ready." : ""}`);
}
/* Everything on screen belongs to one company: clear it when the company or the person changes. */
function forget() {
  stopTracking(); stopRing(); setStop(false); Object.assign(S, { me: null, jobs: null, money: null, trips: null, trip: null, photo: null, chat: null, done: null, savedPage: false, paused: null, wait: null, notDriver: false, companies: [], tab: "jobs", page: "" }); known = null; lastHtml = "";
}
const JOINED = "delivery-driver-joined";
function joinedPending() {
  try { const j = JSON.parse(localStorage.getItem(JOINED) || "null"); return j && j.email === D.email() ? j : null; } catch (e) { return null; }
}
function waitingView(j) {
  return `<div class="wrap">${brand()}
    <h1>You have joined ${esc(j.company)}</h1>
    <p class="sub" style="margin-top:8px">${esc(j.company)} is still waiting for approval. You can go online and get jobs as soon as they are approved.</p>
    <button class="btn btn-go btn-big btn-block" id="againBtn" type="button" style="margin-top:20px">Check again</button>
    <button class="btn btn-s btn-block" id="codeBtn" type="button" style="margin-top:12px">${S.companies.length ? "Add another company" : "I have a different code"}</button>${S.companies.length > 1 ? companyList() : ""}
    <button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:12px">Sign out (${esc(D.email())})</button>
    <p class="version">Driver · v${VERSION}</p></div>`;
}
function joinView() {
  return `<div class="wrap">${brand()}
    <h1>${S.adding ? "Add a delivery company" : "Join your delivery company"}</h1>
    <p class="sub">${S.adding ? "Their dispatcher gives you a 10-character code. You stay with your other companies." : "Your dispatcher gives you a 10-character code."}</p>
    <form id="joinForm" novalidate><div class="field"><label for="joinCode">Code</label>
      <input id="joinCode" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="14"></div>
      <div id="joinErr"></div>
      <button class="btn btn-go btn-big btn-block" type="submit" style="margin-top:18px">Join</button></form>
    ${S.adding ? `<button class="btn btn-s btn-block" id="addBack" type="button" style="margin-top:14px">Back</button>` : `<button class="btn btn-s btn-block" id="outBtn" type="button" style="margin-top:14px">Sign out (${esc(D.email())})</button>`}
    <p class="version">Driver · v${VERSION}</p></div>`;
}
/* ---------- the map (lives outside #root so re-renders do not reload it) ---------- */
let dmap = null, dmapEl = null, mapReady = false, meMk = null, jobMks = [], pinKey = "", proofMap = null;
const CAM = { key: "", follow: true };   // follow = the map moves with the driver; dragging it pauses that
const dark = matchMedia("(prefers-color-scheme: dark)").matches;
const TO_SHOP = dark ? "#eef1f6" : "#000000";   // black would vanish on the night map
const toCust = () => colourOf(S.me && S.me.color)[dark ? 3 : 0];   // the way to the customer is in the company's colour
const mapStyle = () => `https://tiles.openfreemap.org/styles/${dark ? "dark" : "positron"}`;
/* Quieter map: no business dots, and roads that can be seen at night. */
function calm(m) {
  m.getStyle().layers.forEach((l) => {
    if (/poi/i.test(l.id)) m.setLayoutProperty(l.id, "visibility", "none");
    if (!dark) return;
    const set = (k, v) => { try { m.setPaintProperty(l.id, k, v); } catch (e) {} };
    if (l.type === "background") set("background-color", "#121722");
    else if (l.type === "fill") set("fill-color", /water/.test(l.id) ? "#1b2b42" : "#171d29");
    else if (l.type === "line" && /highway|road|motorway|street/i.test(l.id)) set("line-color", /casing/.test(l.id) ? "#121722" : "#3a4558");
    else if (l.type === "symbol") { set("text-color", "#9aa5b8"); set("text-halo-color", "#121722"); }
  });
}
function showMap(on) {
  if (!on) { if (dmapEl) dmapEl.hidden = true; return; }
  if (!dmapEl) {
    dmapEl = document.createElement("div"); dmapEl.className = "dmap"; document.body.prepend(dmapEl);
    try {
      dmap = new maplibregl.Map({ container: dmapEl, style: mapStyle(), center: [-63.665, 44.774], zoom: 11, attributionControl: false });
      dmap.on("load", () => {
        calm(dmap);
        const ls = dmap.getStyle().layers; let k = ls.length; while (k && ls[k - 1].type === "symbol") k--;
        const under = ls[k] && ls[k].id, none = { type: "FeatureCollection", features: [] };
        dmap.addSource("legs", { type: "geojson", data: none });
        dmap.addLayer({ id: "legs", type: "line", source: "legs", filter: ["==", ["get", "road"], 1], layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": ["get", "color"], "line-width": 5, "line-offset": ["get", "offset"] } }, under);
        dmap.addLayer({ id: "legs-dash", type: "line", source: "legs", filter: ["==", ["get", "road"], 0],
          paint: { "line-color": ["get", "color"], "line-width": 3, "line-dasharray": [1.5, 1.5] } }, under);
        mapReady = true; drawMap();
      });
      dmap.on("dragstart", () => { CAM.follow = false; });
    } catch (e) { dmap = null; }
  }
  const was = dmapEl.hidden; dmapEl.hidden = false;
  if (dmap) { if (was) dmap.resize(); drawMap(); }
}
function pinEl(cls, html, label) { const e = document.createElement("div"); e.className = cls; e.innerHTML = html || ""; e.setAttribute("aria-label", label); return e; }

/* ---------- turn-by-turn: road route + next turn (OSRM) ---------- */
const newRoute = () => ({ key: "", coords: null, steps: [], ci: [], last: 0, at: 0, busy: false, fail: 0 });
const RT = newRoute(), R2 = newRoute();   // RT: the leg being driven. R2: restaurant to customer, shown with an offer or a new job.
/* Offers carry no map points, and a typed address can arrive without one. Look the address up here (Photon, OpenStreetMap data).
   Each place: { at: [lng, lat], exact }. exact means the house number matched; an offer's drop-off is only ever its street. */
const PLACES = {}; let areasP = null;
const fsaOf = (t) => ((String(t || "").toUpperCase().match(/\b([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])(?:\s?\d[ABCEGHJ-NPRSTV-Z]\d)?\b/) || [])[1]) || "";
const getJson = async (u) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error("" + r.status); return await r.json(); } finally { clearTimeout(t); } };
const areaMid = async (fsa) => { if (!fsa) return null;
  areasP = areasP || getJson("../shared/ns-fsa.geojson").catch(() => { areasP = null; return null; });
  const g = await areasP, f = g && g.features.find((x) => x.properties.fsa === fsa); return f ? [f.properties.lng, f.properties.lat] : null; };
const plain = (t) => String(t || "").toLowerCase().replace(/\bstreet\b/g, "st").replace(/\broad\b/g, "rd").replace(/\bavenue\b/g, "ave").replace(/\bdrive\b/g, "dr").replace(/[^a-z0-9]/g, "");
function placeOf(text) {
  text = String(text || "").trim(); if (!text) return null;
  const p = PLACES[text] = PLACES[text] || { at: null, exact: false, busy: false, tries: 0, next: 0 };
  if (!p.at && !p.busy && p.tries < 3 && Date.now() >= p.next) { p.busy = true; p.tries++;
    findPlace(text).then((x) => { if (x) Object.assign(p, x); }).catch(() => {}).finally(() => { p.busy = false; p.next = Date.now() + 4000; drawMap(); }); }
  return p.at ? p : null;
}
async function findPlace(text) {
  const fsa = fsaOf(text), mid = await areaMid(fsa), near = mid;
  const parts = text.split(",").map((x) => x.trim()).filter(Boolean), first = parts[0] || "", num = (first.match(/^(\d+)[a-z]?\s+/i) || [])[1] || "";
  const street = plain(first.replace(/^\d+[a-z]?\s+/i, "")), q = parts.filter((x) => !fsaOf(x)).join(", ") + (/canada/i.test(text) ? "" : ", Canada");
  if (fsaOf(first)) return mid && { at: mid, exact: false };   // only a postal area is known
  const d = await getJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=10&lang=en${near ? `&lat=${near[1]}&lon=${near[0]}` : ""}&bbox=-141,42,-52,72`);
  const hits = ((d && d.features) || []).map((f) => { const p = f.properties || {}, at = f.geometry.coordinates;
    return { at, house: !!num && p.housenumber === num, same: plain(p.street || p.name) === street, away: near ? metres(near, at) : 0 }; })
    .filter((h, i, all) => h.same && (mid ? h.away < 12000 : all.filter((x) => x.same).every((x) => metres(x.at, h.at) < 12000))).sort((a, b) => b.house - a.house || a.away - b.away);   // the same street name exists in many towns
  if (hits[0]) return { at: hits[0].at, exact: hits[0].house };
  return mid && { at: mid, exact: false };
}
const offerDrop = (o) => [o.dropoff_street, o.dropoff_area].filter(Boolean).join(", ");
/* The two ends of a trip: the server's points first, then looked up. A rough point is fine for the
   overview (rough = true), but turn-by-turn needs an exact address, so nobody is sent to the middle of a street. */
function endsOf(j, offer, rough) {
  const p = offer ? { lat: j.pickup_lat, lng: j.pickup_lng, address: j.pickup_address } : j.pickup || {}, d = offer ? { lat: j.dropoff_lat, lng: j.dropoff_lng, address: offerDrop(j) } : j.dropoff || {};
  const end = (x) => { if (x.lat != null && x.lng != null) return { at: [Number(x.lng), Number(x.lat)], exact: true };
    const f = placeOf(x.address); return f && (rough || f.exact) ? f : null; };
  return { shop: end(p), drop: end(d) };
}
/* An offer can be taken once its distance shows (Dec 31: a $5 job of about 17 km was taken blind). After 10 seconds
   without an answer it opens anyway, so a map problem never costs a driver the job. */
const offerSeen = {};
const distWait = (o) => { offerSeen[o.id] = offerSeen[o.id] || Date.now(); return /^Working/.test(tripText(o)) && Date.now() - offerSeen[o.id] < 10000; };
function offerReady() {
  const o = ((S.jobs && S.jobs.offers) || [])[0], b = o && document.querySelector(".tall [data-offer-yes]"); if (!b || b.dataset.offerYes !== o.id) return;
  const w = distWait(o); if (b.disabled !== w) b.disabled = w;
}
setInterval(offerReady, 1000);
function tripText(j) {
  const tail = " from the restaurant to the customer";
  if (j.distance_km) return km(j.distance_km) + tail;
  if (R2.key === j.id && R2.coords) return (R2.rough ? "About " : "") + km(R2.total / 1000) + tail;
  const stuck = [j.pickup_address || (j.pickup || {}).address, j.dropoff ? j.dropoff.address : offerDrop(j)].some((t) => { const p = PLACES[String(t || "").trim()]; return !t || p && !p.at && !p.busy && p.tries > 2; });
  return stuck || R2.key === j.id && R2.fail ? "Distance not known yet" : "Working out the distance…";
}
const metres = (a, b) => { const R = 6371000, r = Math.PI / 180, dLa = (b[1] - a[1]) * r, dLo = (b[0] - a[0]) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const bearing = (a, b) => Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI;
const distTxt = (m) => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + " km" : (m >= 100 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10)) + " m";
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function turnText(st) {
  const m = st.maneuver || {}, mod = m.modifier || "", road = st.name ? " onto " + st.name : "";
  switch (m.type) {
    case "arrive": return "Arrive";
    case "depart": return "Head " + (m.bearing_after != null ? ["north","northeast","east","southeast","south","southwest","west","northwest"][Math.round(m.bearing_after / 45) % 8] : "out") + road;
    case "roundabout": case "rotary": return "At the roundabout, take exit " + (m.exit || 1) + road;
    case "merge": return "Merge" + (mod ? " " + mod : "") + road;
    case "on ramp": return "Take the ramp" + (mod ? " on the " + mod.replace("slight ", "") : "") + road;
    case "off ramp": return "Take the exit" + (mod ? " on the " + mod.replace("slight ", "") : "") + road;
    case "fork": return "Keep " + (mod.includes("left") ? "left" : "right") + " at the fork" + road;
    case "continue": case "new name": return (mod && mod !== "straight" ? "Keep " + mod.replace("slight ", "") : "Continue straight") + road;
    default: return mod === "uturn" ? "Make a U-turn" + road : !mod || mod === "straight" ? "Continue straight" + road : cap(mod) + road;
  }
}
const ARROW = { left: "M17 20V11a2 2 0 0 0-2-2H5M10 4 5 9l5 5", right: "M7 20V11a2 2 0 0 1 2-2h10M14 4l5 5-5 5", straight: "M12 20V4M6 10l6-6 6 6", uturn: "M8 20V9a4 4 0 0 1 8 0v4M12 10l4 4 4-4" };
function arrowFor(st) { const m = st.maneuver || {}, mod = m.modifier || "straight";
  const k = m.type === "arrive" ? "straight" : mod.includes("uturn") ? "uturn" : mod.includes("left") ? "left" : mod.includes("right") ? "right" : "straight";
  return `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROW[k]}"/></svg>`; }
async function fetchRoute(R, key, a, b) {
  if (R.busy) return; R.busy = true;
  if (R.key !== key) { R.key = key; R.coords = null; R.fail = 0; }
  try {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson&steps=true`, { signal: ctrl.signal });
    const j = await res.json(); clearTimeout(t);
    const rt = j && j.routes && j.routes[0]; if (!rt) throw new Error("no route");
    R.coords = rt.geometry.coordinates; R.steps = (rt.legs[0] && rt.legs[0].steps) || []; R.last = 0; R.fail = 0;
    R.total = rt.distance; R.secs = rt.duration;
    /* where each turn sits along the line */
    let from = 0;
    R.ci = R.steps.map((st) => { let best = Infinity, at = from;
      for (let i = from; i < R.coords.length; i++) { const d = metres(R.coords[i], st.maneuver.location); if (d < best) { best = d; at = i; } if (d < 1) break; }
      from = at; return at; });
  } catch (e) { R.fail++; }
  R.at = Date.now(); R.busy = false; drawMap();
}
/* The driver's place on the line. Looks ahead of the last place first, so a road used twice does not confuse it. */
function snap(R, here) {
  const cs = R.coords, k = Math.cos(here[1] * Math.PI / 180);
  const scan = (from) => { let best = null;
    for (let i = from; i < cs.length - 1; i++) {
      const ax = (cs[i][0] - here[0]) * k, ay = cs[i][1] - here[1], dx = (cs[i + 1][0] - cs[i][0]) * k, dy = cs[i + 1][1] - cs[i][1], l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, p = [cs[i][0] + (cs[i + 1][0] - cs[i][0]) * t, cs[i][1] + (cs[i + 1][1] - cs[i][1]) * t], d = metres(here, p);
      if (!best || d < best.d - 5) best = { i, p, d };
    }
    return best; };
  let s = scan(Math.max(0, R.last - 2)); if (!s || s.d > 60) s = scan(0) || s;
  if (s) R.last = s.i;
  return s;
}
function progress(R, here) {
  const s = snap(R, here); if (!s) return null;
  const ahead = [s.p, ...R.coords.slice(s.i + 1)];
  let n = R.ci.findIndex((c) => c > s.i); if (n < 0) n = R.steps.length - 1;
  let left = 0, toTurn = 0;
  for (let i = 1; i < ahead.length; i++) { left += metres(ahead[i - 1], ahead[i]); if (s.i + i === R.ci[n]) toTurn = left; }
  return { off: s.d, ahead, left, toTurn, step: R.steps[n], secs: R.total ? R.secs * left / R.total : 0, dir: ahead.length > 1 ? bearing(ahead[0], ahead[1]) : 0 };
}
function showTurn(g) {
  const el = $("turnBar"), eta = $("etaTxt");
  if (el) { el.hidden = !g || !g.step;
    if (g && g.step) { const h = `<span class="turn-ico">${arrowFor(g.step)}</span><span class="grow"><b>${esc(distTxt(g.toTurn))}</b><span>${esc(turnText(g.step))}</span></span>`; if (el._h !== h) { el._h = h; el.innerHTML = h; } } }
  if (eta && g) { const m = Math.max(1, Math.round(g.secs / 60)); eta.innerHTML = `<em>${m} min</em> · ${esc(distTxt(g.left))} · ${esc(hm(Date.now() + g.secs * 1000))}`; }
  else if (eta) eta.textContent = RT.fail ? "No directions right now" : "Finding the way…";
}
const panelH = () => { const p = document.querySelector(".panel"); return p ? Math.round(innerHeight - p.getBoundingClientRect().top) : 0; };
function drawMap() {
  if (!dmap || !mapReady || dmapEl.hidden) return;
  const pos = S.pos, here = pos && [pos.lng, pos.lat], view = S.me ? screen() : "signin", j = queue()[0];
  const offer = view === "offer" ? S.jobs.offers[0] : null, trip = offer || j, both = view === "new" || !!offer;   // both legs show
  const onJob = !!offer || !!j && ["new", "drive", "door"].includes(view), toCustomer = onJob && !offer && j.status === "picked_up";
  const ends = onJob ? endsOf(trip, !!offer, both) : {}, shop = ends.shop ? ends.shop.at : null, drop = ends.drop ? ends.drop.at : null;
  /* pins: only redrawn when they change */
  const pk = [view, trip && trip.id, toCustomer, shop, drop].join();
  if (pk !== pinKey) {
    pinKey = pk; jobMks.forEach((m) => m.remove()); jobMks = [];
    const pin = (at, cls, ic, label) => jobMks.push(new maplibregl.Marker({ element: pinEl("jpin " + cls, icon(ic), label), offset: [0, -26] }).setLngLat(at).addTo(dmap));   /* stands above its spot, so the driver's own arrow is never hidden under it */
    if (shop && !toCustomer) pin(shop, "shop", "store", (offer ? offer.pickup_name : (j.pickup || {}).name) || "Restaurant");
    if (drop && (toCustomer || both)) pin(drop, "drop", "pin", offer ? "Customer, about here" : "Customer");
  }
  /* On an offer or a new job both legs show; side by side where they share a road. */
  const lines = [], add = (coords, color, road) => lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: { color, road, offset: both ? 4 : 0 } });
  const dest = toCustomer ? drop : shop, key = onJob ? trip.id + ":" + toCustomer : "";
  let g = null;
  if (onJob && here && dest && view !== "door") {
    g = RT.key === key && RT.coords ? progress(RT, here) : null;
    const age = Date.now() - RT.at, off = g ? g.off : 0;
    /* a new way: at once for a new leg, in a few seconds after a missed turn, slower if the service is failing */
    if (!RT.busy && (RT.key !== key || (RT.fail ? age > (RT.fail < 3 ? 3000 : 60000) : off > 80 && age > (off > 300 ? 3000 : 6000)))) fetchRoute(RT, key, here, dest);
    if (off > 300) g = null;   // too far away for the old turns to mean anything
    add(g ? g.ahead : [here, dest], toCustomer ? toCust() : TO_SHOP, g ? 1 : 0);
  }
  if (both && shop && drop) {
    if (!R2.busy && (R2.key !== trip.id || (R2.fail && R2.fail < 4 && Date.now() - R2.at > 3000))) { R2.rough = !(ends.shop.exact && ends.drop.exact); fetchRoute(R2, trip.id, shop, drop); }
    const road = R2.key === trip.id && R2.coords;
    add(road || [shop, drop], toCust(), road ? 1 : 0);
  }
  if (both && $("tripTxt")) $("tripTxt").textContent = tripText(trip);
  offerReady();
  dmap.getSource("legs").setData({ type: "FeatureCollection", features: lines });
  if (view === "drive" && here && dest) showTurn(g);
  const dir = g && g.off < 30 ? g.dir : pos && pos.heading != null && pos.speed > 2 ? pos.heading : g ? g.dir : 0;
  if (here && view !== "signin") {
    if (!meMk) meMk = new maplibregl.Marker({ element: pinEl("carpin", '<svg viewBox="0 0 24 24"><path d="M12 2.5 20 21l-8-4.5L4 21z"/></svg>', "You"), rotationAlignment: "map", pitchAlignment: "viewport" }).setLngLat(here).addTo(dmap);
    meMk.setLngLat(here).setRotation(dir);
  }
  if (view === "signin" && meMk) { meMk.remove(); meMk = null; }
  /* camera: once per screen, then it follows while driving */
  const ck = [view, key, both && [RT.key === key && !!RT.coords, R2.key === trip.id && !!R2.coords, shop, drop], !!here].join();
  const fresh = ck !== CAM.key; if (fresh) { CAM.key = ck; CAM.follow = true; }
  if (view === "drive" && here) {
    if (CAM.follow) dmap.easeTo({ center: here, zoom: 15.6, pitch: 48, bearing: dir, padding: { top: Math.min(260, innerHeight * .3), bottom: panelH(), left: 0, right: 0 }, duration: fresh ? 0 : 900, easing: (t) => t });
  } else if (fresh) {
    dmap.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    if (both && (shop || drop)) {
      const bb = new maplibregl.LngLatBounds(); [here, shop, drop].forEach((c) => c && bb.extend(c)); lines.forEach((l) => l.geometry.coordinates.forEach((c) => bb.extend(c)));
      dmap.fitBounds(bb, { padding: { top: 112, bottom: panelH() + 40, left: 45, right: 45 }, maxZoom: 15, pitch: 0, bearing: 0, duration: 0 });
    } else {
      const c = view === "door" ? drop || here : here;
      if (c) dmap.jumpTo({ center: c, zoom: view === "door" ? 16 : 14, pitch: 0, bearing: 0, padding: { top: 40, bottom: panelH(), left: 0, right: 0 } });
    }
  }
}

/* ---------- which screen ---------- */
function screen() {
  if (S.flow) return "finish";
  if (S.chat) return "chat";
  if (S.savedPage) return "saved";
  if (S.done) return "done";
  if (!S.me.online) return "offline";
  const j = queue()[0], offers = (S.jobs && S.jobs.offers) || [];
  if (!j) return offers.length ? "offer" : "waiting";
  if (!j.seen && j.status !== "at_restaurant" && j.status !== "picked_up") return "new";
  if (j.status === "at_restaurant") return "shop";
  return j.status === "picked_up" && atDoor(j.id) ? "door" : "drive";
}
const TABS = [["jobs", "map", "Drive"], ["money", "money", "Earnings"], ["account", "user", "Account"]];
const tabbar = () => `<nav class="tabbar">${TABS.map(([k, i, l]) => `<button class="${S.tab === k ? "on" : ""}" data-tab="${k}" type="button">${icon(i)}${l}</button>`).join("")}</nav>`;
let lastHtml = "";
/* Nothing is touched when nothing changed, so the 8-second refresh never eats a tap or moves the page. */
/* The main buttons, the arrow and the way to the customer take the colour of the company the driver is working for. Chats and warnings keep their own. */
function paintCo() { const c = colourOf(S.me && D.signedIn() ? S.me.color : ""), r = document.documentElement.style; r.setProperty("--co", c[0]); r.setProperty("--onco", c[1]); }
function paint(html, after) {
  if (html === lastHtml) return;
  lastHtml = html; if (proofMap) { proofMap.remove(); proofMap = null; }
  $("root").innerHTML = html; if (after) after();
}
function render() {
  paintCo();
  const gl = window.DUI.canMap();
  if (!D.signedIn()) {
    showMap(gl); lastHtml = "";
    $("root").innerHTML = `<section class="panel tall signin">${authHtml("Sign in to start driving", "Use the Google account your company added.", S.authMode, S.error, S.notice).replace(icon("car") + "</span>Delivery", icon("nav") + "</span>Driver").replace(/<p class="hint"[^>]*>Use the Google[^<]*<\/p>/, "")}<span class="credit">© OpenStreetMap · OpenFreeMap</span></section>`;
    bindAuth(S, render, refresh); return;
  }
  const out = async () => { await pushOff(); D.signOut(); forget(); render(); };
  if (S.adding) { showMap(false); return paint(joinView(), bindJoin); }
  const pend = S.wait || joinedPending();
  if (S.notDriver && pend && !S.newCode) { showMap(false);
    return paint(waitingView(pend), () => { bindCompanies($("root"));
      $("againBtn").onclick = async () => { await refresh(); if (S.notDriver) toast("Still waiting for approval."); };
      $("codeBtn").onclick = () => { S.adding = S.companies.length > 0; S.newCode = !S.adding; render(); }; $("outBtn").onclick = out; }); }
  if (S.paused) { const p = S.paused; showMap(false);
    return paint(`<header class="hd"><h1 class="grow">Driver</h1></header><main class="page with-foot"><div class="box"><b class="t17">${esc(p.company)} paused you</b><p class="hint">You can't go online until they turn you back on. Your trips and earnings are safe, and you don't need a new code.</p></div><h2>Delivery companies</h2>${companyList()}</main>
      <div class="foot">${p.company_phone ? `<a class="btn btn-go main" href="tel:${esc(tel(p.company_phone))}">${icon("phone")}Call ${esc(p.company)}</a>` : ""}<button class="btn btn-s btn-block gap-top" id="pausedAgain" type="button">Check again</button><button class="linkish" id="pausedOut" type="button">Sign out</button></div>`, () => { bindCompanies($("root"));
      $("pausedAgain").onclick = async () => { await refresh(); if (S.paused) toast("Still paused."); }; $("pausedOut").onclick = out; }); }
  if (S.notDriver) { showMap(false); return paint(joinView(), bindJoin); }
  if (!S.me) { showMap(false);
    return paint(`<div class="wrap"><p class="empty">${S.loadError ? esc(S.loadError) : "Loading…"}</p>${S.loadError ? `<button class="btn btn-s btn-block" id="retryBtn" type="button">Try again</button>` : ""}</div>`,
      () => { const b = $("retryBtn"); if (b) b.onclick = refresh; }); }
  const me = S.me;
  if (S.tab !== "jobs") { showMap(false); document.body.classList.remove("chatting");
    const v = S.tab === "account" ? accountView(me) : S.page === "trips" ? tripsView() : S.page === "payments" ? paymentsView() : S.page === "trip" && S.trip ? tripView(S.trip) : S.page === "photo" && S.trip ? photoView(S.trip) : moneyView();
    return paint(v + (S.page === "trip" || S.page === "photo" ? "" : tabbar()), bind); }
  const v = screen(), q = queue(), offers = (S.jobs && S.jobs.offers) || [], j = q[0];
  document.body.classList.toggle("chatting", v === "chat");
  if (v === "chat") { showMap(false); return paint(chatView(S.chat), bindChat); }
  const onMap = ["offline", "waiting", "offer", "new", "drive", "door"].includes(v);
  const html = v === "finish" ? finishView(S.flow) : v === "saved" ? savedView() : v === "done" ? doneView(S.done) : v === "shop" ? restaurantView(j, q, offers)
    : v === "offline" ? offlineView(me) + tabbar() : v === "waiting" ? waitingJobView(me) + tabbar() : v === "offer" ? newJobView(offers[0], true)
    : v === "new" ? newJobView(j) : v === "door" ? customerView(j, q, offers) : driveView(j, q, offers);
  paint(html, () => { bind();
    const pn = onMap && document.querySelector(".panel"); if (pn) pn.insertAdjacentHTML("beforeend", `<span class="credit">© OpenStreetMap · OpenFreeMap</span>`);
    if (v === "drive" && !gl) { const e = $("etaTxt"); if (e) e.textContent = "Tap the map button for directions"; } });
  showMap(onMap && gl); tickOffers();
}

/* ---------- actions ---------- */
async function act(fn, done) {
  if (S.busy) return; S.busy = "1";
  document.querySelectorAll("#root button").forEach((b) => b.disabled = true);
  try { await fn(); if (done) toast(done); } catch (e) { toast(e.message); }
  S.busy = ""; lastHtml = ""; await refresh();
}
const go = (tab, page) => { S.tab = tab; S.page = page || ""; render(); scrollTo(0, 0); };
async function openTrip(find) {
  if (!S.trips) await loadTrips();
  const x = (S.trips || []).find(find); if (!x) return toast(S.tripsError || "This trip is not in the list yet. Try again in a moment.");
  S.from = S.page; S.trip = x; go("money", "trip");
  if (!x.photo_url || (S.photo && S.photo.id === x.id && S.photo.url && Date.now() - S.photo.at < 3000000)) return;
  S.photo = { id: x.id, at: Date.now() };
  let url = null; try { url = await D.photoUrl(x.photo_url); } catch (e) {}
  if (S.trip !== x) return;
  S.photo = { id: x.id, at: Date.now(), url, error: url ? "" : "The photo did not load. Go back and try again." }; render();
}
function drawProof(x) {
  const el = $("proofMap"); if (!el || !window.DUI.canMap()) { if (el) el.remove(); return; }
  const at = [x.proof_lng, x.proof_lat], home = x.dropoff_lat != null ? [x.dropoff_lng, x.dropoff_lat] : null;
  try {
    proofMap = new maplibregl.Map({ container: el, style: mapStyle(), center: home || at, zoom: 16.4, attributionControl: false, dragPan: false, scrollZoom: false });
    const m = proofMap; m.on("load", () => calm(m));
    if (home) { new maplibregl.Marker({ element: pinEl("jpin drop", icon("pin"), "The address") }).setLngLat(home).addTo(m);
      if (metres(home, at) > 120) m.fitBounds(new maplibregl.LngLatBounds(home, home).extend(at), { padding: 40, duration: 0, maxZoom: 17 }); }
    new maplibregl.Marker({ element: pinEl("youdot", "", "You were here") }).setLngLat(at).addTo(m);
  } catch (e) { el.remove(); }
}
function bind() {
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; }, each = (sel, fn) => document.querySelectorAll("#root " + sel).forEach((b) => b.onclick = () => fn(b));
  each("[data-tab]", async (b) => { go(b.dataset.tab); if (S.tab === "money") { await loadMoney(); render(); } });
  each("[data-page]", async (b) => { go("money", b.dataset.page); if (S.page === "trips") { await loadTrips(); render(); } });
  each("[data-trip]", (b) => openTrip((t) => t.id === b.dataset.trip));
  each("[data-code]", async (b) => { if (!(S.trips || []).some((t) => t.order_code === b.dataset.code)) await loadTrips(); openTrip((t) => t.order_code === b.dataset.code); });
  on("pageBack", () => go("money", S.page === "photo" ? "trip" : S.page === "trip" ? S.from : ""));
  on("openPhoto", () => { if (S.photo && S.photo.url) go("money", "photo"); });
  if ($("proofMap")) drawProof(S.trip);
  on("moreTrips", async () => { const b = $("moreTrips"); b.disabled = true; b.textContent = "Loading…"; await loadTrips(true); lastHtml = ""; render(); });
  on("locBtn", async () => {
    const here = S.pos || await hereOnce(); if (!here) return locationHelp();
    S.pos = S.pos || here; CAM.follow = true; CAM.key = ""; drawMap();
  });
  on("coPill", companySheet); bindCompanies($("root"));
  /* Answers go to the message on screen, even if a newer one from someone else has just arrived. */
  const shown = (b) => { const x = b.closest("[data-mj]").dataset, job = queue().find((j) => j.id === x.mj); return job && { job, party: x.mp, last_id: x.mid }; };
  each("[data-open-chat]", (b) => { const m = shown(b); if (m) openChat(m.job, m.party); });
  each("[data-hush]", (b) => { const m = shown(b); if (m) hush(m); render(); });
  each("[data-quick]", async (b) => { const m = shown(b); if (!m) return; b.disabled = true;
    try { await D.rpc("driver_chat_send", { p_job: m.job.id, p_party: m.party, p_body: b.dataset.quick, p_id: uuid() }); hush(m); toast("Sent to " + WHO[m.party].to(m.job) + "."); render();
      D.rpc("driver_chat", { p_job: m.job.id, p_party: m.party }).catch(() => {}); }
    catch (e) { b.disabled = false; toast(e.message); } });
  on("notifyBtn", async () => { await askNotify(); render(); });
  on("soundBtn", () => { armSound(); ringOnce(); toast("This is the new-job sound."); });
  on("instBtn", async () => { installPrompt.prompt(); await installPrompt.userChoice.catch(() => {}); installPrompt = null; render(); });
  on("outBtn", async () => {
    if (S.me.online) return toast("Go offline before signing out.");
    if (mySaved().some((x) => !x.error)) return toast("A delivery is still waiting to send. Get signal first, then sign out.");
    await pushOff(); D.signOut(); forget(); render();
  });
  on("onlineBtn", async () => {
    const b = $("onlineBtn"); armSound();
    /* Ask for location first, on its own: the notification prompt shown at the same moment could
       hide the browser's location question. */
    b.disabled = true; b.textContent = "Finding your location…";
    const here = await hereOnce(); lastHtml = "";
    if (!here) { render(); return locationHelp(); }
    S.pos = here;
    act(async () => { await D.rpc("driver_set_online", { p_online: true, p_lat: here.lat, p_lng: here.lng }); askNotify(); });
  });
  on("offlineBtn", () => act(() => D.rpc("driver_set_online", { p_online: false })));
  each("[data-gotit]", (b) => act(() => D.rpc("driver_got_it", { p_job: b.dataset.gotit })));
  each("[data-offer-yes]", (b) => act(() => D.rpc("driver_offer_reply", { p_offer: b.dataset.offerYes, p_accept: true }), "The job is yours."));
  each("[data-offer-no]", (b) => act(() => D.rpc("driver_offer_reply", { p_offer: b.dataset.offerNo, p_accept: false })));
  each("[data-pay-yes]", (b) => act(() => D.rpc("driver_confirm_payment", { p_settlement: b.dataset.payYes, p_ok: true }), "Payment confirmed."));
  each("[data-pay-no]", (b) => act(() => D.rpc("driver_confirm_payment", { p_settlement: b.dataset.payNo, p_ok: false }), "Marked as not received. Talk to your dispatcher."));
  each("[data-job] [data-act]", (b) => {
    const id = b.closest("[data-job]").dataset.job, a = b.dataset.act, j = queue().find((x) => x.id === id); if (!j) return refresh();
    if ((a === "arrived" || a === "atdoor") && farSheet(j, a === "atdoor" ? j.dropoff : j.pickup, () => b.click())) return;
    if (a === "arrived") return act(() => D.rpc("driver_step", { p_job: id, p_step: "arrived" }));
    if (a === "picked") {
      /* The server refuses "Picked up" more than 2 minutes before the ready time (Noor, Dec 22). */
      if (!isReady(j)) return toast(`The food is not ready yet (ready at ${clock(j.ready_at)}). Wait for the kitchen, or ask them to mark it ready.`);
      return act(() => D.rpc("driver_step", { p_job: id, p_step: "picked_up" }));
    }
    if (a === "atdoor") { setDoor(id); return render(); }
    if (a === "notyet") { setDoor(null); return render(); }
    if (a === "door" || a === "handed") { S.flow = { job: j, kind: a, note: "" }; render(); return scrollTo(0, 0); }
    if (a === "contact") return contactSheet(j);
    if (a === "menu") return menuSheet();
    if (a === "details") return detailsSheet(j);
  });
  /* finish page */
  on("flowBack", () => { closeFlow(); render(); });
  if ($("photoIn")) $("photoIn").onchange = (e) => { const f = S.flow, file = e.target.files[0]; if (!file || !f) return;
    if (f.url) URL.revokeObjectURL(f.url); f.file = file; f.url = URL.createObjectURL(file); f.error = ""; render(); };
  if ($("noteIn")) $("noteIn").oninput = (e) => { S.flow.note = e.target.value; };
  on("doneBtn", finish);
  on("nextBtn", () => { S.done = null; render(); });
  on("savedBtn", () => { S.savedPage = true; render(); });
  on("savedOk", () => { S.savedPage = false; render(); });
  on("savedTry", async () => { const b = $("savedTry"); b.disabled = true; b.textContent = "Sending…"; await sendSaved(true); lastHtml = "";
    if (!mySaved().length) S.savedPage = false; else toast("Still not sent. It keeps trying by itself."); refresh(); });
  each("[data-drop-saved]", (b) => { sheet(`<h2>Remove this saved delivery?</h2><p class="sub">Its photo and note are erased from this phone. Call dispatch first if the food was delivered.</p><button class="btn btn-danger btn-block gap-top" id="dropYes" type="button">Remove</button>`);
    $("dropYes").onclick = async () => { closeSheet(); await store("readwrite", (s) => s.delete(b.dataset.dropSaved)).catch(() => {}); await loadSaved(); if (!mySaved().length) S.savedPage = false; refresh(); }; });
}
/* "I'm here" or "Finish" far from the place: ask once before it counts. Returns true when it asked. */
const farOk = {};
function farFrom(to) {
  const p = S.pos; if (!p || !to || to.lat == null || to.lng == null || (p.acc || 0) > 500) return 0;
  const m = metres([p.lng, p.lat], [Number(to.lng), Number(to.lat)]); return m < 400 ? 0 : m;
}
function farSheet(j, to, go) {
  const k = j.id + ":" + j.status, m = farFrom(to); if (!m || farOk[k]) return false;
  sheet(`<h2>You are ${distTxt(m)} away</h2><p class="sub">Go on only if the map is wrong.</p>
    <button class="btn btn-go btn-block gap-top" id="farNo" type="button">Not there yet</button><button class="btn btn-s btn-block gap-top" id="farYes" type="button">I am there</button>`);
  $("farNo").onclick = closeSheet; $("farYes").onclick = () => { farOk[k] = true; closeSheet(); go(); };
  return true;
}
function closeFlow() { if (S.flow && S.flow.url) URL.revokeObjectURL(S.flow.url); S.flow = null; }
async function finish() {
  const f = S.flow, j = f.job; if (!f || f.saving || S.busy) return;
  f.note = $("noteIn").value.trim();
  if (f.kind === "door" && !f.file && f.note.length < 3) { f.error = "Take a photo at the door, or write a note."; return render(); }
  /* Far from the address: the restaurant and the customer need to know why (Noor, Jan 1). */
  const away = farFrom(j.dropoff); if (away && !f.file && f.note.length < 3) { f.error = `You are ${distTxt(away)} from the address. Take a photo, or write why you are finishing here.`; return render(); }
  if (farSheet(j, j.dropoff, finish)) return;
  const at = new Date().toISOString(); f.saving = true; f.error = ""; S.busy = "1"; render();
  let blob = null, x = null;
  try {
    if (f.file) blob = await shrink(f.file);
    const here = S.pos || await hereOnce();
    x = { job_id: j.id, driver_id: S.me.id, order_code: j.order_code, address: (j.dropoff || {}).address || "", kind: f.kind, note: f.note, at, blob,
      lat: here ? here.lat : null, lng: here ? here.lng : null, acc: here ? here.acc : null };
    if (!navigator.onLine) throw new Error("No connection.");
    await sendOne(x);
    S.done = Object.assign({}, j, { done_at: at }); setDoor(null); closeFlow(); S.trips = null;
  } catch (e) {
    if (x && isOffline(e)) {
      try { await store("readwrite", (s) => s.put(x)); await loadSaved(); setDoor(null); closeFlow(); S.savedPage = true; }
      catch (er) { f.error = "No connection, and this phone could not save the delivery. Stay on this page and try again."; }
    } else f.error = e.message;
  }
  f.saving = false; S.busy = ""; lastHtml = ""; render(); scrollTo(0, 0); refresh();
}
/* ---------- chats ----------
   Three conversations that must never be mistaken for each other. Their colours never change with
   the company: restaurant navy, customer yellow, dispatch green. The role is the title, each has its own facts
   under it, and the send button says who gets it. */
const PARTIES = ["customer", "restaurant", "dispatch"];
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const WHO = {
  customer: { cls: "cust", ic: "user", role: "Customer", name: custName, to: (j) => custName(j), send: "Send to customer",
    quick: (j) => j.status === "picked_up" ? ["I'm on my way", "I'm outside", "Which door?"] : ["I'm picking up your order", "Running a little late"],
    strip: (j) => { const d = j.dropoff || {}; return `<div class="row">${icon("pin")}<span class="grow"><b>${addr(d)}</b><span class="hint">${d.handoff_mode === "door" ? "Leave at door" : "Hand to the customer"}${d.notes ? " · " + esc(d.notes) : ""}</span></span></div>`; } },
  restaurant: { cls: "rest", ic: "store", role: "Restaurant", name: (j) => (j.pickup || {}).name || "Restaurant", to: () => "the restaurant", send: "Send to restaurant", phone: (j) => (j.pickup || {}).phone,
    quick: (j) => j.status === "picked_up" ? ["Something is missing"] : ["I'm here", "Is it ready?", "On my way"],
    strip: (j) => `<div class="row facts"><span class="grow"><span class="hint">Order</span><b class="t20">${esc(j.order_code)}</b></span>${j.bag_count ? `<span><span class="hint">Bags</span><b>${j.bag_count}</b></span>` : ""}${j.ready_at ? `<span><span class="hint">Ready</span><b>${esc(hm(j.ready_at))}</b></span>` : ""}</div>` },
  dispatch: { cls: "disp", ic: "head", role: "Dispatch", name: () => S.me ? S.me.company : "", to: () => "dispatch", send: "Send to dispatch", phone: () => S.me && S.me.company_phone,
    quick: () => ["OK", "Please call me"],
    strip: (j) => { const n = queue().find((x) => x.id !== j.id); return `<div class="row facts"><span class="grow"><span class="hint">This job</span><b>${esc(j.order_code)}</b></span>${n ? `<span class="grow"><span class="hint">Next job</span><b>${esc(n.order_code)}</b></span>` : ""}</div>`; } } };
const problemsFor = (j) => [j.status !== "picked_up" ? ["restaurant_late", "Restaurant is late"] : ["customer_not_answering", "Customer not answering"], ["cannot_find_address", "Can't find the address"], ["other", "Something else"]];

/* The newest unread message the driver has not closed, from any job in the queue. */
const HUSH = "delivery-driver-hushed";
const hushed = () => { try { return JSON.parse(localStorage.getItem(HUSH) || "[]"); } catch (e) { return S.hushed || []; } };
const hush = (m) => { const a = [m.last_id, ...hushed()].slice(0, 40); S.hushed = a; try { localStorage.setItem(HUSH, JSON.stringify(a)); } catch (e) {} };
function newMessage() {
  const seen = hushed(), all = [];
  queue().forEach((job) => PARTIES.forEach((party) => { const c = (job.chats || {})[party]; if (c && c.unread && !seen.includes(c.last_id)) all.push(Object.assign({ job, party }, c)); }));
  return all.sort((a, b) => new Date(b.at) - new Date(a.at))[0] || null;
}
let toldId = null;
function noticeMessages() {
  const m = newMessage(); if (!m || m.last_id === toldId) return;
  toldId = m.last_id; if (S.chat && S.chat.job.id === m.job.id && S.chat.party === m.party) return;
  const line = `${WHO[m.party].role}: ${m.last}`;
  try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (e) {}
  if (actx && actx.state === "running") [[660, 0], [880, .14]].forEach(([f, at]) => { const t = actx.currentTime + at, o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.35, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .2); o.connect(g).connect(actx.destination); o.start(t); o.stop(t + .22); });
  if (S.tab !== "jobs" || S.flow || S.done || S.chat) toast(line);
  if (document.hidden && "Notification" in window && Notification.permission === "granted" && navigator.serviceWorker)
    navigator.serviceWorker.ready.then((r) => r.showNotification(WHO[m.party].role, { body: m.last, tag: "msg-" + m.party, renotify: true, icon: "icon-192.png" })).catch(() => {});
}
async function openChat(job, party) {
  closeSheet(); S.chat = { job, party, msgs: null, open: true, draft: "", out: [], error: "" }; render(); await loadChat();
}
async function loadChat() {
  const c = S.chat; if (!c) return;
  try {
    const x = await D.rpc("driver_chat", { p_job: c.job.id, p_party: c.party }); if (S.chat !== c) return;
    c.msgs = x.messages; c.open = x.open; c.error = ""; c.out = c.out.filter((m) => !x.messages.some((y) => y.id === m.id));
    const live = queue().find((j) => j.id === c.job.id); if (live) { c.job = live; if ((live.chats || {})[c.party]) live.chats[c.party].unread = 0; }
  } catch (e) { if (S.chat !== c) return; if (/job not found/i.test(e.message)) { S.chat = null; toast("This job is no longer yours."); return render(); } c.error = e.message; }
  drawChat();
}
function chatView(c) {
  const w = WHO[c.party], j = c.job, ph = w.phone && w.phone(j);
  return `<div class="chat ${w.cls}"><header class="ch"><button class="icon-btn" id="chatBack" type="button" aria-label="Back">${icon("left")}</button><span class="pic">${icon(w.ic)}</span><span class="grow"><b class="role">${w.role}</b><span class="ell">${esc(w.name(j))}</span></span>${ph ? `<a class="icon-btn cbtn" href="tel:${esc(tel(ph))}" aria-label="Call ${esc(w.to(j))}">${icon("phone")}</a>` : ""}</header>
    <div class="strip">${w.strip(j)}</div><div class="msgs" id="msgs" role="log" aria-live="polite"></div>
    <form class="chat-foot" id="chatForm">${c.party === "dispatch" ? `<div class="chips-row">${problemsFor(j).map(([k, l]) => `<button class="chip-b warnc" data-problem="${k}" type="button">${l}</button>`).join("")}</div>` : ""}
      <div class="chips-row">${w.quick(j).map((t) => `<button class="chip-b" data-say="${esc(t)}" type="button">${esc(t)}</button>`).join("")}</div>
      <textarea id="chatIn" rows="1" maxlength="500" aria-label="Message to ${esc(w.to(j))}" placeholder="Write to ${esc(w.to(j))}"></textarea>
      <button class="btn btn-block sendto" type="submit">${icon("send")}${w.send}</button></form><p class="chat-closed" id="chatClosed" hidden>This delivery is finished, so the chat is closed.</p></div>`;
}
function drawChat() {
  const c = S.chat, el = $("msgs"); if (!c || !el) return;
  const all = [...(c.msgs || []), ...c.out], lastMine = [...(c.msgs || [])].reverse().find((m) => m.mine);
  const html = (c.error ? `<div class="note note-err">${esc(c.error)}</div>` : "") + (!c.msgs && !c.error ? `<p class="empty">Loading…</p>` : !all.length ? `<p class="empty">No messages yet.${c.party !== "dispatch" ? " Dispatch can read this chat too." : ""}</p>` : all.map((m) =>
    `<div class="msg ${m.mine ? "me" : ""}">${esc(m.body)}</div><p class="when ${m.mine ? "me" : ""}">${m.failed ? `<button class="err" data-again="${esc(m.id)}" type="button">Not sent. Tap to try again</button>` : m.pending ? "Sending…" : esc(clock(m.at)) + (m === lastMine ? (m.read ? " · Seen" : " · Sent") : "")}</p>`).join(""));
  if (el._h !== html) { const low = el.scrollHeight - el.scrollTop - el.clientHeight < 80; el._h = html; el.innerHTML = html; if (low || c.jump) el.scrollTop = el.scrollHeight; c.jump = false;
    el.querySelectorAll("[data-again]").forEach((b) => b.onclick = () => pushOut(c, c.out.find((m) => m.id === b.dataset.again))); }
  $("chatForm").hidden = !c.open; $("chatClosed").hidden = c.open;
}
/* The id is made on the phone: a message tried twice on a bad connection arrives once. */
async function pushOut(c, m) {
  if (!m) return; m.pending = true; m.failed = false; drawChat();
  try { await D.rpc("driver_chat_send", { p_job: c.job.id, p_party: c.party, p_body: m.body, p_id: m.id }); m.pending = false; if (S.chat === c) await loadChat(); }
  catch (e) { m.pending = false; m.failed = true; if (!isOffline(e)) toast(e.message); if (S.chat === c) drawChat(); }
}
function say(text) { const c = S.chat, m = { id: uuid(), mine: true, body: text, at: new Date().toISOString() }; c.out.push(m); c.jump = true; pushOut(c, m); }
function bindChat() {
  const c = S.chat, inp = $("chatIn"), fit = () => { inp.style.height = "auto"; inp.style.height = Math.min(120, inp.scrollHeight) + "px"; };
  c.jump = true; inp.value = c.draft; fit(); inp.oninput = () => { c.draft = inp.value; fit(); };
  $("chatBack").onclick = () => { S.chat = null; render(); refresh(); };
  $("chatForm").onsubmit = (e) => { e.preventDefault(); const v = inp.value.trim(); if (!v) return inp.focus(); inp.value = c.draft = ""; fit(); say(v); };
  document.querySelectorAll("[data-say]").forEach((b) => b.onclick = () => say(b.dataset.say));
  document.querySelectorAll("[data-problem]").forEach((b) => b.onclick = async () => { b.disabled = true;
    try { await D.rpc("driver_problem", { p_job: c.job.id, p_problem: b.dataset.problem }); say("Problem: " + b.textContent); } catch (e) { toast(e.message); } b.disabled = false; });
  drawChat();
}
setInterval(() => { if (S.chat && !document.hidden && D.signedIn()) loadChat(); }, 4000);

/* Who the driver can reach. Whoever they are heading to comes first. */
function contactSheet(j) {
  S.contactJob = j.id; S.contactSig = PARTIES.map((k) => unread(j, k)).join();
  const before = j.status !== "picked_up", can = j.can_chat || { dispatch: true };
  const party = (k, big) => { const w = WHO[k], ph = w.phone && w.phone(j), n = unread(j, k), msg = !!can[k];
    const sub = msg || ph ? esc(w.name(j)) : `Dispatch can reach ${esc(custName(j))} for you`;
    if (big) return `<div class="who1 ${w.cls}"><div class="row"><span class="pic">${icon(w.ic)}</span><span class="grow"><b class="role">${w.role}${dotN(n)}</b><span class="small ell">${sub}</span></span></div>
      <div class="row pcalls">${msg ? `<button class="btn pcall grow" data-chat="${k}" type="button">${icon("chat")}Message</button>` : ""}${ph ? `<a class="btn pcall grow" href="tel:${esc(tel(ph))}">${icon("phone")}Call</a>` : ""}</div></div>`;
    return `<div class="who2 ${w.cls}"><span class="pic">${icon(w.ic)}</span><span class="grow"><b class="role">${w.role}${dotN(n)}</b><span class="small ell">${sub}</span></span>
      ${msg ? `<button class="btn pcall" data-chat="${k}" type="button" aria-label="Message ${esc(w.to(j))}">${icon("chat")}</button>` : ""}${ph ? `<a class="btn pcall" href="tel:${esc(tel(ph))}" aria-label="Call ${esc(w.to(j))}">${icon("phone")}</a>` : ""}</div>`; };
  /* The big card is whoever they are heading to, if that person can be reached from here. */
  const first = before ? "restaurant" : can.customer ? "customer" : "dispatch", order = [first, ...(before ? ["dispatch", "customer"] : ["customer", "dispatch", "restaurant"]).filter((k) => k !== first)];
  sheet(`<h2>Who do you need?</h2>${order.map((k, i) => party(k, !i)).join("")}`, render);
  document.querySelectorAll("[data-chat]").forEach((b) => b.onclick = () => openChat(j, b.dataset.chat));
}
function detailsSheet(j) {
  const p = j.pickup || {}, d = j.dropoff || {}, before = j.status !== "picked_up", rest = queue().slice(1);
  sheet(`<h2>Order ${esc(j.order_code)}${j.bag_count ? ` <span class="hint">· ${esc(bags(j))}</span>` : ""}</h2>
    <ol class="stops">${stop("shop", esc(p.name), esc(p.address || "") + (j.ready_at ? "<br>" + esc(readyShort(j)) : ""))}${stop("drop", addr(d), `${esc(custName(j))} · ${d.handoff_mode === "door" ? "Leave at door" : "Hand to the customer"}${d.notes ? `<br>"${esc(d.notes)}"` : ""}`)}</ol>
    ${j.dispatch_note ? `<div class="box warn"><b>${esc(j.dispatch_note)}</b><br><span class="small">Note from dispatch</span></div>` : ""}
    <dl class="kv-list"><div><dt>Your pay</dt><dd>${money(j.pay_cents)}${j.tip_cents ? ` <span class="chip tip">includes ${money(j.tip_cents)} tip</span>` : ""}</dd></div>${j.distance_km ? `<div><dt>Restaurant to customer</dt><dd>${km(j.distance_km)}</dd></div>` : ""}</dl>
    ${rest.length ? `<h2>Up next</h2><ul class="list">${rest.map((x) => `<li class="li"><span class="grow"><b>${esc((x.pickup || {}).name)}</b><span class="hint">${esc(x.order_code)}${x.ready_at ? " · " + esc(readyShort(x)) : ""}</span></span><b>${money(x.pay_cents)}</b></li>`).join("")}</ul>` : ""}
    ${before ? `<button class="btn btn-danger btn-block gap-top" id="handBtn" type="button">Give this job back</button>` : ""}`, render);
  const hb = $("handBtn"); if (hb) hb.onclick = () => {
    sheet(`<h2>Give this job back?</h2><p class="sub">Dispatch gives ${esc(j.order_code)} to someone else.</p><button class="btn btn-danger btn-block gap-top" id="handYes" type="button">Give it back</button><button class="btn btn-s btn-block gap-top" id="handNo" type="button">Keep the job</button>`, render);
    $("handNo").onclick = () => { closeSheet(); render(); };
    $("handYes").onclick = () => { closeSheet(); act(() => D.rpc("driver_hand_back", { p_job: j.id, p_reason: "handed back by driver" }), "Job given back to dispatch."); };
  };
}
function bindJoin() {
  if ($("outBtn")) $("outBtn").onclick = async () => { await pushOff(); D.signOut(); forget(); render(); };
  if ($("addBack")) $("addBack").onclick = () => { S.adding = false; render(); };
  $("joinForm").onsubmit = async (e) => {
    e.preventDefault();
    const raw = $("joinCode").value, inMsg = raw.match(/:\s*([0-9A-Fa-f][0-9A-Fa-f\s-]{7,})\s*\(/);
    const code = (inMsg ? inMsg[1] : raw).replace(/[\s-]/g, "").toUpperCase();
    if (code.length < 8) { $("joinErr").innerHTML = `<p class="err">Type the code from your dispatcher.</p>`; return; }
    try { const r = await D.rpc("driver_join", { p_code: code }); try { localStorage.setItem(JOINED, JSON.stringify({ company: r.company, email: D.email() })); } catch (er) {}
      const stay = S.adding && r.active === false; S.adding = false; S.newCode = false; if (!stay) forget(); await loadCompanies(); await refresh();
      toast(stay ? `${r.company} is added. You can switch to them in Account.` : "Welcome to " + r.company + "."); }
    catch (err) { $("joinErr").innerHTML = `<div class="note note-err" role="alert">${esc(err.message)}</div>`; }
  };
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
else { render(); loadSaved().then(refresh); }
addEventListener("online", () => { if (D.signedIn() && !S.busy) refresh(); });
/* Keeps checking while a sheet is open too (Noor, Dec 22: a customer message came while "Who do you
   need?" was open and nothing showed). refresh() never redraws over an open sheet. */
setInterval(() => { if (D.signedIn() && S.me && !S.busy) refresh(); }, 8000);
/* Offer countdown. The full length is not sent, so the bar starts full when this phone first sees the offer. */
const offerFull = {};
let offerGone = 0;
function tickOffers() {
  document.querySelectorAll("[data-expires]").forEach((el) => {
    const left = Math.max(0, Math.round((new Date(el.dataset.expires).getTime() - Date.now()) / 1000));
    el.textContent = left + " s"; if (!left && !S.busy && Date.now() - offerGone > 3000) { offerGone = Date.now(); refresh(); }
  });
  document.querySelectorAll("[data-bar]").forEach((el) => {
    const left = Math.max(0, new Date(el.dataset.bar).getTime() - Date.now()), full = offerFull[el.dataset.id] = offerFull[el.dataset.id] || left || 1;
    el.style.width = Math.min(100, left / full * 100) + "%";
  });
}
setInterval(tickOffers, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && D.signedIn()) refresh(); });
