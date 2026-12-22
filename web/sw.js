// Trabajador de avisos de BetMind NBA. Solo hace dos cosas: enseñar el aviso que llega y abrir la página al tocarlo.
// No guarda nada, no intercepta la navegación (no tiene evento fetch) y no habla con nadie.
'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { t: 'BetMind NBA', c: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(String(d.t || 'BetMind NBA').slice(0, 120), {
    body: String(d.c || '').slice(0, 900), tag: String(d.tag || 'betmind-nba').slice(0, 60), renotify: true, silent: !!d.callado,
    icon: 'icono-192.png', badge: 'insignia-96.png', lang: 'es-MX', data: { url: String(d.url || './') },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const base = self.registration.scope;
  let url = base;
  try { const u = new URL((e.notification.data && e.notification.data.url) || './', base); if (u.href.startsWith(base)) url = u.href; } catch (_) {}
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(L => {
    for (const c of L) if (c.url.startsWith(base) && 'focus' in c) { c.postMessage({ ir: new URL(url).hash.slice(1) }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
