// Service worker — ใช้แสดงการแจ้งเตือนคำสั่ง และเปิดแอปเมื่อแตะการแจ้งเตือน
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// รองรับ Web Push ในอนาคต (ถ้าตั้งเซิร์ฟเวอร์ส่ง push)
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "📢 คำสั่งจาก กอร.", {
    body: d.body || "", icon: "img/icon-192.png", badge: "img/favicon-32.png",
    tag: d.tag || "cmd", renotify: true, requireInteraction: !!d.urgent, vibrate: d.urgent ? [300, 100, 300, 100, 300] : [200],
    data: { url: "./index.html#msg" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./index.html#msg";
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) { if ("focus" in c) { c.postMessage({ type: "open-msg" }); return c.focus(); } }
    return self.clients.openWindow(url);
  })());
});
