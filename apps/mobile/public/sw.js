// 임시 웹앱의 서비스 워커 — 복습 알림을 띄우고, 누르면 앱을 연다 (src/lib/notifications.web.ts, app-opened.web.tsx)
//   화면을 저장해 두지 않는다. 저장하면 새로 배포해도 옛 화면이 남는다
self.addEventListener('push', (event) => {
  // 내용을 못 읽어도 알림은 띄운다. 띄우지 않으면 브라우저가 구독을 끊는다
  let n = {};
  try {
    n = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification(n.title || 'Pullin', { body: n.body || '', icon: '/icon-192.png', data: { copy: n.copy } }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const copy = event.notification.data?.copy || '';
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (!open) return self.clients.openWindow(`/?from=notification&at=${Date.now()}&copy=${encodeURIComponent(copy)}`);
      open.postMessage({ type: 'notification', copy });
      return open.focus();
    })(),
  );
});
