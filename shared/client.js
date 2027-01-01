/* Delivery platform — shared client for the admin, dispatch and driver apps.
   Talks only to the delivery Supabase project, as the signed-in person.
   Every table is locked; the apps can only call the server actions, and each
   action checks who is calling. NEVER put a service_role or secret key here. */
(function (global) {
  "use strict";
  const CONFIG = Object.assign({
    url: "https://hyeiswjynkkjfibssowt.supabase.co",
    // Publishable key of the delivery project (public by design). Filled when the apps go online.
    key: "",
  }, global.DeliveryConfig || {});
  const APP = (document.currentScript && document.currentScript.dataset.app) || "app";
  const SESSION_KEY = "delivery-" + APP + "-session-v1";

  /* ---------- session ---------- */
  const getSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (e) { return null; } };
  const setSession = (s) => { try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch (e) {} };
  /* One person can run Dispatch and drive. When both apps on this device hold the same sign-in, a renewed
     (or ended) sign-in is written for both, or the server would sign one of them out. */
  const keyOf = (app) => "delivery-" + app + "-session-v1";
  const readKey = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  function setBoth(s, old) {
    setSession(s); if (!old || !old.refresh_token) return;
    ["dispatch", "driver"].map(keyOf).filter((k) => k !== SESSION_KEY).forEach((k) => { const o = readKey(k); if (o && o.refresh_token === old.refresh_token) try { s ? localStorage.setItem(k, JSON.stringify(s)) : localStorage.removeItem(k); } catch (e) {} });
  }
  let refreshing = null;
  async function token(force) {
    let s = getSession();
    if (!s) return null;
    if (s.refresh_token && (force || (s.expires_at && s.expires_at * 1000 < Date.now() + 60000))) {
      refreshing = refreshing || (async () => {
        try {
          const r = await fetch(CONFIG.url + "/auth/v1/token?grant_type=refresh_token", {
            method: "POST", headers: { apikey: CONFIG.key, "Content-Type": "application/json" },
            body: JSON.stringify({ refresh_token: s.refresh_token }) });
          if (r.ok) setBoth(await r.json(), s);
          else if (r.status === 400 || r.status === 401) { const now = getSession(); if (!now || now.refresh_token === s.refresh_token) setBoth(null, s); }
        } catch (e) { /* offline: keep the old token, the call below will say so */ }
        finally { refreshing = null; }
      })();
      await refreshing; s = getSession();
    }
    return s && s.access_token || null;
  }

  /* ---------- plain errors ---------- */
  const PLAIN = [
    [/invalid login credentials/i, "That email and password do not match."],
    [/email not confirmed/i, "Confirm your email first. Check your inbox for the link."],
    [/user already registered/i, "There is already an account with this email. Sign in instead."],
    [/password should be at least/i, "Use a password of at least 8 characters."],
    [/not allowed|permission denied|42501/i, "This account cannot do that."],
    [/JWT|sign in first|sign-in required|not authenticated/i, "You were signed out. Sign in again."],
    [/rate limit/i, "Too many tries. Wait a minute and try again."],
  ];
  function plain(m) {
    m = String(m && m.message || m || "");
    for (const [re, out] of PLAIN) if (re.test(m)) return out;
    if (m && m.length <= 200 && !/sql|postgres|supabase|syntax|function|relation|column/i.test(m))
      return m.charAt(0).toUpperCase() + m.slice(1).replace(/\.?$/, ".");
    return "That did not work. Try again in a moment.";
  }

  async function request(path, opts, auth, retried) {
    if (!CONFIG.key) throw new Error("This app is not connected to its server yet.");
    const t = auth === false ? null : await token(retried === "force");
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await fetch(CONFIG.url + path, Object.assign({}, opts, { signal: ctrl.signal,
        headers: Object.assign({ apikey: CONFIG.key, Authorization: "Bearer " + (t || CONFIG.key), "Content-Type": "application/json" }, opts.headers || {}) }));
      const text = await r.text(); let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) {}
      /* A phone clock that is a little off can make the server reject a sign-in the app still thinks is fresh: refresh once and try again. */
      if (r.status === 401 && t && !retried && /jwt|expired/i.test(text)) { clearTimeout(timer); return request(path, opts, auth, "force"); }
      if (!r.ok) throw new Error(plain((data && (data.message || data.msg || data.error_description || data.error)) || "Server error " + r.status));
      return data;
    } catch (e) {
      if (e.name === "AbortError") throw new Error("The connection timed out. Check the internet and try again.");
      if (e instanceof TypeError) throw new Error("No connection. Check the internet and try again.");
      throw e;
    } finally { clearTimeout(timer); }
  }

  const D = {
    config: CONFIG, plain,
    session: getSession,
    signedIn: () => !!getSession(),
    /* Google and email-link sign-ins come back with tokens only, no user, so the email was blank
       until the first refresh (Muse, Dec 22: blank email in Dispatch and Driver). The signed-in
       email is also inside the access token itself; read it from there when the user is missing. */
    /* The person's name from their Google account (blank for email sign-ups). */
    name: () => {
      const s = getSession();
      let m = s && s.user && s.user.user_metadata;
      if (!m) try {
        const part = s && s.access_token && s.access_token.split(".")[1];
        m = part ? JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="))).user_metadata : null;
      } catch (e) { m = null; }
      return String((m && (m.full_name || m.name)) || "");
    },
    email: () => {
      const s = getSession();
      if (s && s.user && s.user.email) return s.user.email;
      try {
        const part = s && s.access_token && s.access_token.split(".")[1];
        if (!part) return "";
        const claims = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
        return String(claims.email || "");
      } catch (e) { return ""; }
    },
    async signIn(email, password) {
      const s = await request("/auth/v1/token?grant_type=password", { method: "POST", body: JSON.stringify({ email, password }) }, false);
      setSession(s); return s;
    },
    async signUp(email, password) {
      const out = await request("/auth/v1/signup", { method: "POST",
        body: JSON.stringify({ email, password, options: { emailRedirectTo: location.href.split("#")[0] } }) }, false);
      if (out && out.access_token) { setSession(out); return { signedIn: true }; }
      return { signedIn: false };  // email confirmation needed
    },
    resetPassword(email) {
      return request("/auth/v1/recover?redirect_to=" + encodeURIComponent(location.href.split("#")[0]),
        { method: "POST", body: JSON.stringify({ email }) }, false);
    },
    /* Google: check the server has it switched on, then go to Google and come back here signed in. */
    async googleSignIn() {
      if (!CONFIG.key) throw new Error("This app is not connected to its server yet.");
      let on = false;
      try { const r = await fetch(CONFIG.url + "/auth/v1/settings", { headers: { apikey: CONFIG.key } }); const j = await r.json(); on = !!(j.external && j.external.google); } catch (e) { throw new Error("No connection. Check the internet and try again."); }
      if (!on) throw new Error("Google sign-in is not switched on yet. Ask the platform owner.");
      location.href = CONFIG.url + "/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=" + encodeURIComponent(location.href.split("#")[0]);
    },
    linkError() {
      const h = new URLSearchParams(location.hash.slice(1));
      const e = h.get("error_description") || h.get("error");
      if (e) history.replaceState(null, "", location.pathname + location.search);
      return e ? plain(e.replace(/\+/g, " ")) : "";
    },
    async updatePassword(password) { return request("/auth/v1/user", { method: "PUT", body: JSON.stringify({ password }) }); },
    /* Email links come back with the session in the address (#access_token=...). */
    takeLinkSession() {
      const h = new URLSearchParams(location.hash.slice(1));
      if (!h.get("access_token")) return null;
      const s = { access_token: h.get("access_token"), refresh_token: h.get("refresh_token"),
        expires_at: Math.floor(Date.now() / 1000) + Number(h.get("expires_in") || 3600), type: h.get("type") };
      history.replaceState(null, "", location.pathname + location.search);
      setSession(s);
      /* Keep who signed in with the session, as a password sign-in does. */
      fetch(CONFIG.url + "/auth/v1/user", { headers: { apikey: CONFIG.key, Authorization: "Bearer " + s.access_token } })
        .then((r) => r.ok ? r.json() : null).then((u) => { if (u && u.id) { const cur = getSession(); if (cur && cur.access_token === s.access_token) setSession(Object.assign(cur, { user: u })); } })
        .catch(() => {});
      return s;
    },
    /* Opening the other app on this device: it starts signed in as the same person. If it already has its own sign-in, that stays. */
    shareSession(app) { const s = getSession(), k = keyOf(app); if (s && !readKey(k)) try { localStorage.setItem(k, JSON.stringify(s)); } catch (e) {} },
    signOut() { const t = getSession(); setBoth(null, t);
      if (t && CONFIG.key) fetch(CONFIG.url + "/auth/v1/logout", { method: "POST", headers: { apikey: CONFIG.key, Authorization: "Bearer " + t.access_token } }).catch(() => {}); },
    rpc(name, args) { return request("/rest/v1/rpc/" + name, { method: "POST", body: JSON.stringify(args || {}) }); },
    /* Proof photos: private bucket. Upload to <driver>/<job>/<file>. */
    async upload(path, blob) {
      const t = await token();
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 45000);
      let r;
      try { r = await fetch(CONFIG.url + "/storage/v1/object/proofs/" + path, { method: "POST", signal: ctrl.signal,
        headers: { apikey: CONFIG.key, Authorization: "Bearer " + t, "Content-Type": blob.type || "image/jpeg" }, body: blob }); }
      catch (e) { throw new Error("The photo did not upload. Check the connection and try again."); }
      finally { clearTimeout(timer); }
      if (!r.ok) throw new Error(r.status >= 500 ? "The photo did not upload. Try again in a moment." : "The photo was not accepted. Dispatch may have changed this job.");
      return path;
    },
    async photoUrl(path) {
      const out = await request("/storage/v1/object/sign/proofs/" + path, { method: "POST", body: JSON.stringify({ expiresIn: 3600 }) });
      return out && out.signedURL ? CONFIG.url + "/storage/v1" + out.signedURL : null;
    },
  };

  /* ---------- small UI helpers shared by the apps ---------- */
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (c) => (c < 0 ? "−" : "") + "$" + (Math.abs(Math.round(c || 0)) / 100).toFixed(2);
  const clock = (t) => t ? new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  const day = (t) => t ? new Date(t).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) : "";
  const minsFrom = (t) => Math.round((new Date(t).getTime() - Date.now()) / 60000);
  const ICONS = {
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
    left: '<path d="M19 12H5M11 6l-6 6 6 6"/>', chev: '<path d="m9 5 7 7-7 7"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', route: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.5"/>',
    chat: '<path d="M4 5h16v11H11l-5 4v-4H4z"/>', pin: '<path d="M12 21s-7-6.3-7-11a7 7 0 0 1 14 0c0 4.7-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    store: '<path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>', car: '<path d="M5 16h14l-1.5-6h-11zM6.5 10 8 6h8l1.5 4M7 19v-3M17 19v-3"/><circle cx="8" cy="16" r="1"/><circle cx="16" cy="16" r="1"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    warn: '<path d="M12 4 2.5 20h19zM12 10v4.5M12 17.4v.1"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    money: '<path d="M3 6h18v12H3z"/><circle cx="12" cy="12" r="2.5"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14"/>',
  };
  const icon = (n, cls) => `<svg class="i ${cls || ""}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`;
  let toastTimer = null;
  function toast(msg) {
    let el = document.getElementById("toast");
    if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add("show"); clearTimeout(toastTimer);
    /* A message belongs to the screen it was said on (Muse #7: an error followed the user to the next page). */
    if (!toast.bound) { toast.bound = true; addEventListener("hashchange", () => el.classList.remove("show")); document.addEventListener("click", (e) => { if (e.target.closest("[data-view]")) el.classList.remove("show"); }, true); }
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }
  function sheet(html, onClose) {
    let root = document.getElementById("sheetRoot");
    if (!root) { root = document.createElement("div"); root.id = "sheetRoot"; document.body.appendChild(root); }
    root.innerHTML = `<div class="sheet-bg" id="sheetBg"><div class="sheet" role="dialog" aria-modal="true">
      <button class="icon-btn x" id="sheetX" type="button" aria-label="Close">${icon("x")}</button>${html}</div></div>`;
    const close = () => { root.innerHTML = ""; if (onClose) onClose(); };
    document.getElementById("sheetBg").addEventListener("click", (e) => { if (e.target.id === "sheetBg") close(); });
    document.getElementById("sheetX").onclick = close;
    return close;
  }
  const closeSheet = () => { const r = document.getElementById("sheetRoot"); if (r) r.innerHTML = ""; };
  const sheetOpen = () => { const r = document.getElementById("sheetRoot"); return !!(r && r.innerHTML); };

  /* Sign-in screen used by all three apps. */
  function authHtml(title, sub, mode, error, notice) {
    /* Google sign-in only (Muse #27): no email and password, no Create account. */
    return `<div class="wrap">${brand()}
      <h1>${esc(title)}</h1>
      <p class="sub">${esc(sub)}</p>
      ${error ? `<div class="note note-err" role="alert">${esc(error)}</div>` : ""}${notice ? `<div class="note note-ok">${esc(notice)}</div>` : ""}
      <button class="btn btn-big btn-block btn-google" id="googleBtn" type="button" style="margin-top:18px"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>Continue with Google</button>
      <p class="hint" style="margin-top:14px">Use the Google account your company added you with.</p></div>`;
  }
  function bindAuth(state, rerender, afterSignIn) {
    document.querySelectorAll("[data-auth-mode]").forEach((b) => b.onclick = () => { state.authMode = b.dataset.authMode; state.error = ""; state.notice = ""; rerender(); });
    const g = document.getElementById("googleBtn");
    if (g) g.onclick = async () => { g.disabled = true; state.error = ""; try { await D.googleSignIn(); } catch (err) { state.error = err.message; g.disabled = false; rerender(); } };
    const f = document.getElementById("authForm"); if (!f) return;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const email = document.getElementById("authEmail").value.trim().toLowerCase();
      const pe = document.getElementById("authPass"); const pass = pe ? pe.value : "";
      state.error = ""; state.notice = "";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { state.error = "Enter your email address."; return rerender(); }
      if (state.authMode !== "reset" && pass.length < 8) { state.error = "Use a password of at least 8 characters."; return rerender(); }
      f.querySelector("button[type=submit]").disabled = true;
      try {
        if (state.authMode === "reset") { await D.resetPassword(email); state.notice = "If that email has an account, a link is on its way."; state.authMode = "signin"; }
        else if (state.authMode === "signup") {
          const r = await D.signUp(email, pass);
          if (!r.signedIn) { state.notice = "Check your email and tap the link to confirm, then sign in."; state.authMode = "signin"; }
          else return afterSignIn();
        } else { await D.signIn(email, pass); return afterSignIn(); }
      } catch (err) { state.error = err.message; }
      rerender();
    };
  }

  /* After a password-reset email link: set a new password. Returns true if it took over the screen. */
  function recoveryScreen(root, done) {
    root.innerHTML = `<div class="wrap">${brand()}
      <h1>Set a new password</h1><form id="pwForm" novalidate>
      <div class="field"><label for="pwNew">New password</label><div class="pw-wrap"><input id="pwNew" type="password" autocomplete="new-password" minlength="8">${eyeBtn("pwNew")}</div></div>
      <div id="pwErr"></div><button class="btn btn-go btn-big btn-block" type="submit" style="margin-top:18px">Save password</button></form></div>`;
    document.getElementById("pwForm").onsubmit = async (e) => {
      e.preventDefault(); const v = document.getElementById("pwNew").value;
      const er = document.getElementById("pwErr");
      if (v.length < 8) { er.innerHTML = `<p class="err">Use at least 8 characters.</p>`; return; }
      try { await D.updatePassword(v); toast("Password saved."); done(); }
      catch (err) { er.innerHTML = `<div class="note note-err">${esc(err.message)}</div>`; }
    };
  }

  /* Maps need WebGL. Some old phones and locked-down computers do not have it. */
  let gl = null;
  const canMap = () => {
    if (gl !== null) return gl;
    try { const c = document.createElement("canvas"); gl = !!(global.maplibregl && (c.getContext("webgl2") || c.getContext("webgl"))); }
    catch (e) { gl = false; }
    return gl;
  };

  global.Delivery = D;
  /* Show / hide password: an eye button inside every password field. */
  function eyeBtn(id) {
    return `<button class="pw-eye" type="button" data-show-pw="${id}" aria-label="Show password" aria-pressed="false"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-show-pw]"); if (!b) return;
    const el = document.getElementById(b.dataset.showPw); if (!el) return;
    const show = el.type === "password"; el.type = show ? "text" : "password";
    b.setAttribute("aria-pressed", String(show)); b.setAttribute("aria-label", show ? "Hide password" : "Show password");
    b.classList.toggle("on", show);
  });
  /* "902-555-0100" for any North American number, however it was typed (Muse #32). */
  const phoneTxt = (p) => { const d = String(p || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : String(p || ""); };
  /* "1 driver", "2 drivers" (#32). */
  /* The PlateBy name, and which app this is. */
  const brand = (app) => `<div class="brand"><svg class="brand-logo" viewBox="9 -3 477 136" role="img" aria-label="PlateBy"><path fill="currentColor" fill-rule="evenodd" d="M9.7 100V0H43a36 36 0 0 1 0 72H32.7V100ZM32.7 16A21.5 21.5 0 1 1 32.7 56z"/><path fill="none" stroke="currentColor" stroke-width="3" d="M29.5 28A13.6 13.6 0 1 1 29.5 44"/><path fill="currentColor" d="M83.7 100V-2.8H105.3V100ZM146.9 101.4Q137.4 101.4 129.9 96.7Q122.5 92.1 118.2 84Q113.9 75.9 113.9 65.6Q113.9 55.2 118.2 47.2Q122.5 39.1 129.9 34.4Q137.4 29.8 146.9 29.8Q153.8 29.8 159.4 32.4Q165 35.1 168.5 39.9Q172.1 44.6 172.5 50.7V80.5Q172.1 86.5 168.6 91.3Q165.1 96 159.5 98.7Q153.8 101.4 146.9 101.4ZM151.3 81.9Q158.2 81.9 162.4 77.3Q166.7 72.7 166.7 65.6Q166.7 60.8 164.8 57.1Q162.9 53.4 159.4 51.4Q155.9 49.3 151.4 49.3Q146.9 49.3 143.4 51.4Q139.9 53.4 137.9 57.1Q135.8 60.8 135.8 65.6Q135.8 70.2 137.8 73.9Q139.8 77.6 143.3 79.8Q146.9 81.9 151.3 81.9ZM165.8 100V81.4L169.1 64.7L165.8 48V31.2H187.1V100ZM209.7 100V2.7H231.3V100ZM194.1 49.6V31.2H246.9V49.6ZM287.9 101.6Q276.7 101.6 268 97Q259.3 92.3 254.3 84.1Q249.4 75.9 249.4 65.6Q249.4 55.2 254.3 47.1Q259.1 39 267.5 34.3Q275.9 29.6 286.4 29.6Q296.6 29.6 304.3 34Q312.1 38.4 316.6 46.2Q321.1 54 321.1 64Q321.1 65.9 320.8 67.9Q320.6 70 320.1 72.7L260.7 72.8V57.9L310.9 57.8L301.5 64Q301.4 58.1 299.7 54.2Q298 50.3 294.6 48.2Q291.3 46.2 286.5 46.2Q281.4 46.2 277.6 48.5Q273.9 50.9 271.8 55.1Q269.8 59.4 269.8 65.4Q269.8 71.5 272 75.8Q274.2 80.2 278.2 82.5Q282.2 84.8 287.8 84.8Q292.9 84.8 297 83.1Q301.1 81.3 304.2 77.8L316.1 89.7Q311 95.6 303.8 98.6Q296.6 101.6 287.9 101.6ZM348 100V82.7H371.5Q378 82.7 381.7 78.9Q385.4 75.1 385.4 69.5Q385.4 65.7 383.7 62.8Q382 59.8 379 58.1Q375.9 56.4 371.5 56.4H348V39.5H369.7Q375.2 39.5 378.6 36.8Q382 34 382 28.3Q382 22.8 378.6 20Q375.2 17.3 369.7 17.3H348V0H373.9Q383.6 0 390.3 3.5Q397 7.1 400.6 13Q404.1 19 404.1 26.2Q404.1 35.4 398.1 41.8Q392.2 48.2 380.6 50.6L381.2 43.1Q393.8 45.5 400.6 52.8Q407.5 60.2 407.5 71Q407.5 79.2 403.5 85.8Q399.4 92.3 391.9 96.2Q384.3 100 373.6 100ZM331 100V0H353V100ZM438.6 100.3 410.2 31.2H433.6L451.6 86H443L461.4 31.2H484.8L455.3 100.3ZM420.9 129 441.6 84.4 455.3 100.3 443.1 129Z"/></svg><span class="brand-app">${esc(app || { driver: "Driver", dispatch: "Dispatch", admin: "Admin" }[(document.querySelector("script[data-app]") || { dataset: {} }).dataset.app] || "Delivery")}</span></div>`;
  const plural = (n, one, many) => `${n} ${Number(n) === 1 ? one : (many || one + "s")}`;
  /* A delivery company's own colour: background, the text on it, its name, and a lighter one for route lines on the night map. The database allows only these names.
     No red (it means "act now"). Anything unknown, or a server without colours, is yellow. */
  const COLOURS = { yellow: ["#f4a51c", "#2a1408", "Yellow", "#f4a51c"], orange: ["#f2711c", "#2a1408", "Orange", "#ff8b3d"], pink: ["#cf2f74", "#ffffff", "Pink", "#f56fa6"], purple: ["#6d3fe0", "#ffffff", "Purple", "#a78bff"],
    blue: ["#1c64e0", "#ffffff", "Blue", "#62a0ff"], teal: ["#0b7a80", "#ffffff", "Teal", "#35c0c6"], green: ["#187a3c", "#ffffff", "Green", "#46c479"], brown: ["#86562a", "#ffffff", "Brown", "#d39a5f"] };
  const colourOf = (k) => COLOURS[k] || COLOURS.yellow;
  const coBadge = (name, k, cls) => { const c = colourOf(k); return `<span class="cob ${cls || ""}" style="background:${c[0]};color:${c[1]}" aria-hidden="true">${esc((String(name || "").trim()[0] || "?").toUpperCase())}</span>`; };
  /* Everything that is yellow by default follows the company: buttons, tips, pale labels, the customer's chat. The last colour is remembered
     on this device under `key`, so the app opens in it and never flashes yellow; pass no colour (undefined) to use that one. */
  const mixHex = (a, b, n) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * n + parseInt(b.slice(i, i + 2), 16) * (1 - n)).toString(16).padStart(2, "0")).join("");
  let themed = "";
  function themeCo(k, key) {
    try { if (k === undefined) k = localStorage.getItem(key); else localStorage.setItem(key, k); } catch (e) {}
    if (!COLOURS[k]) k = "yellow"; if (themed === k) return false; themed = k;
    const c = COLOURS[k], dk = matchMedia("(prefers-color-scheme: dark)").matches, gr = k === "green" || k === "teal", set = (n, v) => document.documentElement.style.setProperty(n, v);
    /* green already means "good" and "free", so a green or teal company gets grey tips, a dark "You" and a slate dispatch chat */
    const wash = k === "yellow" ? (dk ? ["#3a2d10", "#ffd27a"] : ["#fff1d1", "#6b4700"]) : gr ? (dk ? ["#2b3341", "#d3d9e3"] : ["#e2e6ec", "#3a4353"]) : dk ? [mixHex(c[0], "#171411", .28), mixHex(c[3], "#ffffff", .55)] : [mixHex(c[0], "#ffffff", .14), mixHex(c[0], "#000000", .7)];
    [["--co", c[0]], ["--onco", c[1]], ["--amber", c[0]], ["--on-amber", c[1]], ["--onamber", c[1]], ["--wash", wash[0]], ["--washt", wash[1]], ["--amber-wash", wash[0]], ["--amber-text", wash[1]], ["--me", gr ? "#1c1510" : c[0]], ["--disp", gr ? "#4a5568" : "#0e6b41"]].forEach(([n, v]) => set(n, v));
    return true;
  }
  global.DUI = { themeCo, COLOURS, colourOf, coBadge, ICONS, esc, money, clock, day, minsFrom, icon, toast, sheet, closeSheet, sheetOpen, authHtml, bindAuth, recoveryScreen, canMap, phoneTxt, plural, brand };
})(window);
