/* Driver app service worker: lets it install to the home screen and open without a connection.
   Always tries the network first, so drivers get the newest version; the saved copy is only a fallback.
   Only this app's own files are saved. Server data, maps and photos are never saved here. */
const CACHE = "driver-shell-v23";
self.addEventListener("install", (e) => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || caches.match("./"))));
});

/* Alerts from the server, also when the phone is locked. The page's own alerts use the same tags, so one replaces the other. */
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => {
    const open = cs.some((c) => c.visibilityState === "visible");
    return self.registration.showNotification(d.title || "Driver", { body: d.body || "", tag: d.tag || "driver", renotify: !open, silent: open, icon: "icon-192.png", badge: "icon-192.png", vibrate: open ? undefined : [350, 150, 350, 150, 350] });
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => { const c = cs.find((x) => x.url.startsWith(self.registration.scope)); return c ? c.focus() : self.clients.openWindow("./"); }));
});
