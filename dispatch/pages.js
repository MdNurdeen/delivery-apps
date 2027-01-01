/* Dispatch app: drivers, money, More and its pages, sign-in and sign-up. Uses the helpers in dispatch.js. */
"use strict";
/* ---------- drivers ---------- */
const addBtn = () => owner() ? `<button class="btn add" data-do="adddriver" type="button">${I("plus")}Add</button>` : "";
function driverSub(d) {
  const b = onBoard(d.id);
  if (b) { const q = b.queue[0], j = q && jobOf(q.id); if (stale(b)) return "App closed or no signal" + (q ? " · " + plural(b.queue.length, "job") : "");
    return !q ? "Free now" : `${plural(b.queue.length, "job")} · ${q.status === "picked_up" ? "delivering " + q.order_code : q.status === "at_restaurant" ? "at " + (j ? j.restaurant : "the restaurant") : "going to " + (j ? j.restaurant : "the restaurant")}`; }
  if (d.status === "paused") return owner() ? "Paused by you" : "Paused";
  if (!d.joined) return !d.invite_expires_at ? "No code yet" : new Date(d.invite_expires_at) < new Date() ? "Code ran out. Make a new one." : "Code sent, not joined yet";
  return "Offline" + (d.seen_at ? " · last seen " + hm(d.seen_at) : "");
}
function driversHtml() {
  if (!S.drivers) return S.loadError ? err(S.loadError) : `<p class="empty">Loading…</p>`;
  const l = S.drivers.filter((d) => d.status !== "removed"), on = l.filter((d) => onBoard(d.id)), off = l.filter((d) => !onBoard(d.id)), me = meId();
  const row = (d) => { const b = onBoard(d.id), n = short(d.id, d.name), free = b && !b.queue.length && !stale(b);
    return `<button class="who ${isOpen("driver", d.id) ? "sel" : ""}" data-do="driver" data-id="${esc(d.id)}" type="button"><span class="ini ${d.id === me ? "me" : free ? "free" : ""}">${n === "You" ? "You" : esc(n[0])}</span><span class="g"><b class="ln">${n === "You" ? "You" : esc(d.name)}</b><span class="s ln ${free ? "b gt" : "t2"}">${esc(driverSub(d))}</span></span>${d.status === "paused" ? `<span class="chip n">Paused</span>` : !d.joined ? `<span class="chip">Invited</span>` : chev}</button>`; };
  if (!l.length) return `<p class="empty">No drivers yet.${owner() ? " Add one and send them a code for the Driver app." : ""}</p>`;
  return `${on.length ? sec("On shift", on.length) + on.map(row).join("") : ""}${off.length ? sec("Not on shift", off.length) + off.map(row).join("") : ""}`;
}
P.driver = { where: "side", first: true, load: () => owner() ? loadBalances() : Promise.resolve(), html(p) {
  const d = drvOf(p.id); if (!d.id) return pg(hd("Driver"), `<p class="empty">${S.drivers ? "This driver isn't in the list any more." : "Loading…"}</p>`);
  const b = onBoard(d.id), n = short(d.id, d.name), id = esc(d.id), me = n === "You", q = b ? b.queue : [], bal = S.balances && S.balances.drivers.find((x) => x.driver_id === d.id);
  const li = (a, t, cls) => `<button class="li ${cls || ""}" data-do="${a}" data-id="${id}" type="button"><span class="g">${t}</span>${cls ? "" : chev}</button>`;
  const chip = b ? `<span class="chip g1">On shift</span>` : d.status === "paused" ? `<span class="chip n">Paused</span>` : !d.joined ? `<span class="chip">Invited</span>` : `<span class="chip n">Offline</span>`;
  const btns = [me ? `<button class="btn" data-do="todriver" type="button">${I("swap")}Driver app</button>` : callBtn(d.phone, n, "btn"), !me && q.length ? `<button class="btn" data-do="chat" data-id="${esc(q[0].id)}" type="button">${I("chat")}Message</button>` : ""].filter(Boolean);
  return pg(hd(me ? d.name + " (you)" : d.name, chip), `${btns.length ? `<div class="${btns.length > 1 ? "grid2" : ""}">${btns.join("")}</div>` : ""}<p class="s t2" style="margin-top:8px">${esc(driverSub(d))}${b && b.seen_at ? " · seen " + esc(hm(b.seen_at)) : ""}</p>
    ${q.length ? `<h2>Jobs${q.length > 1 ? ", in order" : ""}</h2><div id="queue">${q.map((x, i) => { const j = jobOf(x.id) || {}, first = x.status === "picked_up" || x.status === "at_restaurant"; return `<div class="job" data-q="${esc(x.id)}"><span class="num ${i === 0 ? "on" : ""}">${i + 1}</span><button class="g" data-do="job" data-id="${esc(x.id)}" type="button"><span class="ln"><b>${esc(x.order_code)}</b> · ${esc(j.restaurant || "")}</span><span class="s t2">${esc((i && x.status === "assigned" ? "Next in line" : (STATUS[x.status] || "").replace(/^./, (c) => c.toUpperCase())) + (x.seen ? "" : " · not seen yet"))}</span></button>${j.id ? tm(when(j)) : ""}${q.length > 1 && !first ? `<button class="ib grip" data-grip="${i}" type="button" aria-label="Move ${esc(x.order_code)}. Drag, or press the up and down arrow keys.">${I("grip")}</button>` : ""}</div>`; }).join("")}</div>${q.length > 1 ? `<p class="s t2" style="margin-top:7px">Drag to change the order. A job stays first once the driver is at the restaurant or has the food.</p>` : ""}` : ""}
    ${bal && bal.owed_cents ? `<h2>Money</h2>${owe(bal.owed_cents > 0 ? (me ? "You're owed" : "You owe " + n) : n + " owes you", "Since the last payment", Math.abs(bal.owed_cents), `data-kind="${bal.owed_cents > 0 ? "d" : "dc"}" data-id="${id}"`)}` : ""}
    ${owner() ? `<h2>Driver</h2><div class="acts">${li("editdriver", "Name and phone")}${li("newcode", d.joined ? "New code, for a new phone" : "Make a new code")}${d.status === "active" ? li("pause", "Pause " + esc(me ? "yourself" : n)) : d.status === "paused" ? li("resume", "Let them drive again") : ""}${li("removedriver", "Remove from the company", "rt")}</div>` : ""}`);
}, after(p, el) { bindDrag(el.querySelector("#queue")); } };
function bindDrag(box) {
  if (!box) return; const rows = [...box.children], min = rows.findIndex((r) => r.querySelector("[data-grip]"));
  const move = (id, i) => run(() => D.rpc("dispatch_queue_move", { p_job: id, p_pos: i + 1 }), "Order changed.");
  box.querySelectorAll("[data-grip]").forEach((g) => { const row = g.closest("[data-q]"), from = rows.indexOf(row); let y0 = null, to = from;
    g.onkeydown = (e) => { const t = from + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0); if (t !== from && t >= min && t < rows.length) { e.preventDefault(); move(row.dataset.q, t); } };
    g.onpointerdown = (e) => { y0 = e.clientY; S.busy = true; g.setPointerCapture(e.pointerId); row.classList.add("drag"); };
    g.onpointermove = (e) => { if (y0 == null) return; const dy = e.clientY - y0, h = row.offsetHeight; row.style.transform = `translateY(${dy}px)`; to = Math.max(min, Math.min(rows.length - 1, from + Math.round(dy / h))); rows.forEach((r, i) => { if (r !== row) r.style.transform = i > from && i <= to ? `translateY(${-h}px)` : i < from && i >= to ? `translateY(${h}px)` : ""; }); };
    const end = (ok) => () => { if (y0 == null) return; y0 = null; S.busy = false; row.classList.remove("drag"); rows.forEach((r) => r.style.transform = ""); if (ok && to !== from) move(row.dataset.q, to); };
    g.onpointerup = end(true); g.onpointercancel = end(false); });
}
P.driverform = { where: "side", form: true, html(p) { const d = p.id ? drvOf(p.id) : {}; return pg(hd(p.id ? "Name and phone" : "Add a driver"), `<label class="fl"><span>Name</span><input class="in" id="dName" maxlength="80" autocomplete="off" value="${esc(d.name || "")}"></label><label class="fl"><span>Phone (optional)</span><input class="in" id="dPhone" type="tel" autocomplete="off" value="${esc(phoneTxt(d.phone || ""))}"></label><p class="s t2" style="margin-top:10px">${p.id ? "" : "You get a code to send them. They type it once in the Driver app."}</p><div id="fErr"></div>`, `<button class="btn go" data-do="savedriver" type="button">${p.id ? "Save" : "Add and make a code"}</button>`); } };
P.code = { where: "side", form: true, html(p) { const c = String(p.code).replace(/(.{5})(?=.)/g, "$1 "), n = p.name.split(" ")[0];
  return pg(hd("Code for " + n), `<div class="code"><span class="t2">${esc(n)}'s code</span><b>${esc(c)}</b><span class="t2 s">Works once, until ${esc(untilTxt(p.expires))}</span></div><p class="t2" style="margin-top:14px">${esc(n)} opens the Driver app, signs in with Google, and types this code. You won't see it again after you leave this page.</p>`, `<div class="row" style="gap:10px"><button class="btn fit" data-do="copycode" type="button" style="min-height:56px">Copy</button><button class="btn go" data-do="sendcode" type="button">${navigator.share ? "Send to " + esc(n) : "Copy message for " + esc(n)}</button></div>`); } };
const codeMsg = (p) => `Your driver code for ${S.company.name}: ${p.code} (good until ${untilTxt(p.expires)}). Open the Driver app, sign in, and type the code. ${new URL("../driver/", location.href).href}`;
function copy(t, done) {
  const old = () => { const ta = document.createElement("textarea"); ta.value = t; ta.readOnly = true; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e) {} ta.remove(); toast(ok ? done : "Could not copy. Write it down instead."); };
  navigator.clipboard && isSecureContext ? navigator.clipboard.writeText(t).then(() => toast(done), old) : old();
}
const topPage = () => S.stack[S.stack.length - 1];
const fErr = (m) => { const e = $("fErr"); if (e) { e.innerHTML = err(m); if (m) e.scrollIntoView({ block: "nearest" }); } else toast(m); };
async function busyBtn(el, fn) { if (el.disabled) return; el.disabled = true; try { await fn(); } catch (e) { fErr(e.message); } el.disabled = false; }
async function makeCode(id, name) { const o = await D.rpc("company_driver_invite", co({ p_driver: id })); open("code", { code: o.code, name, expires: o.expires_at }); loadDrivers().then(render).catch(() => {}); }
const setDriver = (id, st, msg) => { closePop(); return run(async () => { await D.rpc("company_driver_update", co({ p_driver: id, p: { status: st } })); await loadDrivers(); }, msg); };
Object.assign(ACT, {
  adddriver: () => open("driverform", {}), editdriver: (el) => open("driverform", { id: el.dataset.id }),
  savedriver: (el) => busyBtn(el, async () => { const p = topPage(), name = $("dName").value.trim(), phone = $("dPhone").value.trim(); if (!name) return fErr("Enter the driver's name.");
    if (p.id) { await D.rpc("company_driver_update", co({ p_driver: p.id, p: { name, phone } })); await loadDrivers(); back(); return toast("Saved."); }
    const o = await D.rpc("company_driver_invite", co({ p_driver: null, p_name: name, p_phone: phone || null, p_vehicle: "car" })); open("code", { code: o.code, name, expires: o.expires_at }, true); loadDrivers().then(render).catch(() => {}); }),
  newcode: (el) => { const d = drvOf(el.dataset.id); d.joined ? pop(`${popHd("Make a new code?", `Use this when ${short(d.id, d.name) === "You" ? "you sign" : d.name.split(" ")[0] + " signs"} in with a different Google account. The new account takes this driver's place.`)}<button class="btn go mt" data-do="newcode2" data-id="${esc(d.id)}" type="button">Make a code</button>`) : ACT.newcode2(el); },
  newcode2: (el) => { const d = drvOf(el.dataset.id); closePop(); return makeCode(d.id, d.name).catch((e) => toast(e.message)); },
  copycode: () => copy(topPage().code, "Code copied."), sendcode: () => { const t = codeMsg(topPage()); navigator.share ? navigator.share({ text: t }).catch(() => {}) : copy(t, "Message copied. Paste it to your driver."); },
  pause: (el) => { const d = drvOf(el.dataset.id), n = short(d.id, d.name); pop(`${popHd(`Pause ${n === "You" ? "yourself" : n}?`, "They can't go online until you turn them back on. Jobs they haven't picked up go back to you.")}<button class="btn go mt" data-do="pause2" data-id="${esc(d.id)}" type="button">Pause</button><button class="btn plain" data-do="closepop" type="button" style="margin-top:8px">Keep driving</button>`); },
  pause2: (el) => setDriver(el.dataset.id, "paused", "Paused."), resume: (el) => setDriver(el.dataset.id, "active", "They can drive again."),
  removedriver: (el) => { const d = drvOf(el.dataset.id); pop(`${popHd(`Remove ${d.name}?`, "They are signed out of your company and their open jobs go back to you. Past deliveries and money stay.")}<button class="btn bad mt" data-do="removedriver2" data-id="${esc(d.id)}" type="button">Remove</button><button class="btn plain" data-do="closepop" type="button" style="margin-top:8px">Keep</button>`); },
  removedriver2: async (el) => { if (await setDriver(el.dataset.id, "removed", "Removed.")) { S.stack = S.stack.filter((p) => p.id !== el.dataset.id); render(); } },
});

/* ---------- money ---------- */
const owe = (n, sub, cents, data) => `<button class="job one" data-do="paid" ${data} type="button"><span class="g"><b class="ln">${esc(n)}</b>${sub ? `<span class="s t2">${esc(sub)}</span>` : ""}</span><b>${money(cents)}</b><span class="mini">Mark paid</span>${chev}</button>`;
async function loadBalances() { const id = S.cid, b = await D.rpc("money_balances", co()); if (id === S.cid) S.balances = b; }
/* What the company kept since Monday, added up from its past deliveries. */
async function loadMoney() {
  await loadBalances(); const id = S.cid, d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  let before = null, cut = 0, n = 0, more = true;
  for (let i = 0; i < 10 && more; i++) { const l = await D.rpc("company_trips", co({ p_before: before, p_limit: 200 })); l.forEach((t) => { if (t.status === "delivered" && new Date(t.at) >= d) { cut += t.cut_cents || 0; n++; } }); more = l.length === 200 && new Date(l[199].at) >= d; if (l.length) before = l[l.length - 1].at; }
  if (id === S.cid) S.week = { cut, n, more };
}
function moneyHtml() {
  const m = S.balances, w = S.week; if (!m) return S.loadError ? err(S.loadError) : `<p class="empty">Loading…</p>`;
  const tot = (a) => a.reduce((s, x) => s + Math.max(0, x.owed_cents), 0), none = (n, sub) => `<div class="job one"><span class="g"><b class="ln">${esc(n)}</b>${sub ? `<span class="s t2">${esc(sub)}</span>` : ""}</span><span class="t2">${money(0)}</span></div>`;
  const byOwed = (a) => [...a].sort((x, y) => Math.abs(y.owed_cents) - Math.abs(x.owed_cents)), gone = (d) => (drvOf(d.driver_id).status === "removed") && !d.owed_cents;
  return `<div class="mon"><div class="box row" style="margin:2px 0 4px"><span class="g"><span class="s t2">You keep this week</span><br><b style="font-size:24px;line-height:1.2">${w ? money(w.cut) + (w.more ? "+" : "") : "…"}</b></span><span class="s t2">${w ? plural(w.n, "delivery", "deliveries") : ""}</span></div>
    <div><p class="sec tot"><span class="g">Restaurants owe you</span><b>${money(tot(m.restaurants))}</b></p>${byOwed(m.restaurants).map((r) => { const s = plural(r.jobs_this_week, "delivery", "deliveries") + " this week"; return r.owed_cents > 0 ? owe(r.name, s, r.owed_cents, `data-kind="r" data-id="${esc(r.link_id)}"`) : none(r.name, r.owed_cents < 0 ? `Paid ${money(-r.owed_cents)} too much · ${s}` : s); }).join("") || `<p class="s t2" style="padding:8px 0">No restaurants yet.</p>`}</div>
    <div><p class="sec tot"><span class="g">You owe drivers</span><b>${money(tot(m.drivers))}</b></p>${byOwed(m.drivers).filter((d) => !gone(d)).map((d) => { const n = short(d.driver_id, d.name); return d.owed_cents > 0 ? owe(n, "", d.owed_cents, `data-kind="d" data-id="${esc(d.driver_id)}"`) : d.owed_cents < 0 ? owe(n, n === "You" ? "Paid too much" : "Owes you", -d.owed_cents, `data-kind="dc" data-id="${esc(d.driver_id)}"`) : none(n); }).join("") || `<p class="s t2" style="padding:8px 0">No drivers yet.</p>`}</div></div>`;
}
ACT.paid = (el) => {
  const { kind, id } = el.dataset, r = kind === "r" ? S.balances.restaurants.find((x) => x.link_id === id) : S.balances.drivers.find((x) => x.driver_id === id), n = kind === "r" ? r.name : short(id, r.name);
  const who = kind === "r" ? { p_from: "restaurant", p_to: "company", p_link: id } : kind === "d" ? { p_from: "company", p_to: "driver", p_driver: id } : { p_from: "driver", p_to: "company", p_driver: id }; let how = "etransfer";
  const box = pop(`${popHd(kind === "d" ? (n === "You" ? "You paid yourself" : "You paid " + n) : (n === "You" ? "You paid it back" : n + " paid you"))}<label class="fl"><span>Amount</span><input class="in bigv" id="amIn" inputmode="decimal" value="${(Math.abs(r.owed_cents) / 100).toFixed(2)}"></label>
    <p class="s t2" style="margin:12px 0 5px">How</p><div class="seg">${[["etransfer", "E-transfer"], ["cash", "Cash"], ["other", "Other"]].map(([k, l]) => `<button class="${k === how ? "on" : ""}" data-m="${k}" type="button">${l}</button>`).join("")}</div><label class="fl"><span>Note (optional)</span><input class="in" id="ntIn" maxlength="200" placeholder="Add a note"></label><div id="fErr"></div>
    <button class="btn go mt" id="paidGo" type="button"></button><p class="s t2 center" style="margin-top:9px">This only keeps the record. No money moves in the app.</p>`);
  const draw = () => { const a = dollars($("amIn").value); $("paidGo").textContent = a ? `Mark ${money(a)} as paid` : "Mark as paid"; }; $("amIn").oninput = draw; draw();
  box.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => { how = b.dataset.m; box.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === b)); });
  $("paidGo").onclick = () => busyBtn($("paidGo"), async () => { const a = dollars($("amIn").value); if (!a) return fErr("Enter the amount.");
    await D.rpc("money_mark_paid", co({ p_amount_cents: a, p_method: how, p_link: null, p_driver: null, p_note: $("ntIn").value.trim() || null, ...who })); closePop(); toast(money(a) + " marked as paid."); await loadBalances(); render(); });
};

/* ---------- More ---------- */
const kmTxt = (n) => `${Number(n)} km`, priceTxt = (c) => `${money(c.base_cents)} for ${kmTxt(c.base_km)}`, cutTxt = (c) => c.cut_type === "percent" ? c.cut_value / 100 + "%" : money(c.cut_value);
function moreHtml(paneP) {
  const c = S.company, o = owner(), con = (S.links || []).filter((l) => l.status === "connected").length, rq = requests(), me = meId();
  const r = (k, i, t, sub, n) => `<button class="mr ${paneP && paneP.k === k ? "sel" : ""}" data-do="page" data-page="${k}" type="button"><span class="mi">${I(i)}</span><span class="g"><b>${t}</b><br><span class="s t2 ln">${esc(sub)}</span></span>${n ? `<span class="new">${n}</span>` : ""}${chev}</button>`;
  const x = (a, i, t, sub, cls, extra) => `<button class="mr" data-do="${a}" ${extra || ""} type="button"><span class="mi ${cls || ""}">${I(i)}</span><span class="g"><b>${esc(t)}</b>${sub ? `<br><span class="s t2">${esc(sub)}</span>` : ""}</span>${a === "signout" ? "" : chev}</button>`;
  return r("rests", "store", "Restaurants", S.links ? `${con} connected${rq ? ` · ${rq} asking to connect` : ""}` : "…", rq) + r("past", "clock", "Past deliveries", "Every order, with proof") + r("areas", "pin", "Service areas", plural((c.areas || []).length, "postal area"))
    + (o ? r("prices", "money", "Prices and your cut", `${priceTxt(c)} · you keep ${cutTxt(c)}`) + r("jobs", "gear", "Giving out jobs", `${c.assign_mode === "offer" ? "Take it or pass" : "Got it"} · autopilot ${(S.board ? S.board.settings.autopilot : c.autopilot) ? "on" : "off"}`) + r("team", "users", "Team", "Who can run Dispatch") + r("company", "build", "Company details", "Name, colour, phone, email") : "")
    + (me ? x("todriver", "swap", "Switch to driver", mineTxt(), "am") : o && S.drivers ? x("selfdriver", "car", "Deliver yourself too", "Adds you as a driver") : "")
    + (S.companies.length > 1 ? x("companies", "swap", "Switch company", plural(S.companies.length, "company", "companies")) : x("newco", "plus", "Register another company"))
    + x("signout", "out", "Sign out", D.email()) + `<p class="s t2 center" style="margin-top:14px">Dispatch ${VERSION}</p>`;
}
Object.assign(ACT, {
  page: (el) => open(el.dataset.page), newco: () => { closePop(); S.stack = []; S.adding = true; S.draft = null; S.cid = null; render(); },
  signout: () => pop(`${popHd("Sign out?", "New orders won't ring on this device until you sign in again. The Driver app on this device signs out too if you use the same account there.")}<button class="btn go mt" data-do="signout2" type="button">Sign out</button><button class="btn plain" data-do="closepop" type="button" style="margin-top:8px">Stay signed in</button>`),
  signout2: () => { closePop(); D.signOut(); Object.assign(S, { companies: null, cid: null, company: null, board: null, drivers: null, links: null, balances: null, week: null, trips: null, mine: [], stack: [], tab: "live", known: null, adding: false }); render(); },
  companies: () => pop(`${popHd("Switch company")}<div style="margin-top:8px">${S.companies.map((c) => `<button class="who" data-do="company" data-id="${esc(c.id)}" type="button"><span class="ini">${esc(c.name[0])}</span><span class="g"><b>${esc(c.name)}</b><br><span class="s t2">${esc({ approved: c.role === "owner" ? "Owner" : "Dispatcher", pending: "Waiting for approval", rejected: "Not approved", suspended: "Paused" }[c.status] || c.status)}</span></span>${c.id === S.cid ? I("tick") : ""}</button>`).join("")}</div><button class="btn mt" data-do="newco" type="button">${I("plus")}Register another company</button>`),
  company: async (el) => { closePop(); Object.assign(S, { cid: el.dataset.id, company: null, board: null, drivers: null, links: null, balances: null, week: null, trips: null, stack: [], tab: "live", known: null, root: null, adding: false }); focusKey = "";
    try { await loadCompany(); } catch (e) { S.companies = null; S.loadError = e.message; } refresh(true); },
  selfdriver: () => pop(`${popHd("Deliver yourself too?", "You're added as a driver of " + S.company.name + ". A button then takes you to the Driver app and back.")}<label class="fl"><span>Your name, as others see it</span><input class="in" id="sdName" maxlength="80" value="${esc(D.name() || S.company.contact_name || "")}"></label><div id="fErr"></div><button class="btn go mt" data-do="selfdriver2" type="button">Add me as a driver</button>`),
  /* The same two steps any driver goes through, done in one tap with the owner's own account. */
  selfdriver2: (el) => busyBtn(el, async () => { const n = $("sdName").value.trim(); if (!n) return fErr("Enter your name."); const o = await D.rpc("company_driver_invite", co({ p_driver: S.selfId || null, p_name: n, p_phone: S.company.contact_phone || null, p_vehicle: "car" })); S.selfId = o.driver_id;
    await D.rpc("driver_join", { p_code: o.code }); S.selfId = null; await Promise.all([loadMine(), loadDrivers()]); closePop(); toast("You're a driver now. Use the Switch to driver button."); render(); }),
});

/* ---------- restaurants ---------- */
const priceOf = (x) => perTxt(curPrice(x));
const autoOf = (x) => x.autopilot == null ? "Normal" : x.autopilot ? "Always on" : "Always off";
/* Logos are shown only from https links; one that won't load falls back to the first letter, and isn't asked for again. */
const badLogo = new Set();
const logo = (x, big) => { const u = x.logo_url, ok = /^https:\/\/[^\s"'<>]+$/i.test(u || "") && !badLogo.has(u); return `<span class="rl ${big ? "big" : ""}">${ok ? `<img src="${esc(u)}" alt="">` : esc((x.name || "?").trim()[0].toUpperCase())}</span>`; };
document.addEventListener("error", (e) => { const i = e.target; if (i.matches && i.matches(".rl img")) { badLogo.add(i.getAttribute("src")); render(); } }, true);
/* Opening hours, read in the restaurant's own time zone. A day is { open, close }, { always } or nothing (closed); a close time at or before the open time is after midnight. */
const DAYK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], DAYN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const toMin = (v) => { const [h, m] = String(v).split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const hourTxt = (v) => { const t = toMin(v) % 1440, h = Math.floor(t / 60), m = t % 60; return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`; };
const localNow = (x) => { try { return new Date(new Date().toLocaleString("en-US", { timeZone: x.timezone || "America/Halifax" })); } catch (e) { return new Date(); } };
const dayPlus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const usable = (h) => h && !h.closed && (h.always || (h.open && h.close)) ? h : null;
const holiday = (x, d) => (Array.isArray(x.holidays) ? x.holidays : []).find((h) => h && h.date === ymd(d));
const hoursOn = (x, d) => usable(holiday(x, d) || (x.hours || {})[DAYK[d.getDay()]]);
const spanTxt = (h) => !h ? "Closed" : h.always ? "Open 24 hours" : `${hourTxt(h.open)} – ${hourTxt(h.close)}`;
const hasHours = (x) => !!x.hours && Object.keys(x.hours).length > 0;
function openNow(x) {
  if (!hasHours(x)) return null; if (x.paused_until && new Date(x.paused_until) > new Date()) return { on: false, t: `Not taking orders until ${hm(x.paused_until)}` };
  const d = localNow(x), n = d.getHours() * 60 + d.getMinutes(), late = (h) => h && !h.always && toMin(h.close) <= toMin(h.open), y = hoursOn(x, dayPlus(d, -1)), h = hoursOn(x, d);
  if (h && h.always) return { on: true, t: "Open 24 hours" };
  if (late(y) && n < toMin(y.close)) return { on: true, t: `Open until ${hourTxt(y.close)}` };
  if (h && n >= toMin(h.open) && (late(h) || n < toMin(h.close))) return { on: true, t: `Open until ${hourTxt(h.close)}` };
  if (h && n < toMin(h.open)) return { on: false, t: `Closed, opens at ${hourTxt(h.open)}` };
  for (let i = 1; i < 8; i++) { const e = dayPlus(d, i), k = hoursOn(x, e); if (k) return { on: false, t: `Closed, opens ${i === 1 ? "tomorrow" : DAYN[e.getDay()]}${k.always ? "" : " at " + hourTxt(k.open)}` }; }
  return { on: false, t: "Closed" };
}
function hoursHtml(x) {
  if (!hasHours(x)) return `<p class="s t2">The restaurant's hours haven't come through yet.</p>`;
  const d = localNow(x), week = [1, 2, 3, 4, 5, 6, 0], all = week.map((i) => usable(x.hours[DAYK[i]])), row = (a, b, now) => `<div class="ohr ${now ? "b" : ""}"><span>${a}</span><span class="${b === "Closed" && !now ? "t2" : ""}">${b}</span></div>`;
  const off = (Array.isArray(x.holidays) ? x.holidays : []).filter((h) => h && h.date >= ymd(d) && h.date <= ymd(dayPlus(d, 30))).sort((p, q) => p.date < q.date ? -1 : 1);
  return (all.every((h) => h && h.always) ? row("Every day", "Open 24 hours") : week.map((i, n) => row(DAYN[i], spanTxt(all[n]), i === d.getDay() && !holiday(x, d))).join(""))
    + off.map((h) => { const [Y, M, A] = h.date.split("-").map(Number); return row(esc(new Date(Y, M - 1, A).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })), spanTxt(usable(h)), h.date === ymd(d)); }).join("");
}
const mapLink = (x) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(x.address ? `${x.name}, ${x.address}` : `${x.lat},${x.lng}`);
P.rests = { where: "pane", load: () => loadLinks(), html() {
  const l = S.links; if (!l) return pg(hd("Restaurants"), `<p class="empty">Loading…</p>`); const o = owner(), of = (s) => l.filter((x) => s.includes(x.status)), rq = of(["requested"]), con = of(["connected"]), old = of(["declined", "revoked"]);
  const row = (x, sub) => `<button class="who ${isOpen("rest", x.id) ? "sel" : ""}" data-do="rest" data-id="${esc(x.id)}" type="button">${logo(x)}<span class="g"><b class="ln">${esc(x.name)}</b>${sub}</span>${chev}</button>`;
  const now = (x) => { const s = openNow(x); return `<span class="s ln ${s && s.on ? "gt b" : "t2"}">${esc(s ? s.t : x.address || priceOf(x))}</span>${theirOffer(x) ? `<span class="s ln b rt">Suggests a new price</span>` : x.offer ? `<span class="s ln t2">New price waiting for their yes</span>` : ""}`; };
  return pg(hd("Restaurants"), `${rq.map((x) => `<div class="box" style="margin:4px 0 8px"><p class="s b t2">Asking to connect</p><button class="row" data-do="rest" data-id="${esc(x.id)}" type="button" style="width:100%;margin-top:8px">${logo(x)}<span class="g"><b class="ln" style="font-size:17px">${esc(x.name)}</b><span class="s t2 ln">${esc([x.address, x.area].filter(Boolean).join(" · "))}</span></span>${chev}</button><p style="margin-top:10px"><span class="s t2">Price they saw</span><br><b>${esc(perTxt(curPrice(x)))}</b></p>${x.offer ? `<p class="s t2" style="margin-top:6px">A new price is waiting for an answer. Open it to see.</p>` : o ? `<div class="row" style="gap:8px;margin-top:12px"><button class="btn go" data-do="linkaccept" data-id="${esc(x.id)}" type="button" style="min-height:50px">Accept</button><button class="btn fit" data-do="decline" data-id="${esc(x.id)}" type="button" style="background:var(--bg)">Decline</button></div>` : `<p class="s t2" style="margin-top:8px">The owner can accept this.</p>`}</div>`).join("")}
    ${con.length ? sec("Connected", con.length) : rq.length ? "" : `<p class="empty">No restaurants yet. Restaurants in your areas can ask to connect.</p>`}${con.map((x) => row(x, now(x))).join("")}
    ${old.length ? sec("Not connected", old.length) + old.map((x) => row(x, `<span class="s t2">${x.status === "declined" ? "You declined" : "Disconnected"}</span>`)).join("") : ""}`);
} };
/* One restaurant: who they are, where, when they're open, and what you agreed. */
P.rest = { where: "side", first: true, load: () => Promise.all([loadLinks(), owner() ? loadBalances() : null]), html(p) {
  const x = (S.links || []).find((l) => l.id === p.id); if (!x) return pg(hd("Restaurant"), `<p class="empty">${S.links ? "This restaurant isn't in the list any more." : "Loading…"}</p>`);
  const o = owner(), id = esc(x.id), con = x.status === "connected", ask = x.status === "requested", s = openNow(x), jobs = con && S.board ? S.board.jobs.filter((j) => j.restaurant === x.name && !j.closed_at) : [], bal = con && S.balances && S.balances.restaurants.find((r) => r.link_id === x.id), where = x.address || x.lat != null;
  const btns = [callBtn(x.phone, x.name, "btn"), where ? `<a class="btn" href="${esc(mapLink(x))}" target="_blank" rel="noopener">${I("pin")}Directions</a>` : ""].filter(Boolean);
  const kv = (k, v, act) => act ? `<button class="li" data-do="${act}" data-id="${id}" type="button"><span class="g"><span class="s t2">${k}</span><br>${esc(v)}</span>${chev}</button>` : `<div class="li"><span class="g"><span class="s t2">${k}</span><br><span class="ow">${esc(v)}</span></span></div>`;
  return pg(hd("Restaurant", con ? "" : `<span class="chip ${ask ? "" : "n"}">${ask ? "Asking to connect" : x.status === "declined" ? "Declined" : "Disconnected"}</span>`), `<div class="row" style="gap:14px;margin:2px 0 14px">${logo(x, 1)}<span class="g"><b class="ow" style="font-size:21px;line-height:1.2;display:block">${esc(x.name)}</b>${s ? `<span class="b ${s.on ? "gt" : "rt"}" style="display:block;margin-top:3px">${esc(s.t)}</span>` : ""}</span></div>
    ${theirOffer(x) ? offerHtml(x) : ""}${btns.length ? `<div class="${btns.length > 1 ? "grid2" : ""}">${btns.join("")}</div>` : ""}
    ${jobs.length ? `<h2>Orders now · ${jobs.length}</h2>${jobs.map((j) => jobRow(j, j.driver_id ? short(j.driver_id, j.driver_name) + " · " + stepTxt(j) : "Needs a driver")).join("")}` : ""}
    <h2>Details</h2>${kv("Address", x.address || "Not given")}${kv("Phone", x.phone ? phoneTxt(x.phone) : "Not given")}
    <h2>Opening hours</h2>${hoursHtml(x)}
    ${con ? `<h2>With you</h2>${theirOffer(x) ? kv("They pay you now", priceOf(x)) : kv("They pay you", priceOf(x)) + offerHtml(x) + (canOffer(x) && !x.offer ? `<button class="btn" data-do="linkprice" data-id="${id}" type="button" style="margin:4px 0 8px">Suggest a new price</button>` : "")}${kv("Autopilot", autoOf(x), o && "linkauto")}${x.connected_at ? kv("Connected since", new Date(x.connected_at).toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" })) : ""}` : ""}
    ${ask ? `<h2>Price</h2>${theirOffer(x) ? "" : offerHtml(x)}${x.offer ? "" : `<p><span class="s t2">Price they saw when they asked</span><br><b>${esc(perTxt(curPrice(x)))}</b></p>${canOffer(x) ? `<button class="btn mt" data-do="linkprice" data-id="${id}" type="button">Suggest another price</button>` : ""}`}` : ""}
    ${bal && bal.owed_cents > 0 ? `<h2>Money</h2>${owe("They owe you", plural(bal.jobs_this_week, "delivery", "deliveries") + " this week", bal.owed_cents, `data-kind="r" data-id="${id}"`)}` : ""}`,
    ask && o && !x.offer ? `<div class="row" style="gap:8px"><button class="btn go" data-do="linkaccept" data-id="${id}" type="button">Accept</button><button class="btn fit" data-do="decline" data-id="${id}" type="button" style="min-height:56px">Decline</button></div>` : "");
} };
ACT.rest = (el) => open("rest", { id: el.dataset.id });
/* Price boxes, used at sign-up, in Prices, and for one restaurant. */
const priceBoxes = (c) => `<div class="grid2"><label class="fl"><span>Base price ($)</span><input class="in" id="pB" inputmode="decimal" value="${esc(c.b)}"></label><label class="fl"><span>Covers (km)</span><input class="in" id="pK" inputmode="decimal" value="${esc(c.k)}"></label></div><label class="fl"><span>Each extra km ($)</span><input class="in" id="pP" inputmode="decimal" value="${esc(c.p)}"></label>`;
const cutBoxes = (kind, v) => `<h2>What you keep</h2><div class="seg"><button class="${kind === "fixed" ? "on" : ""}" data-cut="fixed" type="button">Fixed amount</button><button class="${kind === "percent" ? "on" : ""}" data-cut="percent" type="button">Percent</button></div><label class="fl"><span id="cutLb"></span><input class="in" id="pC" inputmode="decimal" value="${esc(v)}"></label>`;
const exBox = `<div class="box mt" id="pEx"></div><div id="fErr"></div>`;
function readPrice() { const b = dollars($("pB").value), k = num($("pK").value), p = dollars($("pP").value); return b == null || k == null || p == null || b > 100000 || k > 100 || p > 10000 ? null : { b, k, p }; }
function readCut(kind) { const t = $("pC").value; if (kind === "percent") { const n = num(t); return n == null || n > 100 ? null : Math.round(n * 100); } return dollars(t); }
/* st = { kind, value(kind) }: switching between $ and % never carries the number over ($1.50 was once saved as 1.5%). */
function bindPrice(el, st) {
  const draw = () => { const x = readPrice(), kind = st.kind, cut = $("pC") ? readCut(kind) : st.cut, lb = $("cutLb"); if (lb) lb.textContent = kind === "percent" ? "Percent of each delivery (%)" : "From each delivery ($)";
    if (!x) { $("pEx").innerHTML = `<span class="t2">Fill in the prices to see an example.</span>`; return; } const cost = x.b + Math.max(0, Math.ceil(6 - x.k)) * x.p, keep = cut == null ? null : kind === "percent" ? Math.round(cost * cut / 10000) : Math.min(cost, cut);
    $("pEx").innerHTML = `<b>A 6 km delivery costs ${money(cost)}</b><br><span class="s t2">${keep == null ? "Fill in what you keep." : `You keep ${money(keep)}. The driver gets ${money(cost - keep)} plus the tip.`}</span>`; };
  ["pB", "pK", "pP", "pC"].forEach((i) => { if ($(i)) $(i).oninput = () => { if ($("fErr")) $("fErr").innerHTML = ""; draw(); }; });
  el.querySelectorAll("[data-cut]").forEach((b) => b.onclick = () => { if (st.kind === b.dataset.cut) return; st.kind = b.dataset.cut; el.querySelectorAll("[data-cut]").forEach((x) => x.classList.toggle("on", x === b)); const v = st.value(st.kind); $("pC").value = v; $("pC").placeholder = st.kind === "percent" ? "e.g. 10" : "e.g. 1.50"; draw(); if (!v) $("pC").focus(); });
  draw();
}
const d2 = (c) => (c / 100).toFixed(2);
/* A price changes only when both sides say yes: one suggests, the other agrees, and the old price stays until then.
   x.offer is the open suggestion, x.last_offer the latest answer. A server without them gives neither, and then nothing can be changed here. */
const canOffer = (x) => owner() && "offer" in x && ["connected", "requested"].includes(x.status);
const perTxt = (o) => `${money(o.base_cents)} for ${kmTxt(o.base_km)}, then ${money(o.per_km_cents)} a km`;
const sixKm = (o) => money(o.base_cents + Math.max(0, Math.ceil(6 - Number(o.base_km))) * o.per_km_cents);
const curPrice = (x) => ({ base_cents: x.base_cents ?? S.company.base_cents, base_km: x.base_km ?? S.company.base_km, per_km_cents: x.per_km_cents ?? S.company.per_km_cents });
const theirOffer = (x) => x.offer && x.offer.by === "restaurant" && ["connected", "requested"].includes(x.status);
function offerHtml(x) {
  const f = x.offer, id = esc(x.id), l = x.last_offer; if (!["connected", "requested"].includes(x.status)) return "";
  if (!f) return l && l.by === "company" && x.status === "connected" ? `<p class="s ${l.status === "accepted" ? "gt" : "t2"}" style="margin:6px 0 4px">${esc(x.name)} ${l.status === "accepted" ? "agreed to this price" : "said no to " + esc(perTxt(l))} on ${esc(new Date(l.answered_at).toLocaleDateString([], { month: "long", day: "numeric" }))}.</p>` : "";
  const mine = f.by === "company", cmp = `<div class="pcmp"><span><span class="s t2">Now</span><b>${esc(perTxt(curPrice(x)))}</b><span class="s t2">6 km costs ${sixKm(curPrice(x))}</span></span><span><span class="s t2">New</span><b>${esc(perTxt(f))}</b><span class="s t2">6 km costs ${sixKm(f)}</span></span></div>`;
  return `<div class="box offer"><b style="font-size:17px">${mine ? "You suggested a new price" : `${esc(x.name)} suggests a new price`}</b>${cmp}${mine
    ? `<p class="s t2">Waiting for ${esc(x.name)} to agree. ${x.status === "requested" ? "They are connected as soon as they do." : "The price now stays until they do."}</p>${owner() ? `<button class="btn alt" data-do="offerno" data-id="${id}" type="button">Take it back</button>` : ""}`
    : owner() ? `<div class="row" style="gap:8px"><button class="btn go" data-do="offeryes" data-id="${id}" type="button">Agree</button><button class="btn alt fit" data-do="offerno" data-id="${id}" type="button">Say no</button></div>` : `<p class="s t2">The owner can answer this.</p>`}</div>`;
}
const answerOffer = (el, yes) => busyBtn(el, async () => { const x = S.links.find((l) => l.id === el.dataset.id), f = x.offer, mine = f.by === "company";
  try { await D.rpc("company_price_answer", co({ p_link: x.id, p_offer: f.id, p_accept: yes })); toast(yes ? "Agreed. New orders use this price." : mine ? "Taken back. The price stays the same." : "You said no. The price stays the same."); } finally { await loadLinks(); render(); } });
ACT.offeryes = (el) => answerOffer(el, true); ACT.offerno = (el) => answerOffer(el, false);
ACT.linkprice = (el) => {
  const x = S.links.find((l) => l.id === el.dataset.id), c = S.company, now = curPrice(x), asking = x.status === "requested";
  const r = pop(`${popHd("Suggest a new price", `${x.name} has to agree first. Until then ${asking ? "they aren't connected" : "they pay the price they pay now"}.`)}<div class="box" style="margin-top:12px"><span class="s t2">Price now</span><br><b>${esc(perTxt(now))}</b></div>${priceBoxes({ b: d2(now.base_cents), k: Number(now.base_km), p: d2(now.per_km_cents) })}${exBox}<button class="btn go mt" id="lpGo" type="button">Send to ${esc(x.name)}</button>`);
  bindPrice(r, { kind: c.cut_type, cut: c.cut_value });
  $("lpGo").onclick = () => busyBtn($("lpGo"), async () => { const v = readPrice(); if (!v) return fErr("Check the three price numbers."); if (v.b === now.base_cents && v.k === Number(now.base_km) && v.p === now.per_km_cents) return fErr("That is already the price.");
    await D.rpc("company_price_offer", co({ p_link: x.id, p_base_cents: v.b, p_base_km: v.k, p_per_km_cents: v.p })); closePop(); toast(`Sent to ${x.name}. They have to agree.`); await loadLinks(); render(); });
};
ACT.linkaccept = (el) => busyBtn(el, async () => { const x = S.links.find((l) => l.id === el.dataset.id); await D.rpc("company_link_reply", co({ p_link: x.id, p_accept: true })); toast(`${x.name} is connected. Their orders come to you now.`); await loadLinks(); render(); });
ACT.linkauto = (el) => { const x = S.links.find((l) => l.id === el.dataset.id), now = curPrice(x), ap = x.autopilot == null ? "" : String(x.autopilot);
  const r = pop(`${popHd("Autopilot for " + x.name, "Autopilot gives new orders to the best free driver by itself.")}<div class="why mt">${[["", "Normal", "Same as your other restaurants"], ["true", "Always on", ""], ["false", "Always off", ""]].map(([v, l, s]) => `<button class="${ap === v ? "on" : ""}" data-ap="${v}" type="button"><span class="rd"></span><span>${l}${s ? `<br><span class="s t2" style="font-weight:400">${s}</span>` : ""}</span></button>`).join("")}</div>`);
  r.querySelectorAll("[data-ap]").forEach((b) => b.onclick = () => busyBtn(b, async () => { const v = b.dataset.ap; await D.rpc("company_link_price", co({ p_link: x.id, p_base_cents: now.base_cents, p_base_km: now.base_km, p_per_km_cents: now.per_km_cents, p_autopilot: v === "" ? null : v === "true" })); closePop(); toast("Saved."); await loadLinks(); render(); })); };
ACT.decline = (el) => { const x = S.links.find((l) => l.id === el.dataset.id); pop(`${popHd(`Decline ${x.name}?`, "They can ask again later.")}<label class="fl"><span>Reason (they see it)</span><input class="in" id="dcIn" maxlength="200" placeholder="e.g. Outside our area"></label><button class="btn bad mt" id="dcGo" type="button">Decline</button><button class="btn plain" data-do="closepop" type="button" style="margin-top:8px">Go back</button>`);
  $("dcGo").onclick = () => { const v = $("dcIn").value.trim() || null; closePop(); run(async () => { await D.rpc("company_link_reply", co({ p_link: x.id, p_accept: false, p_reason: v })); await loadLinks(); }, "Declined."); }; };

/* ---------- past deliveries ---------- */
const PAGE = 50;
async function loadPast(more) { const id = S.cid, old = more && S.trips ? S.trips.list : [], l = await D.rpc("company_trips", co({ p_before: old.length ? old[old.length - 1].at : null, p_limit: PAGE })); if (id === S.cid) S.trips = { list: [...old, ...l], more: l.length === PAGE }; drawPast(); }
P.past = { where: "pane", form: true, load: () => loadPast().catch((e) => { const b = $("pastBox"); if (b) b.innerHTML = err(e.message); }), html(p) { p.f = p.f || "all"; return pg(hd("Past deliveries"), `<div class="wide1"><div class="tools"><input class="in" id="pastQ" placeholder="Order, restaurant or driver" aria-label="Search" value="${esc(p.q || "")}"><div class="seg"><button class="${p.f === "all" ? "on" : ""}" data-f="all" type="button">All</button><button class="${p.f === "bad" ? "on" : ""}" data-f="bad" type="button">Problems</button></div></div><div id="pastBox"></div></div>`); },
  after(p, el) { drawPast(); $("pastQ").oninput = () => { p.q = $("pastQ").value; drawPast(); }; el.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => { p.f = b.dataset.f; el.querySelectorAll("[data-f]").forEach((x) => x.classList.toggle("on", x === b)); drawPast(); }); } };
function drawPast() {
  const box = $("pastBox"), p = S.stack.find((x) => x.k === "past"); if (!box || !p) return; if (!S.trips) { box.innerHTML = `<p class="empty">Loading…</p>`; return; }
  const q = (p.q || "").trim().toLowerCase(), l = S.trips.list.filter((t) => (p.f === "all" || t.status !== "delivered") && (!q || `${t.order_code} ${t.restaurant} ${t.driver || ""}`.toLowerCase().includes(q)));
  const y = new Date(); y.setDate(y.getDate() - 1); const dn = (t) => isToday(t) ? "Today" : new Date(t).toDateString() === y.toDateString() ? "Yesterday" : day(t), time = (t) => clock(t).replace(/\s?[ap]\.?m\.?/i, "");
  const st = (t) => t.status === "delivered" ? "Delivered" : t.status === "cancelled" ? "Cancelled" : "Not covered", name = (t) => { const d = allDrivers().find((x) => x.name === t.driver); return t.driver ? short(d && d.id, t.driver) : ""; };
  const cost = (t) => money(t.status === "delivered" ? t.price_cents : 0), at = `data-do="job"`; let cur = "", h = "";
  if (laptop.matches) { h = l.map((t) => { const d = dn(t.at), g = d !== cur ? `<tr class="day"><td colspan="7">${esc(d)}</td></tr>` : ""; cur = d; return `${g}<tr ${at} data-id="${esc(t.id)}" data-code="${esc(t.order_code)}" class="${isOpen("job", t.id) ? "pk" : ""}" tabindex="0"><td>${esc(time(t.at))}</td><td><b>${esc(t.order_code)}</b></td><td>${esc(t.restaurant)}</td><td>${esc(name(t))}</td><td class="${t.status === "delivered" ? "" : "rt"}">${st(t)}</td><td class="n">${cost(t)}</td><td class="n">${money(t.tip_cents)}</td></tr>`; }).join(""); if (h) h = `<table><thead><tr><th>Time</th><th>Order</th><th>Restaurant</th><th>Driver</th><th>Result</th><th class="n">Price</th><th class="n">Tip</th></tr></thead><tbody>${h}</tbody></table>`; }
  else h = l.map((t) => { const d = dn(t.at), g = d !== cur ? `<h2>${esc(d)}</h2>` : ""; cur = d; return `${g}<button class="job ${isOpen("job", t.id) ? "sel" : ""}" ${at} data-id="${esc(t.id)}" data-code="${esc(t.order_code)}" type="button"><span class="g"><span class="ln"><b>${esc(t.order_code)}</b> · ${esc(t.restaurant)}</span><span class="s ln ${t.status === "delivered" ? "t2" : "rt"}">${esc([t.status === "delivered" || t.driver ? name(t) : "", st(t).toLowerCase()].filter(Boolean).join(" · ").replace(/^./, (c) => c.toUpperCase()))}${t.reason && t.status !== "delivered" ? " · " + esc(t.reason) : ""}</span></span>${tm([cost(t), time(t.at)])}</button>`; }).join("");
  box.innerHTML = (h || `<p class="empty">${q || p.f === "bad" ? "Nothing here" + (S.trips.more ? " in the orders loaded so far." : ".") : "No deliveries yet."}</p>`) + (S.trips.more ? `<button class="btn mt" data-do="pastmore" type="button">Show older</button>` : "");
}
ACT.pastmore = (el) => busyBtn(el, () => loadPast(true));

/* ---------- settings pages ---------- */
const saveCompany = async (p, msg) => { await D.rpc("company_update", co({ p })); await loadCompany(); toast(msg || "Saved."); wide.matches && approved() ? render() : back(); };
P.prices = { where: "pane", form: true, html() { const c = S.company, pc = c.cut_type === "percent"; return pg(hd("Prices and your cut"), `<h2>What restaurants pay you</h2><p class="s t2">New restaurants see this price and connect at it. Restaurants already with you keep their price. To change one, suggest a new price on its page.</p>${priceBoxes({ b: d2(c.base_cents), k: Number(c.base_km), p: d2(c.per_km_cents) })}${cutBoxes(c.cut_type, pc ? c.cut_value / 100 : d2(c.cut_value))}${exBox}`, `<button class="btn go" data-do="saveprices" type="button">Save</button>`); },
  after(p, el) { const c = S.company; p.st = { kind: c.cut_type, value: (k) => k !== c.cut_type ? "" : k === "percent" ? c.cut_value / 100 : d2(c.cut_value) }; bindPrice(el, p.st); } };
const pageOf = (k) => [...S.stack].reverse().find((p) => p.k === k);
ACT.saveprices = (el) => busyBtn(el, async () => { const st = pageOf("prices").st, v = readPrice(), cut = readCut(st.kind); if (!v) return fErr("Check the price numbers."); if (cut == null) return fErr(st.kind === "percent" ? "Enter the percent you keep, from 0 to 100." : "Enter the amount you keep.");
  await saveCompany({ base_cents: v.b, base_km: v.k, per_km_cents: v.p, cut_type: st.kind, cut_value: cut }); });
const pick = (id, label, val, list, txt) => { const l = [...new Set([...list, val])].sort((a, b) => a - b); return `<label class="li"><span class="g">${label}</span><span class="sel1"><select id="${id}">${l.map((n) => `<option value="${n}" ${n === val ? "selected" : ""}>${txt(n)}</option>`).join("")}</select>${I("chev")}</span></label>`; };
const mins = (n) => n + " min", secs = (n) => n % 60 || n < 60 ? n + " sec" : n / 60 + " min";
P.jobs = { where: "pane", form: true, html(p) { const c = S.company; p.mode = c.assign_mode; p.ap = S.board ? S.board.settings.autopilot : c.autopilot; const offer = p.mode === "offer";
  return pg(hd("Giving out jobs"), `<button class="li ${p.ap ? "on" : ""}" id="jAp" type="button" role="switch" aria-checked="${p.ap}"><span class="g"><b>Autopilot</b><br><span class="s t2">Gives each job to the best driver for you</span></span><span class="sw"></span></button>
    <h2>How a driver gets a job</h2><div class="seg"><button class="${offer ? "" : "on"}" data-mode="direct" type="button">Got it</button><button class="${offer ? "on" : ""}" data-mode="offer" type="button">Take it or pass</button></div><p class="s t2" style="margin-top:7px" id="jHint"></p><div id="jOff">${pick("jSec", "Time to answer", c.offer_seconds, [20, 30, 45, 60, 90, 120], secs)}</div>
    <h2>Limits</h2>${c.max_queue != null ? pick("jMax", "Most jobs per driver", c.max_queue, [1, 2, 3, 4, 5, 6, 8, 10], String) + pick("jLead", "Autopilot starts before food is ready", c.autopilot_lead_minutes, [0, 5, 10, 15, 20, 30, 45, 60], mins) : ""}
    <h2>Warn me when</h2>${pick("jNo", "A job has no driver after", c.alert_minutes, [1, 2, 3, 5, 10, 15, 20, 30], mins)}${pick("jSeen", "A driver hasn't tapped Got it after", c.seen_alert_seconds, [30, 60, 90, 120, 180, 300], secs)}<div id="fErr"></div>`, `<button class="btn go" data-do="savejobs" type="button">Save</button>`); },
  after(p, el) { const draw = () => { const o = p.mode === "offer"; $("jHint").textContent = o ? "The driver gets an offer and can take it or pass." : "The job goes straight to the driver, who taps Got it."; $("jOff").hidden = !o; }; draw();
    $("jAp").onclick = () => { p.ap = !p.ap; $("jAp").classList.toggle("on", p.ap); $("jAp").setAttribute("aria-checked", p.ap); }; el.querySelectorAll("[data-mode]").forEach((b) => b.onclick = () => { p.mode = b.dataset.mode; el.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("on", x === b)); draw(); }); } };
ACT.savejobs = (el) => busyBtn(el, async () => { const p = pageOf("jobs"), v = (i) => parseInt($(i).value, 10); if ($("jMax")) await D.rpc("company_set_dispatch", co({ p_max_queue: v("jMax"), p_lead_minutes: v("jLead") }));
  await saveCompany({ autopilot: p.ap, assign_mode: p.mode, offer_seconds: v("jSec"), alert_minutes: v("jNo"), seen_alert_seconds: v("jSeen") }); if (S.board) { S.board.settings.autopilot = p.ap; S.board.settings.assign_mode = p.mode; } render(); });
/* The company's colour. Drivers see it in the Driver app, so they know who they are driving for. */
const { COLOURS, colourOf, coBadge } = window.DUI;
const colourPreview = (name, k) => { const c = colourOf(k); return `${coBadge(name || "Your company", k)}<span class="g"><b class="ln">${esc(name || "Your company")}</b><span class="s t2">In Dispatch and in the Driver app</span></span><span class="cpb" style="background:${c[0]};color:${c[1]}">Go online</span>`; };
const colourBox = (d) => { const k = COLOURS[d.color] ? d.color : "yellow"; return `<div class="fl" id="cCol" data-k="${k}"><span id="colLb">Your colour</span><div class="sws" role="radiogroup" aria-labelledby="colLb">${Object.keys(COLOURS).map((x) => `<button class="sw1" data-col="${x}" type="button" role="radio" aria-checked="${x === k}" aria-label="${COLOURS[x][2]}" style="background:${COLOURS[x][0]};color:${COLOURS[x][1]}">${I("tick")}</button>`).join("")}</div><div class="box row cpv" id="colPv">${colourPreview(d.name, k)}</div></div>`; };
function bindColour(el, done) {
  const box = $("cCol"); if (!box) return;   // a server without colours yet
  const draw = () => { $("colPv").innerHTML = colourPreview($("cN").value.trim(), box.dataset.k); };
  box.querySelectorAll("[data-col]").forEach((b) => b.onclick = () => { box.dataset.k = b.dataset.col; box.querySelectorAll("[data-col]").forEach((x) => x.setAttribute("aria-checked", x === b)); draw(); if (done) done(); });
  $("cN").addEventListener("input", draw);
}
const coBoxes = (d) => `<label class="fl"><span>Company name</span><input class="in" id="cN" maxlength="80" autocomplete="organization" value="${esc(d.name)}"></label>${d.color ? colourBox(d) : ""}<label class="fl"><span>${d.lb || "Contact name"}</span><input class="in" id="cC" maxlength="80" autocomplete="name" value="${esc(d.contact)}"></label><label class="fl"><span>Phone</span><input class="in" id="cP" type="tel" autocomplete="tel" value="${esc(phoneTxt(d.phone))}"></label><p class="s t2" style="margin-top:5px">Drivers see this number as Call dispatch.</p><label class="fl"><span>Email</span><input class="in" id="cE" type="email" autocomplete="email" value="${esc(d.email)}"></label><div id="fErr"></div>`;
const readCo = () => ({ name: $("cN").value.trim(), contact: $("cC").value.trim(), phone: $("cP").value.trim(), email: $("cE").value.trim(), ...($("cCol") ? { color: $("cCol").dataset.k } : {}) });
const badCo = (d) => d.name.length < 2 ? "Enter the company name." : d.contact.length < 2 ? "Enter a contact name." : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email) ? "Enter a valid email." : "";
P.company = { where: "pane", form: true, html() { const c = S.company; return pg(hd("Company details"), coBoxes({ name: c.name, contact: c.contact_name, phone: c.contact_phone || "", email: c.contact_email, color: c.color }), `<button class="btn go" data-do="savecompany" type="button">Save</button>`); }, after: (p, el) => bindColour(el) };
ACT.savecompany = (el) => busyBtn(el, async () => { const d = readCo(), m = badCo(d); if (m) return fErr(m); await saveCompany({ name: d.name, contact_name: d.contact, contact_email: d.email, contact_phone: d.phone, ...(d.color ? { color: d.color } : {}) }); });
P.team = { where: "pane", html() { return pg(hd("Team"), `<p class="s t2" style="margin-bottom:4px">People who can run Dispatch for ${esc(S.company.name)}. Dispatchers you added aren't listed here yet.</p><div class="who"><span class="ini me">You</span><span class="g"><b>${esc(D.name() || "You")}</b><br><span class="s t2">Owner · sees everything</span></span></div>
  <div class="box mt"><b>What a dispatcher can do</b><p class="s" style="margin-top:5px">Give out jobs, message drivers, change times and see past deliveries.</p><b style="display:block;margin-top:11px">What only you can do</b><p class="s" style="margin-top:5px">See Money and your cut, set prices, add drivers, and accept restaurants.</p></div>`, `<button class="btn go" data-do="addteam" type="button">Add a dispatcher</button>`); } };
ACT.addteam = () => { pop(`${popHd("Add a dispatcher", "They sign in to Dispatch once with Google first. Then add the same email here.")}<label class="fl"><span>Their email</span><input class="in" id="tmIn" type="email" autocomplete="off"></label><div id="fErr"></div><button class="btn go mt" data-do="addteam2" type="button">Add</button>`); $("tmIn").focus(); };
ACT.addteam2 = (el) => busyBtn(el, async () => { const e = $("tmIn").value.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return fErr("Enter their email."); await D.rpc("company_add_dispatcher", co({ p_email: e })); closePop(); toast("Added. They can run Dispatch now."); });

/* ---------- service areas: a map, distance buttons, and typing for places the map doesn't show ---------- */
const areaBody = (edit) => `<div class="amap"><div class="areamap"></div></div><div class="apan">${edit ? `<p class="s t2" id="arHint">Tap an area to deliver there. Tap it again to stop.</p><div id="arRad" hidden><p class="s b" style="margin:12px 0 7px">Or everything this close to the map's centre</p><div class="rad">${[3, 5, 10, 15, 25].map((k) => `<button data-km="${k}" type="button">${k} km</button>`).join("")}</div></div><button class="link" id="arOpen" type="button">Somewhere else? Type a postal area</button><div id="arType" hidden><form class="row" id="arForm" style="gap:8px"><input class="in g" id="arIn" maxlength="3" placeholder="Like B4C" autocapitalize="characters" autocomplete="off" aria-label="Postal area to add"><button class="btn fit" type="submit">Add</button></form><div class="chips" id="arChips"></div></div>` : `<div class="chips" id="arChips"></div>`}<div id="fErr"></div>`;
function bindAreas(p, el, get, set, edit) {
  const chips = () => { $("arChips").innerHTML = get().map((a) => edit ? `<button data-rm="${esc(a)}" type="button" aria-label="Stop delivering to ${esc(a)}">${esc(a)}${I("x")}</button>` : `<button disabled style="opacity:1;padding-right:11px" type="button">${esc(a)}</button>`).join(""); if (edit) $("arChips").querySelectorAll("[data-rm]").forEach((b) => b.onclick = () => change(get().filter((x) => x !== b.dataset.rm))); };
  const change = (l) => { l = [...new Set(l)].sort(); const ok = set(l); if (ok === false) l = get(); if (p.area) p.area.set(l); chips(); }; chips();
  if (edit) { $("arOpen").onclick = () => { $("arType").hidden = false; $("arOpen").hidden = true; $("arIn").focus(); }; $("arForm").onsubmit = (e) => { e.preventDefault(); const a = $("arIn").value.trim().toUpperCase(); if (!/^[A-Z]\d[A-Z]$/.test(a)) return fErr("Type the first 3 characters of a postal code, like B4C."); fErr(""); $("arIn").value = ""; if (p.area && p.area.go) p.area.go(a); change([...get(), a]); }; }
  const box = el.querySelector(".areamap");
  window.DeliveryAreas.mount({ el: box, served: get(), editable: edit, onChange: change }).then((m) => { if (!box.isConnected) { if (m) m.destroy(); return; } p.area = m;
    if (!m) { el.querySelector(".amap").innerHTML = `<p class="nomap">The map can't show on this device.</p>`; if (edit) { $("arHint").textContent = "Type the postal areas you deliver to."; $("arType").hidden = false; $("arOpen").hidden = true; } return; }
    if (edit) { $("arRad").hidden = false; el.querySelectorAll("[data-km]").forEach((b) => b.onclick = () => { const n = m.radius(+b.dataset.km); toast(n ? `Turned on ${plural(n, "more area")}.` : "Everything that close is already on."); }); } });
}
P.areas = { where: "pane", form: true, html() { return `<div class="pg">${hd("Service areas", `<b class="t2 s" id="arN">${(S.company.areas || []).length} on</b>`)}${areaBody(owner())}</div>`; },
  after(p, el) { const get = () => S.company.areas || []; bindAreas(p, el, get, (l) => { if (!l.length) { fErr("Keep at least one area."); return false; } fErr(""); S.company.areas = l; $("arN").textContent = l.length + " on"; saveAreas(l); }, owner()); } };
let areaTimer = null;
function saveAreas(l) { const id = S.cid; clearTimeout(areaTimer); areaTimer = setTimeout(async () => { try { await D.rpc("company_set_areas", { p_company: id, p_areas: l }); toast("Saved."); render(); } catch (e) { toast(e.message); try { await loadCompany(); const p = pageOf("areas"); if (p) { p.redo = true; leave(p); } render(); } catch (x) {} } }, 700); }

/* ---------- sign in, sign up, waiting ---------- */
const G = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>`;
const signinHtml = () => `<div class="home"><div><div class="page" style="display:flex;flex-direction:column;justify-content:center;padding:0 24px 60px">${window.DUI.brand()}<h1 style="font-size:28px;line-height:1.15;margin-top:18px">Sign in to Dispatch</h1><p class="t2" style="font-size:17px;margin-top:6px">Run your delivery company from ${wide.matches ? "one screen" : "your phone"}.</p>${err(S.error)}</div><div class="foot" style="border:0"><button class="btn go gbtn" id="googleBtn" type="button">${G}Continue with Google</button><p class="s t2 center" style="margin-top:11px">Driving for a company? <a class="b" href="../driver/">Use the Driver app.</a></p></div></div></div>`;
const LS_DRAFT = "delivery-dispatch-draft-v1";
function draft() {
  if (!S.draft) { let d = null; try { d = JSON.parse(localStorage.getItem(LS_DRAFT) || "null"); } catch (e) {} S.draft = Object.assign({ step: 0, name: "", color: "yellow", contact: D.name(), email: D.email(), phone: "", areas: [], base: "5.00", km: "3", perkm: "1.00", cut: "fixed", cutv: "1.50", drivers: [], me: false }, d || {}); S.draft.step = Math.min(4, Math.max(0, S.draft.step | 0)); }
  paintCo();
  return S.draft;
}
const saveDraft = () => { paintCo(); try { localStorage.setItem(LS_DRAFT, JSON.stringify(S.draft)); } catch (e) {} };
const suPage = {};
function signup() {
  const d = draft(), n = d.step + 1, cut = () => d.cut === "percent" ? Number(d.cutv) + "%" : money(dollars(d.cutv)), names = () => [d.me ? "You" : "", ...d.drivers].filter(Boolean);
  const head = `<header class="hd"><button class="ib" style="margin-left:-12px" data-do="suback" type="button" aria-label="Back">${I("left")}</button><span class="steps" role="img" aria-label="Step ${n} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span><span class="s t2">${n} of 5</span></header>`;
  const t = (h, s) => `<h1 class="st">${h}</h1><p class="t2" style="margin-bottom:6px">${s}</p>`, foot = (l) => `<button class="btn go" data-do="sunext" type="button" id="suGo">${l}</button>`;
  const html = [() => pg(head, t("Your company", "We check every company before it gets orders.") + coBoxes({ ...d, lb: "Your name" }), foot("Next")),
    () => `<div class="pg">${head}<div style="padding:0 16px 10px">${t("Where you deliver", "Pick the postal areas you deliver to.")}</div>${areaBody(true)}<div style="padding:12px 0 0">${foot("Next")}</div></div></div>`,
    () => pg(head, t("Your prices", "What restaurants pay you for each delivery. Each restaurant sees it before they connect.") + priceBoxes({ b: d.base, k: d.km, p: d.perkm }) + cutBoxes(d.cut, d.cutv) + exBox, foot("Next")),
    () => pg(head, t("Your drivers", "Each one gets a code after you're approved.") + `<button class="who ${d.me ? "on" : ""}" id="suMe" type="button" role="switch" aria-checked="${d.me}"><span class="ini me">You</span><span class="g"><b>I deliver too</b><br><span class="s t2">Adds you as a driver</span></span><span class="sw"></span></button><div id="suDrv"></div><form class="row" id="suForm" style="gap:8px;margin-top:14px"><input class="in g" id="suIn" maxlength="80" placeholder="Driver's name" aria-label="Driver's name" autocomplete="off"><button class="btn fit" type="submit" style="min-height:50px">Add</button></form><p class="s t2" style="margin-top:10px">You can add more later.</p><div id="fErr"></div>`, foot("Next")),
    () => pg(head, t("Check and send", "You can change any of this later.") + [["Company", d.name, 0], ["Colour", colourOf(d.color)[2], 0], ["Areas", plural(d.areas.length, "postal area"), 1], ["Price", `${money(dollars(d.base))} for ${Number(d.km)} km, then ${money(dollars(d.perkm))} a km`, 2], ["You keep", cut() + (d.cut === "percent" ? " of each delivery" : " a delivery"), 2], ["Drivers", names().join(", ") || "None yet", 3]].map(([k, v, s]) => `<button class="job" data-do="sustep" data-step="${s}" type="button"><span class="g"><span class="s t2">${k}</span><br><b class="ow">${esc(v)}</b></span>${chev}</button>`).join("") + `<div id="fErr"></div>`, foot("Send for approval"))][d.step]();
  gate("su" + n, `<div class="home"><div>${html}</div></div>`, (r) => {
    if (n === 1) { const keep = () => { Object.assign(d, readCo()); saveDraft(); }; r.querySelectorAll("input").forEach((i) => i.oninput = keep); bindColour(r, keep); }
    if (n === 2) { const lb = () => { $("suGo").textContent = d.areas.length ? `Next · ${plural(d.areas.length, "area")}` : "Next"; }; bindAreas(suPage, r, () => d.areas, (l) => { d.areas = l; saveDraft(); lb(); if (l.length) fErr(""); }, true); lb(); }
    if (n === 3) { const keep = { [d.cut]: d.cutv }, st = { kind: d.cut, value: (k) => keep[k] || (k === "percent" ? "10" : "1.50") }; bindPrice(r, st); suPage.st = st; }
    if (n === 4) { const list = () => { $("suDrv").innerHTML = d.drivers.map((x, i) => `<div class="who"><span class="ini">${esc(x[0])}</span><b class="g">${esc(x)}</b><button class="ib t2" data-x="${i}" type="button" aria-label="Remove ${esc(x)}">${I("x")}</button></div>`).join(""); $("suDrv").querySelectorAll("[data-x]").forEach((b) => b.onclick = () => { d.drivers.splice(+b.dataset.x, 1); saveDraft(); list(); }); }; list();
      $("suMe").onclick = () => { d.me = !d.me; saveDraft(); $("suMe").classList.toggle("on", d.me); $("suMe").setAttribute("aria-checked", d.me); }; $("suForm").onsubmit = (e) => { e.preventDefault(); suAdd(); }; suPage.list = list; }
  });
}
function suAdd() { const v = $("suIn").value.trim(); if (v) { S.draft.drivers.push(v.slice(0, 80)); $("suIn").value = ""; saveDraft(); suPage.list(); } }
function suGo(n) { leave(suPage); S.draft.step = n; saveDraft(); signup(); }
ACT.sustep = (el) => suGo(+el.dataset.step);
ACT.suback = () => { if (S.draft.step) return suGo(S.draft.step - 1); leave(suPage); S.adding = false; if (S.companies.length) { S.cid = S.company ? S.company.id : S.companies[0].id; return refresh(true); } ACT.signout(); };
ACT.sunext = (el) => busyBtn(el, async () => {
  const d = S.draft, n = d.step;
  if (n === 0) { Object.assign(d, readCo()); const m = badCo(d); if (m) return fErr(m); }
  if (n === 1 && !d.areas.length) return fErr("Pick at least one postal area.");
  if (n === 2) { const st = suPage.st, v = readPrice(), c = readCut(st.kind); if (!v) return fErr("Check the price numbers."); if (c == null) return fErr(st.kind === "percent" ? "Enter the percent you keep, from 0 to 100." : "Enter the amount you keep."); Object.assign(d, { base: $("pB").value.trim().replace(/[$,]/g, ""), km: $("pK").value.trim(), perkm: $("pP").value.trim().replace(/[$,]/g, ""), cut: st.kind, cutv: $("pC").value.trim().replace(/[$,]/g, "") }); }
  if (n === 3) suAdd();
  if (n < 4) return suGo(n + 1);
  const m = badCo(d); if (m) return fErr(m); if (!d.areas.length) return fErr("Pick at least one postal area.");
  const o = await D.rpc("company_register", { p_name: d.name, p_contact_name: d.contact, p_contact_email: d.email, p_contact_phone: d.phone, p_areas: d.areas, p_driver_names: [...(d.me ? [d.contact] : []), ...d.drivers] });
  await D.rpc("company_update", { p_company: o.id, p: { color: d.color, base_cents: dollars(d.base), base_km: num(d.km), per_km_cents: dollars(d.perkm), cut_type: d.cut, cut_value: d.cut === "percent" ? Math.round(num(d.cutv) * 100) : dollars(d.cutv) } }).then((c) => { if (d.color !== "yellow" && (c || {}).color !== d.color) toast("Sent. Your colour was not saved. Pick it again later in Company details."); }, () => toast("Sent. Check your prices on the next screen."));
  try { localStorage.removeItem(LS_DRAFT); localStorage.setItem(LS_CO, o.id); } catch (e) {}
  Object.assign(S, { draft: null, companies: null, cid: null, company: null, board: null, drivers: null, links: null, balances: null, week: null, trips: null, stack: [], tab: "live", known: null, adding: false }); await refresh(true);
});
function waitHtml() {
  const c = S.company, dr = (S.drivers || []).filter((d) => d.status !== "removed").length, why = c.status_reason ? `<p class="box mt">${esc(c.status_reason)}</p>` : "";
  const [ic, cls, h, t] = { pending: ["clock", "w", `We're checking ${c.name}`, "Orders start once you're approved. You'll see it here as soon as it's done."], rejected: ["x", "r", `${c.name} was not approved`, "You can fix the details below and check again."], suspended: ["warn", "r", `${c.name} is paused`, "You aren't getting new orders right now."] }[c.status] || ["clock", "w", c.name, c.status];
  const r = (k, i, l, s) => `<button class="mr" data-do="page" data-page="${k}" type="button"><span class="mi">${I(i)}</span><span class="g"><b>${l}</b><br><span class="s t2">${esc(s)}</span></span>${chev}</button>`;
  return `<div class="home"><div><div class="page" style="padding:34px 20px 20px"><span class="logo ${cls}">${I(ic)}</span><h1 style="font-size:25px;line-height:1.2;margin-top:18px" class="ow">${esc(h)}</h1><p class="t2" style="font-size:16px;margin-top:7px">${esc(t)}</p>${why}
    ${owner() ? `<h2 style="margin-top:28px">${c.status === "pending" ? "While you wait" : "Your company"}</h2>${r("alldrivers", "users", "Drivers", S.drivers ? plural(dr, "driver") + " added" : "…")}${r("areas", "pin", "Service areas", plural((c.areas || []).length, "postal area"))}${r("prices", "money", "Prices and your cut", `${priceTxt(c)} · you keep ${cutTxt(c)}`)}${r("company", "build", "Company details", "Name, colour, phone, email")}` : ""}</div>
    <div class="foot" style="border:0"><button class="btn" data-do="checkagain" type="button">Check again</button><div class="row" style="justify-content:center;gap:22px;margin-top:6px">${S.companies.length > 1 ? `<button class="link" data-do="companies" type="button">Switch company</button>` : ""}<button class="link" data-do="signout" type="button">Sign out</button></div></div></div></div>`;
}
/* The driver list as a page, for a company that is still waiting. */
P.alldrivers = { where: "side", load: () => loadDrivers(), html: () => pg(hd("Drivers", addBtn()), driversHtml()) };
ACT.checkagain = (el) => busyBtn(el, async () => { await refresh(true); toast(approved() ? "You're approved. Orders can come in now." : "No change yet."); });

/* ---------- start ---------- */
try { history.replaceState({ n: 0 }, ""); } catch (e) {}
{ const le = D.linkError && D.linkError(); if (le) S.error = le; }
const link = D.takeLinkSession();
if (link && link.type === "recovery") window.DUI.recoveryScreen($("root"), () => refresh(true)); else { render(); refresh(true); }
/* Every 6 seconds; every 30 when the page is in the background, so a new order still rings. */
setInterval(async () => { tick++; if (document.hidden && tick % 5) return; if (!approved() && tick % 5) return; if (D.signedIn() && S.cid && S.company && !S.busy && !S.adding) { await load(); if (!S.busy) render(); } }, 6000);
const wake = () => { if (D.signedIn() && !S.busy && !S.adding && S.companies !== null && S.cid) refresh(); else if (D.signedIn() && S.companies === null) refresh(true); };
addEventListener("focus", wake); document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
