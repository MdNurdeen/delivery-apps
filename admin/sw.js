/* Urgent alerts for the PlateBy admin. Nothing is stored here: the panel always comes fresh from the server. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => e.waitUntil((async () => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  await self.registration.showNotification(String(d.title || "PlateBy").slice(0, 80), { body: String(d.body || "Open the admin panel.").slice(0, 160), tag: String(d.tag || "admin").slice(0, 80), renotify: true, requireInteraction: true, icon: "icon-192.png", badge: "icon-192.png" });
})()));
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil((async () => {
  const mine = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find((c) => c.url.startsWith(self.registration.scope));
  return mine ? mine.focus() : self.clients.openWindow(self.registration.scope); })()); });
