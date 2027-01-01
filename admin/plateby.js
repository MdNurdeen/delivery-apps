/* PlateBy control room (Jan 1, 2027): restaurants, orders, security and controls, beside the delivery part that was here before.
   It has its own sign-in, because PlateBy and delivery are two separate systems. Every read and every change is refused by the
   server unless this account is a PlateBy admin and a code from the phone was typed in the last 12 hours. */
"use strict";
(function () {
  const URL_ = "https://rdvoqnplljmwikmqquuw.supabase.co", KEY = "sb_publishable_XHR2eTewZrJ3ONryrGi00w_aO3GtTvi"; /* public by design */
  const { esc, money, icon, toast, sheet, closeSheet, sheetOpen } = window.DUI, $ = (id) => document.getElementById(id);
  const SK = "plateby-admin-session", AK = "plateby-admin-area";
  const AREAS = [["home", "Home", "list"], ["orders", "Orders", "clock"], ["restaurants", "Restaurants", "store"], ["delivery", "Delivery", "car"], ["security", "Security", "bell"], ["controls", "Controls", "gear"]];
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const P = { area: get(AK) || "home", gate: "", ov: null, err: "", at: 0, orders: null, show: "open", find: "", factor: null, secret: null, msg: "", alerts: false, rfind: "", day: null, days: 30, by: "orders", num: null, sec: "now", act: null, kind: "all", in: false };
  if (!AREAS.some((a) => a[0] === P.area)) P.area = "home";
  /* One door: Delivery shows only after this panel knows who is here. */
  window.PB_AREA = () => P.in ? P.area : "";

  /* ---------- talking to PlateBy ---------- */
  const claims = (t) => { try { return JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch (e) { return {}; } };
  const keep = (d) => put(SK, { a: d.access_token, r: d.refresh_token, x: d.expires_at || Math.floor(Date.now() / 1000) + Number(d.expires_in || 3600) });
  { /* Google sends the sign-in back in the address. Only PlateBy's own is taken here; the delivery one is left for its own code. */
    const h = new URLSearchParams(location.hash.slice(1)), t = h.get("access_token");
    if (t && String(claims(t).iss || "").startsWith(URL_)) { keep({ access_token: t, refresh_token: h.get("refresh_token"), expires_at: claims(t).exp }); history.replaceState(null, "", location.pathname + location.search); }
  }
  let renewing = null;
  async function token() {
    const s = get(SK); if (!s) throw new Error("signed out");
    if (s.x - 60 > Date.now() / 1000) return s.a;
    renewing = renewing || fetch(URL_ + "/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: s.r }) })
      .then(async (r) => { if (r.ok) return keep(await r.json()); if (r.status < 500 && r.status !== 429) { put(SK, null); throw new Error("signed out"); } throw new Error("No answer from PlateBy. Try again."); }).finally(() => { renewing = null; });
    await renewing; return get(SK).a;
  }
  async function call(path, body, method) {
    const t = await token(); let r;
    try { r = await fetch(URL_ + path, { method: method || (body === undefined ? "GET" : "POST"), headers: { apikey: KEY, Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch (e) { throw new Error("No connection. Check the internet and try again."); }
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(String(d && (d.message || d.msg || d.error_description) || "PlateBy could not do that. Try again."));
    return d;
  }
  const rpc = (n, b) => call("/rest/v1/rpc/" + n, b || {});
  const set = (what, value) => rpc("admin_set", { p_what: what, p_value: value });

  /* ---------- loading ---------- */
  async function load(force) {
    if (P.area === "delivery" && P.in) return;
    if (!get(SK)) { P.in = false; P.gate = "signin"; return draw(); }
    if (P.gate === "code" && !force) return;
    try {
      if (!P.ov || P.gate) {
        const s = await rpc("admin_state");
        if (!s.admin) { P.in = false; P.gate = "no"; return draw(); }
        P.in = true;
        if (P.area === "delivery") { P.gate = ""; nav(); return window.DeliveryAdmin.show(); }
        if (!s.second_step) { await askCode(); return draw(); }
      }
      P.gate = "";
      const jobs = [rpc("admin_overview")]; const third = P.area === "orders" ? "orders" : P.area === "home" ? "num" : P.area === "security" && P.sec === "act" && !P.more ? "act" : "";
      if (third) jobs.push(third === "orders" ? rpc("admin_orders", { p_find: P.find, p_show: P.show }) : third === "num" ? rpc("admin_numbers", { p_days: P.days }) : rpc("admin_activity", { p_kind: P.kind }));
      const [o, l] = await Promise.all(jobs); P.ov = o; if (third && l) P[third] = l; P.err = ""; P.at = Date.now();
    } catch (e) {
      if (e.message === "signed out") { P.in = false; P.gate = "signin"; } else if (/code from your phone/.test(e.message)) { P.ov = null; await askCode().catch(() => {}); } else P.err = e.message;
    }
    if (!sheetOpen() && !/^(pbFind|rFind|noticeIn)$/.test((document.activeElement || {}).id || "")) draw();
  }
  async function askCode() {
    const u = await call("/auth/v1/user"), f = (u.factors || []).filter((x) => x.factor_type === "totp");
    P.factor = (f.find((x) => x.status === "verified") || {}).id || null; P.secret = null; P.gate = "code"; P.half = f.filter((x) => x.status !== "verified").map((x) => x.id);
  }
  /* The server sends the picture as plain SVG text, and a # in it cuts the address short, so it is encoded again. */
  const picture = (q) => { const i = String(q).indexOf("<svg"), raw = i >= 0 ? String(q).slice(i) : decodeURIComponent(String(q).slice(String(q).indexOf(",") + 1)); return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(raw); };
  const phone = /iPhone|iPad|iPod|Android/.test(navigator.userAgent), apple = /iPhone|iPad|iPod/.test(navigator.userAgent);
  async function enroll() {
    for (const id of P.half || []) await call("/auth/v1/factors/" + id, undefined, "DELETE").catch(() => {});
    const d = await call("/auth/v1/factors", { factor_type: "totp", friendly_name: "PlateBy admin " + Date.now().toString(36), issuer: "PlateBy" });
    P.secret = { id: d.id, qr: picture(d.totp.qr_code), text: d.totp.secret, uri: d.totp.uri };
  }

  /* ---------- small parts ---------- */
  const kv = (a, b) => `<div class="kv"><span>${a}</span><span>${b}</span></div>`;
  const ago = (t) => { if (!t) return "never"; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + (Math.round(m / 1440) === 1 ? " day ago" : " days ago"); };
  const when = (t) => t ? new Date(t).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const date = (t) => t ? new Date(t).toLocaleDateString("en-CA", { month: "short", day: "numeric" }) : "";
  const ST = { live: ["Open", "green"], setup: ["Setting up", ""], locked_out: ["Stopped", "red"], exited: ["Closing", ""], paused: ["Paused", "amber"] };
  const OS = { new: ["New", "amber"], scheduled: ["For later", ""], preparing: ["Cooking", "amber"], ready: ["Ready", "amber"], picked_up: ["On the way", "amber"], delivering: ["On the way", "amber"], delivered: ["Delivered", "green"], handed_over: ["Picked up", "green"], cancelled: ["Cancelled", "red"], rejected: ["Refused", "red"] };
  const BANK = { on: ["Connected", "green"], none: ["Not connected", ""], started: ["Not finished", "amber"], checking: ["Being checked", "amber"], bank_waiting: ["Bank being checked", "amber"], needs: ["Needs something", "red"] };
  const badge = (m, k) => { const x = m[k] || [String(k || "").replace(/_/g, " ") || "None", ""]; return `<span class="badge ${x[1]}">${esc(x[0])}</span>`; };
  const tile = (n, l, warn, go) => `<${go ? `button type="button" data-go="${go}"` : "div"} class="tile ${warn ? "warn" : ""}"><b>${n}</b><span>${l}</span></${go ? "button" : "div"}>`;
  const rows = (l, f, none) => `<ul class="list">${l.length ? l.map(f).join("") : `<li class="empty-s">${none}</li>`}</ul>`;
  const line = (a, b, c) => `<li class="kv"><span>${a}${b ? `<br><span class="hint">${b}</span>` : ""}</span><span>${c || ""}</span></li>`;
  const tap = (attr, a, b, c) => `<li><button class="kv job-tap" ${attr} type="button"><span>${a}${b ? `<br><span class="hint">${b}</span>` : ""}</span><span class="num">${c || ""}</span></button></li>`;
  const sw = (id, on, t, d) => `<div class="switch"><span class="grow"><b>${t}</b><br><span class="hint">${d}</span></span><button class="sw ${on ? "on" : ""}" id="${id}" type="button" role="switch" aria-checked="${!!on}" aria-label="${t}"></button></div>`;

  /* ---------- pages ---------- */
  function gateHtml() {
    if (P.gate === "signin") return `<h1>PlateBy admin</h1><p class="sub">For the owner of PlateBy only.</p>${P.msg ? `<div class="note note-err" role="alert">${esc(P.msg)}</div>` : ""}
      <button class="btn btn-big btn-block btn-google" id="pbGoogle" type="button" style="margin-top:18px">Continue with Google</button>`;
    if (P.gate === "no") return `<h1>Not an admin account</h1><p class="sub">Sign in with the account that runs PlateBy.</p><button class="btn btn-s btn-block" id="pbOut" type="button" style="margin-top:20px">Sign out</button>`;
    const setUp = !P.factor;
    return `<h1>${setUp ? "Set up your phone code" : "Code from your phone"}</h1><p class="sub">${setUp ? "So nobody gets in with only your Google account. " + (apple ? "Your iPhone can make the codes by itself, in the Passwords app. There is nothing to download." : "Use an authenticator app, such as Google Authenticator. It is free.") : "Open " + (apple ? "Passwords" : "your authenticator app") + " and type the 6 digits for PlateBy."}</p>
      ${P.msg ? `<div class="note note-err" role="alert">${esc(P.msg)}</div>` : ""}
      ${setUp && !P.secret ? `<button class="btn btn-go btn-big btn-block" id="pbEnroll" type="button" style="margin-top:18px">Start</button>` : `
      ${setUp ? (phone ? `<ol class="steps">${apple ? `<li>Tap Copy the key.</li><li>Open the Passwords app, tap +, and make a new password named PlateBy admin. Save it.</li><li>Open it, tap Set Up Code, then Enter Setup Key, and paste.</li><li>It shows 6 digits. Type them here.</li>` : `<li>Tap Copy the key.</li><li>In your authenticator app, add an account by setup key, and paste.</li><li>It shows 6 digits. Type them here.</li>`}</ol><button class="btn btn-s btn-block" id="pbCopy" type="button" style="margin-top:12px">Copy the key</button>` : `<div class="totp"><img src="${esc(P.secret.qr)}" alt="Code to scan with your phone" width="200" height="200"><div><p>Scan this with your phone's camera, or with your authenticator app. An iPhone saves it in Passwords.</p><p class="gap"><button class="btn btn-s" id="pbCopy" type="button">Copy the key instead</button></p></div></div>`) : ""}
      <form id="pbCode"><div class="field"><label for="pbDigits">6 digits</label><input id="pbDigits" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123456"></div>
      <button class="btn btn-go btn-big btn-block" type="submit" style="margin-top:14px">Open</button></form>`}
      <button class="btn btn-s btn-block" id="pbOut" type="button" style="margin-top:14px">Sign out</button>`;
  }
  function needs(o) {
    const l = [];
    (o.watch || []).filter((w) => w.ok === false).forEach((w) => l.push(["security", `${w.name} is down`, w.note || "No answer", "red"]));
    o.restaurants.filter((r) => r.asked && !r.approved && r.status === "setup").forEach((r) => l.push(["r:" + r.id, `${r.name} wants to open`, "Asked " + ago(r.asked), "amber"]));
    o.disputes.filter((d) => /needs_response/.test(d.status)).forEach((d) => l.push(["security", `Disputed payment at ${d.name}`, `${d.order || ""} ${money(d.cents)}${d.deadline ? ", answer by " + date(d.deadline) : ""}`, "red"]));
    o.refunds.filter((r) => r.status === "failed").forEach((r) => l.push(["security", `A refund failed at ${r.name}`, `${r.order} ${money(r.cents)}`, "red"]));
    o.pins.filter((p) => p.locks > 0).forEach((p) => l.push(["security", `Wrong PINs at ${p.name}`, `${p.wrong} wrong tries, locked ${p.locks} ${p.locks === 1 ? "time" : "times"} today`, "amber"]));
    return l;
  }
  const hour = (h) => (h % 12 || 12) + (h < 12 ? " am" : " pm");
  const change = (now, was) => { if (!was) return ""; const p = Math.round((now - was) / was * 100); return ` <small class="${p < 0 ? "down" : "up"}">${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%</small>`; };
  function home(o) {
    const n = needs(o), down = (o.watch || []).filter((w) => w.ok === false), x = P.num, live = o.restaurants.filter((r) => r.status === "live").length;
    return `<div class="status ${down.length ? "bad" : ""}"><span class="dot ${down.length ? "red" : "green"}"></span><b>${down.length ? down.map((w) => esc(w.name)).join(", ") + (down.length === 1 ? " is down" : " are down") : "Everything is working"}</b><span class="hint">checked ${ago((o.watch[0] || {}).checked)}</span></div>
      ${n.length ? `<h2 class="sub-h">Needs you</h2><ul class="list">${n.map((y) => tap(`data-go="${esc(y[0])}"`, `<b>${esc(y[1])}</b>`, esc(y[2]), `<span class="dot ${y[3]}"></span>`)).join("")}</ul>` : ""}
      <div class="seg" style="margin-top:20px">${[[1, "Today"], [7, "7 days"], [30, "30 days"], [90, "90 days"]].map(([k, t]) => `<button class="${P.days === k ? "on" : ""}" data-days="${k}" type="button" aria-pressed="${P.days === k}">${t}</button>`).join("")}</div>
      ${x ? numbers(x, live) : `<p class="empty">Adding it up…</p>`}
      ${o.settings.real_payments ? "" : `<p class="note">Card payments are in practice mode. No real money moves.</p>`}`;
  }
  function numbers(x, live) {
    const d = x.days || [], v = (y) => P.by === "orders" ? y.orders : y.cents, max = Math.max(1, ...d.map(v)), sel = P.day == null ? null : d[P.day], hm = Math.max(1, ...(x.hours || [])), all = x.orders + x.cancelled;
    const peak = (x.hours || []).indexOf(Math.max(...(x.hours || [0])));
    return `<div class="tiles four">${tile(x.orders + change(x.orders, x.before.orders), x.orders === 1 ? "Order" : "Orders", 0, "orders")}${tile(money(x.cents) + change(x.cents, x.before.cents), "Sales")}${tile(x.orders ? money(x.cents / x.orders) : "$0.00", "Average order")}${live == null ? tile(x.customers, `Customers, ${x.returning} came back`) : tile(live, live === 1 ? "Restaurant open" : "Restaurants open", 0, "restaurants")}</div>
      ${d.length > 1 ? `<div class="bar-head"><h2 class="sub-h">Each day</h2><span><button type="button" data-by="orders" class="${P.by === "orders" ? "on" : ""}" aria-pressed="${P.by === "orders"}">Orders</button><button type="button" data-by="cents" class="${P.by === "cents" ? "on" : ""}" aria-pressed="${P.by === "cents"}">Sales</button></span></div>
      <div class="bars ${d.length > 40 ? "thin" : ""}" role="group" aria-label="Each day">${d.map((y, i) => `<button type="button" data-day="${i}" class="${P.day === i ? "on" : ""}" aria-label="${esc(date(y.day))}, ${y.orders} orders, ${money(y.cents)}"><i style="height:${v(y) ? Math.max(5, Math.round(v(y) / max * 100)) : 2}%"></i></button>`).join("")}</div>
      <p class="hint bar-say">${sel ? `<b>${esc(date(sel.day))}</b>: ${sel.orders} ${sel.orders === 1 ? "order" : "orders"}, ${money(sel.cents)}` : `${esc(date(d[0].day))} to today. Tap a day to see it.`}</p>` : ""}
      <div class="two"><section><h2 class="sub-h">How it went</h2>
        ${kv("Pickup", x.pickup)}${kv("Delivery", x.delivery)}${kv("Cancelled or refused", x.cancelled + (all ? ` (${Math.round(x.cancelled / all * 100)}%)` : ""))}${kv("Left without paying", x.unpaid)}${kv("Money sent back", money(x.refunds))}${kv("Time to accept, usually", x.accept_s == null ? "No data" : x.accept_s < 90 ? x.accept_s + " seconds" : Math.round(x.accept_s / 60) + " minutes")}${kv("Customers", `${x.customers}, ${x.returning} came back`)}${kv("Rating", x.rating == null ? "None yet" : `${x.rating} of 5, from ${x.rated}`)}</section>
      <section><h2 class="sub-h">Busiest hours</h2>${x.orders ? `<div class="bars hours" role="img" aria-label="Most orders come around ${hour(peak)}">${x.hours.map((h) => `<span><i style="height:${h ? Math.max(5, Math.round(h / hm * 100)) : 2}%"></i></span>`).join("")}</div><div class="hour-l"><span>12 am</span><span>6 am</span><span>12 pm</span><span>6 pm</span><span>12 am</span></div><p class="hint bar-say">Most orders come around <b>${hour(peak)}</b>.</p>` : `<p class="empty-s">No orders in this time.</p>`}
        ${(x.dishes || []).length ? `<h2 class="sub-h">Most ordered</h2>${x.dishes.slice(0, 5).map((y) => kv(esc(y.name), y.n)).join("")}` : ""}</section></div>
      ${live != null && (x.top || []).length ? `<h2 class="sub-h">Restaurants by sales</h2><ul class="list">${x.top.map((y) => tap(`data-go="r:${esc(y.id)}"`, `<b>${esc(y.name)}</b>`, `${y.orders} ${y.orders === 1 ? "order" : "orders"}`, money(y.cents))).join("")}</ul>` : ""}`;
  }
  function orders() {
    const l = P.orders;
    return `<h1>Orders</h1><div class="field"><input id="pbFind" type="search" placeholder="Order number or restaurant" aria-label="Find an order" value="${esc(P.find)}"></div>
      <div class="seg" style="margin-top:12px">${[["open", "Open"], ["bad", "Cancelled"], ["all", "All"]].map(([k, t]) => `<button class="${P.show === k ? "on" : ""}" data-show="${k}" type="button" aria-pressed="${P.show === k}">${t}</button>`).join("")}</div>
      ${l === null ? `<p class="empty">Loading…</p>` : rows(l, (x, i) => tap(`data-order="${i}"`, `<b>${esc(x.n)}</b> · ${esc(x.name)}`, `${esc(when(x.at))} · ${x.how === "delivery" ? "Delivery" : "Pickup"}`, `${money(x.cents)}<br>${badge(OS, x.status)}`), P.show === "open" ? "No open orders." : "No orders found.")}`;
  }
  const STEP = { awaiting_payment: "Placed", new: "Paid, sent to the restaurant", scheduled: "Paid, for later", preparing: "Accepted", ready: "Ready", picked_up: "Driver has it", delivering: "On the way", delivered: "Delivered", handed_over: "Picked up", cancelled: "Cancelled", rejected: "Refused", expired: "Expired" };
  function orderSheet(x) {
    sheet(`<h2>${esc(x.n)}</h2><p class="sub">${esc(x.name)}</p><div class="kv"><span>Status</span>${badge(OS, x.status)}</div><div class="kv"><span>Total</span><span>${money(x.cents)}</span></div>
      ${x.refund ? `<div class="kv"><span>Sent back</span><span>${money(x.refund)}</span></div>` : ""}${x.driver ? `<div class="kv"><span>Delivery</span><span>${esc(x.driver.replace(/_/g, " "))}</span></div>` : ""}
      <h3 class="sub-h">What happened</h3>${rows(x.steps, (s) => line(esc(STEP[s.e] || String(s.e).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())), "", esc(when(s.at))), "No steps saved.")}
      <p class="hint" style="margin-top:12px">Customer names and phone numbers stay with the restaurant.</p>
      <button class="btn btn-s btn-block" id="toRest" type="button" style="margin-top:14px">Open ${esc(x.name)}</button>`);
    $("toRest").onclick = () => restSheet(x.rid);
  }
  function restaurants(o) {
    const q = P.rfind.trim().toLowerCase(), l = o.restaurants.filter((r) => !q || (r.name + " " + (r.owner || "")).toLowerCase().includes(q));
    return `<h1>Restaurants</h1><div class="field"><input id="rFind" type="search" placeholder="Name or owner email" aria-label="Find a restaurant" value="${esc(P.rfind)}"></div>
      ${rows(l, (r) => tap(`data-go="r:${esc(r.id)}"`, `<b>${esc(r.name)}</b>`, `${r.orders7} ${r.orders7 === 1 ? "order" : "orders"} this week · last ${ago(r.last)}`, r.asked && !r.approved && r.status === "setup" ? `<span class="badge amber">Wants to open</span>` : badge(ST, r.status)), q ? "None by that name." : "No restaurants yet.")}`;
  }
  async function restSheet(id) {
    sheet(`<p class="sub">Loading…</p>`); let r, ready = [], act = []; try { [r, ready, act] = await Promise.all([rpc("admin_restaurant", { p_id: id }), rpc("admin_ready", { p_id: id }), rpc("admin_activity", { p_rid: id })]); } catch (e) { return sheet(`<h2>That did not load</h2><p class="sub">${esc(e.message)}</p>`); }
    if (!r) return sheet(`<h2>That restaurant was not found</h2>`);
    const tel = (r.phone || "").replace(/[^+0-9]/g, "");
    sheet(`<h2>${esc(r.name)}</h2><p class="sub">${badge(ST, r.status)}</p>${r.why ? `<div class="note note-err">${esc(r.why)}</div>` : ""}
      <div class="contact">${tel ? `<a class="btn btn-s" href="tel:${esc(tel)}">Call</a>` : ""}${r.owner ? `<a class="btn btn-s" href="mailto:${esc(r.owner)}">Email</a>` : ""}<a class="btn btn-s" href="https://order.plateby.com/?restaurant=${encodeURIComponent(r.slug)}" target="_blank" rel="noopener">See page</a></div>
      ${(ready || []).some((x) => !x[1]) ? `<h3 class="sub-h">Not done yet</h3><ul class="todo">${ready.filter((x) => !x[1]).map((x) => `<li>${esc(x[0].replace(" connected", ""))}</li>`).join("")}</ul>` : ""}
      <h3 class="sub-h">Last 30 days</h3>${kv("Finished orders", r.money.orders)}${kv("Sales", money(r.money.cents))}${kv("Not accepted in time", r.missed)}${kv("Rating", r.rating == null ? "None yet" : esc(r.rating) + " of 5")}
      <h3 class="sub-h">Set up</h3>${kv("Owner", esc(r.owner || "None"))}${kv("Address", esc(r.address || "None"))}${kv("Bank", badge(BANK, (r.bank || {})[P.ov && P.ov.settings.real_payments ? "live" : "test"] || "none"))}${kv("GST/HST", esc(r.gst || "Not given"))}${kv("Tax", r.tax == null ? "None" : r.tax / 100 + "%")}${kv("Menu", `${r.dishes} dishes, ${r.photos} photos`)}${kv("Takes", [r.pickup && "Pickup", r.delivery && "Delivery"].filter(Boolean).join(" and ") || "Nothing")}${kv("Plan", r.plan ? esc(String(r.plan.status).replace(/_/g, " ")) : "None")}${kv("Joined", esc(date(r.created)))}
      <h3 class="sub-h">Latest orders</h3>${rows(r.orders.slice(0, 8), (x) => line(`<b>${esc(x.n)}</b>`, esc(when(x.at)), `${money(x.cents)}<br>${badge(OS, x.status)}`), "No orders yet.")}
      <h3 class="sub-h">What happened lately</h3>${rows((act || []).slice(0, 8), actRow, "Nothing yet.")}
      <h3 class="sub-h">Message to this restaurant</h3><textarea id="tellIn" maxlength="300" aria-label="Message to this restaurant" placeholder="They get it on their devices and at the top of their app">${esc(r.note || "")}</textarea><div class="btn-row" style="margin-top:8px"><button class="btn btn-s" id="tellOff" type="button">Take it down</button><button class="btn btn-go" id="tellGo" type="button">Send</button></div>
      <div class="stack" style="margin-top:22px">${!r.approved && r.status === "setup" ? `<button class="btn btn-ok" data-do="approve" type="button">Approve to open</button>` : ""}
      ${r.pins ? `<button class="btn btn-s" data-do="unlock_pins" type="button">Unlock PINs (${r.pins} wrong today)</button>` : ""}
      ${r.status === "live" ? `<button class="btn btn-danger" data-do="stop" type="button">Stop this page</button>` : ""}${r.status === "locked_out" ? `<button class="btn btn-ok" data-do="start" type="button">Open it again</button>` : ""}</div>`);
    const tell = async (b, t) => { b.disabled = true; try { await rpc("admin_tell", { p_id: r.id, p_text: t }); toast(t ? "Sent." : "Taken down."); closeSheet(); } catch (e) { b.disabled = false; toast(e.message); } };
    $("tellGo").onclick = () => { const t = $("tellIn").value.trim(); t ? tell($("tellGo"), t) : toast("Write the message first."); }; $("tellOff").onclick = () => tell($("tellOff"), "");
    document.querySelectorAll("[data-do]").forEach((b) => b.onclick = () => b.dataset.do === "stop" ? stopSheet(r) : doIt(b, b.dataset.do, { id: r.id }, { approve: "Approved. The owner can open now.", unlock_pins: "PINs are unlocked.", start: "The page is open again." }[b.dataset.do]));
  }
  async function doIt(b, what, value, said) { b.disabled = true; try { await set(what, value); closeSheet(); toast(said); load(true); } catch (e) { b.disabled = false; toast(e.message); } }
  function stopSheet(r) {
    sheet(`<h2>Stop ${esc(r.name)}?</h2><p class="sub">Customers cannot order until you open it again. Orders already in stay. The owner sees your reason.</p><div class="field"><label for="whyIn">Reason</label><textarea id="whyIn" maxlength="200"></textarea></div><div id="whyErr"></div>
      <div class="btn-row" style="margin-top:16px"><button class="btn btn-s" id="whyNo" type="button">Keep open</button><button class="btn btn-danger" id="whyYes" type="button">Stop</button></div>`);
    $("whyNo").onclick = closeSheet; $("whyYes").onclick = () => { const w = $("whyIn").value.trim(); if (w.length < 3) { $("whyErr").innerHTML = `<p class="err">Write a short reason.</p>`; return; } doIt($("whyYes"), "stop", { id: r.id, why: w }, "Stopped."); };
  }
  const ACTS = { menu_item: "Changed a dish", menu_item_archive: "Removed a dish", content: "Changed settings", config: "Changed ordering settings", stock: "Changed what is sold out", pin_verify_failed: "Wrong PIN", pin_set: "Set a new PIN", payment_succeeded: "Order paid", payment_intent_failed: "Payment failed", refund: "Sent money back", refund_executed: "Refund reached the card", pending_refund_executed: "Refund reached the card", payouts_failed: "Connecting a bank failed", order_not_accepted: "Order not accepted in time", page_opened: "Opened the page", link_changed: "Changed the link", order_change: "Changed an order", bank_connected: "Connected a bank", bank_changed: "Changed the bank", number_blocked: "Blocked a phone number", number_unblocked: "Unblocked a phone number", admin_stop: "You stopped the page", admin_start: "You opened the page again", admin_approve: "You approved it", admin_unlock_pins: "You unlocked the PINs", stripe_event_mode_mismatch: "Payment message from the wrong mode" };
  const KEYS = { shelf: "details", hours: "hours", holiday_overrides: "days off", logo_url: "logo", colour_theme: "colour", font: "font", name: "name", address: "address", phone: "phone" };
  const actRow = (a) => line(`<b>${esc(ACTS[a.action] || String(a.action).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()))}</b>${a.order ? " " + esc(a.order) : ""}${a.role ? ", " + esc(a.role) : ""}`, [P.area === "security" && a.name, (a.keys || []).map((k) => KEYS[k] || String(k).replace(/_/g, " ")).join(", "), a.item && String(a.item).replace(/-/g, " ") + (a.on === false ? " is sold out" : a.on === true ? " is back" : ""), a.why, a.who].filter(Boolean).map(esc).join(" · "), esc(when(a.at)));
  function activity() {
    const l = P.act;
    return `<div class="chips-row">${[["all", "All"], ["problems", "Problems"], ["security", "Security"], ["money", "Money"], ["menu", "Menu"]].map(([k, t]) => `<button class="chip-b ${P.kind === k ? "on" : ""}" data-kind="${k}" type="button" aria-pressed="${P.kind === k}">${t}</button>`).join("")}</div>
      ${l === null ? `<p class="empty">Loading…</p>` : rows(l, actRow, "Nothing here.")}${l && l.length && l.length % 50 === 0 ? `<button class="btn btn-s btn-block" id="actMore" type="button" style="margin-top:12px">Show older</button>` : ""}`;
  }
  const push = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  function security(o) {
    const dis = o.disputes || [];
    const tabs = `<h1>Security</h1><div class="seg" style="margin-top:12px">${[["now", "Right now"], ["act", "What happened"]].map(([k, t]) => `<button class="${P.sec === k ? "on" : ""}" data-sec="${k}" type="button" aria-pressed="${P.sec === k}">${t}</button>`).join("")}</div>`;
    if (P.sec === "act") return tabs + activity();
    return `${tabs}
      <h2 class="sub-h">Urgent alerts</h2>${P.alerts && o.devices ? `<p class="note note-ok">On for this device. You hear only about urgent things: PlateBy is down, a new admin, many wrong PINs, a changed bank account or a disputed payment.</p>`
        : push() ? `<p class="hint">Free. A message on this device when PlateBy is down, someone becomes an admin, many PINs are wrong, a bank account changes or a payment is disputed.</p><button class="btn btn-go btn-block" id="pbAlerts" type="button" style="margin-top:10px">Turn on alerts here</button>`
        : `<p class="hint">${/iPhone|iPad/.test(navigator.userAgent) ? "First tap Share, then Add to Home Screen. Open Admin from there and turn alerts on." : "This browser cannot show alerts."}</p>`}
      <h2 class="sub-h">Is it working?</h2>${rows(o.watch || [], (w) => line(`<span class="dot ${w.ok === false ? "red" : w.ok ? "green" : ""}"></span> ${esc(w.name)}`, w.ok === false ? esc(w.note || "") : "", w.ok == null ? "Not checked yet" : w.ok ? "Working" : "Down since " + esc(when(w.since))), "")}
      <p class="hint">Checked every 5 minutes.</p>${(o.outages || []).length ? `<h3 class="sub-h">Past problems</h3>${rows(o.outages, (x) => line(esc(x.name), esc(x.note || ""), esc(when(x.from)) + "<br>" + (x.to ? "for " + Math.max(1, Math.round((new Date(x.to) - new Date(x.from)) / 60000)) + " min" : "still down")), "")}` : ""}
      <h2 class="sub-h">Wrong PINs, last 24 hours</h2>${rows(o.pins, (p) => line(`<b>${esc(p.name)}</b>`, "last " + ago(p.last), `${p.wrong} wrong${p.locks ? `, locked ${p.locks}x` : ""}`), "None.")}
      <h2 class="sub-h">Disputed payments</h2>${rows(dis, (d) => line(`<b>${esc(d.name)}</b>`, esc((d.order || "") + (d.deadline ? ", answer by " + date(d.deadline) : "")), `${money(d.cents)}<br>${esc(String(d.status).replace(/_/g, " "))}`), "None.")}
      <h2 class="sub-h">Bank accounts, last 30 days</h2>${rows(o.bank_changes, (b) => line(`<b>${esc(b.name)}</b>`, esc(when(b.at)), b.what === "bank_changed" ? `<span class="badge amber">Changed</span>` : "Connected"), "No changes.")}
      <h2 class="sub-h">Large or failed refunds, last 7 days</h2>${rows(o.refunds, (r) => line(`<b>${esc(r.name)}</b> · ${esc(r.order)}`, esc(when(r.at) + (r.by ? ", by " + r.by : "")), `${money(r.cents)}${r.status === "failed" ? `<br><span class="badge red">Failed</span>` : ""}`), "None.")}
      <h2 class="sub-h">New accounts, last 30 days</h2>${rows(o.accounts, (a) => line(esc(a.email || "No email"), a.restaurant ? esc(a.restaurant) : "No restaurant yet", esc(date(a.at)) + (a.confirmed ? "" : `<br><span class="badge">Not confirmed</span>`)), "None.")}
      <h2 class="sub-h">App faults, last 7 days</h2>${rows(o.errors, (e) => line(esc(String(e.message).slice(0, 120)), esc([e.app, e.version].filter(Boolean).join(" ")) + ", last " + ago(e.last), e.times + "x"), "None.")}
      <h2 class="sub-h">Who can open this panel</h2>${rows(o.admins, (a) => line(esc(a.email), "", "since " + esc(date(a.at))), "")}
      <p class="hint">Security rules last changed: ${esc(when(o.settings.rules_changed_at) || "not recorded yet").replace(/\.$/, "")}. If nobody was working on PlateBy then, look into it.</p>
      <p class="hint" style="margin-top:8px">Strangers who try the database are refused, and that is kept only in Supabase's own records, not here.</p>`;
  }
  const LOG = { tell: "Message sent", sign_ups: "New restaurants", approve_first: "Approve first", notice: "Notice", stop: "Stopped", start: "Opened again", approve: "Approved", unlock_pins: "Unlocked PINs" };
  function controls(o) {
    const s = o.settings;
    return `<h1>Controls</h1>${sw("cSign", s.sign_ups, "New restaurants can join", "Off: nobody can create a new restaurant.")}${sw("cApp", s.approve_first, "I approve each restaurant first", "On: a new restaurant opens only after you approve it.")}
      <div class="kv"><span>Card payments</span><span class="badge ${s.real_payments ? "green" : "amber"}">${s.real_payments ? "Real" : "Practice"}</span></div><p class="hint">Real payments are switched on together with Stripe, not from here.</p>
      <h2 class="sub-h">Message to all restaurants</h2><div class="field" style="margin-top:0"><textarea id="noticeIn" maxlength="200" aria-label="Message to all restaurants" placeholder="Shows at the top of every restaurant app">${esc(s.notice || "")}</textarea></div>
      <div class="btn-row" style="margin-top:10px">${s.notice ? `<button class="btn btn-s" id="noticeOff" type="button">Take it down</button>` : ""}<button class="btn btn-go" id="noticeOn" type="button">${s.notice ? "Change it" : "Show it"}</button></div>
      <h2 class="sub-h">What was changed here</h2>${rows(o.log, (l) => line(esc((LOG[l.action] || l.action) + (l.detail.name ? ": " + l.detail.name : l.detail.on != null ? (l.detail.on ? ": on" : ": off") : "")), esc(l.detail.why || l.detail.text || ""), esc(when(l.at))), "Nothing yet.")}
      <button class="btn btn-s btn-block" id="pbOut" type="button" style="margin-top:24px">Sign out of PlateBy</button>`;
  }
  function nav() {
    let n = $("pbNav"); if (!n) { n = document.createElement("nav"); n.id = "pbNav"; n.className = "pb-nav"; n.setAttribute("aria-label", "Main"); document.body.insertBefore(n, $("root")); }
    n.hidden = !P.in; if (!P.in) return; const c = P.ov && !P.gate ? needs(P.ov).length : 0;
    n.innerHTML = AREAS.map(([k, l, i]) => `<button type="button" data-area="${k}" class="${P.area === k ? "on" : ""}" ${P.area === k ? 'aria-current="page"' : ""}>${icon(i)}<span>${l}</span>${k === "home" && c ? `<b>${c}</b>` : ""}</button>`).join("");
    n.querySelectorAll("[data-area]").forEach((b) => b.onclick = () => go(b.dataset.area));
  }
  function go(a) {
    if (a.startsWith("r:")) return restSheet(a.slice(2));
    P.area = a; put(AK, a); if (a === "orders") P.orders = null; nav(); scrollTo(0, 0);
    if (a === "delivery") return window.DeliveryAdmin.show(); draw(); load();
  }
  function draw() {
    nav(); if (P.area === "delivery" && P.in) return;
    const o = P.ov, body = P.gate ? gateHtml() : !o ? (P.err ? `<div class="note note-err" role="alert">${esc(P.err)}</div><button class="btn btn-s" id="pbAgain" type="button" style="margin-top:12px">Try again</button>` : `<p class="empty">Loading…</p>`)
      : (P.err ? `<div class="note note-err" role="alert">${esc(P.err)} Showing what was there ${ago(P.at)}.</div>` : "") + { home, orders, restaurants, security, controls }[P.area](o);
    $("root").innerHTML = `<div class="wrap pb">${body}<p class="version">PlateBy admin · v${window.ADMIN_VERSION}</p></div>`;
    bind();
  }
  function bind() {
    const on = (id, f, ev) => { const e = $(id); if (e) e[ev || "onclick"] = f; }, each = (q, f) => document.querySelectorAll("#root " + q).forEach((b) => b.onclick = () => f(b));
    each("[data-go]", (b) => go(b.dataset.go)); each("[data-days]", (b) => { P.days = +b.dataset.days; P.num = null; P.day = null; draw(); load(); }); each("[data-by]", (b) => { P.by = b.dataset.by; draw(); });
    each("[data-sec]", (b) => { P.sec = b.dataset.sec; P.more = false; draw(); load(); }); each("[data-kind]", (b) => { P.kind = b.dataset.kind; P.act = null; P.more = false; draw(); load(); });
    on("actMore", async () => { $("actMore").disabled = true; try { P.act = P.act.concat(await rpc("admin_activity", { p_kind: P.kind, p_before: P.act[P.act.length - 1].at })); P.more = true; } catch (e) { toast(e.message); } draw(); });
    each("[data-day]", (b) => { P.day = P.day === +b.dataset.day ? null : +b.dataset.day; draw(); });
    each("[data-order]", (b) => orderSheet(P.orders[+b.dataset.order])); each("[data-show]", (b) => { P.show = b.dataset.show; P.orders = null; draw(); load(); });
    let t; on("pbFind", (e) => { P.find = e.target.value; clearTimeout(t); t = setTimeout(async () => { try { P.orders = await rpc("admin_orders", { p_find: P.find, p_show: P.show }); } catch (x) { return toast(x.message); } refocus("pbFind"); }, 350); }, "oninput");
    on("rFind", (e) => { P.rfind = e.target.value; refocus("rFind"); }, "oninput");
    on("pbAgain", () => { P.err = ""; draw(); load(true); });
    on("pbOut", () => { const s = get(SK); put(SK, null); P.ov = null; P.num = null; P.orders = null; P.act = null; P.in = false; P.gate = "signin"; P.msg = ""; if (s) fetch(URL_ + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + s.a } }).catch(() => {}); draw(); });
    on("pbGoogle", () => { location.href = URL_ + "/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=" + encodeURIComponent(location.href.split(/[?#]/)[0]); });
    on("pbEnroll", async () => { $("pbEnroll").disabled = true; P.msg = ""; try { await enroll(); } catch (e) { P.msg = e.message; } draw(); });
    on("pbCopy", async () => { try { await navigator.clipboard.writeText(P.secret.text); toast("Copied."); } catch (e) { toast("Could not copy."); } });
    on("pbCode", async (e) => {
      e.preventDefault(); const code = $("pbDigits").value.replace(/\D/g, ""), id = P.factor || P.secret.id; if (code.length !== 6) { P.msg = "Type the 6 digits."; return draw(); }
      e.target.querySelector("button").disabled = true;
      try { const c = await call(`/auth/v1/factors/${id}/challenge`, {}); keep(await call(`/auth/v1/factors/${id}/verify`, { challenge_id: c.id, code })); P.msg = ""; P.gate = "again"; P.secret = null; await load(true); }
      catch (x) { P.msg = /invalid|expired/i.test(x.message) ? "That code is not right. Wait for the next one and try again." : x.message; draw(); }
    }, "onsubmit");
    const flip = (id, what, now) => on(id, async () => { $(id).disabled = true; try { await set(what, { on: !now }); } catch (e) { toast(e.message); } await load(true); });
    if (P.ov) { flip("cSign", "sign_ups", P.ov.settings.sign_ups); flip("cApp", "approve_first", P.ov.settings.approve_first); }
    const say = async (text) => { document.activeElement && document.activeElement.blur(); try { await set("notice", { text }); toast(text ? "Every restaurant sees it now." : "Taken down."); } catch (e) { toast(e.message); } load(true); };
    on("noticeOn", () => { const v = $("noticeIn").value.trim(); v ? say(v) : toast("Write the message first."); }); on("noticeOff", () => say(""));
    on("pbAlerts", alertsOn);
  }
  function refocus(id) { draw(); const e = $(id); if (e) { e.focus(); const n = e.value.length; try { e.setSelectionRange(n, n); } catch (x) {} } }

  /* ---------- urgent alerts ---------- */
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  async function alertsOn() {
    const b = $("pbAlerts"); b.disabled = true;
    try {
      if (await Notification.requestPermission() !== "granted") throw new Error("Notifications are blocked. Allow them for this page in your settings.");
      const r = await navigator.serviceWorker.ready, k = await (await fetch(URL_ + "/functions/v1/order-alert", { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: '{"action":"key"}' })).json();
      const s = await r.pushManager.getSubscription() || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(k.key) }), j = s.toJSON();
      await rpc("admin_push_save", { p: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth } }); P.alerts = true; toast("Alerts are on. A test comes within a minute."); await load(true);
    } catch (e) { b.disabled = false; toast(e.message); }
  }
  if ("serviceWorker" in navigator) { navigator.serviceWorker.register("sw.js").then(async () => { const r = await navigator.serviceWorker.ready; P.alerts = Notification.permission === "granted" && !!(await r.pushManager.getSubscription()); }).catch(() => {}); }

  window.PlateByAdmin = { start() { draw(); load(); } };
  setInterval(() => { if (!document.hidden && !P.gate) load(); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !P.gate && Date.now() - P.at > 20000) load(); });
})();
