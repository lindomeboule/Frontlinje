// Frontlinje's service worker: shows the game server's push notices and opens the match on a click.
// Plain JavaScript without imports; the payload is JSON { text, url }.

/** only a path on this site may be opened: '/x', never '//host' or another scheme */
function safePath(url) {
  return typeof url === 'string' && url.charAt(0) === '/' && url.charAt(1) !== '/' && url.charAt(1) !== '\\' ? url : '/';
}

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', function (event) {
  var data = {};
  try {
    data = (event.data && event.data.json()) || {};
  } catch (e) {
    data = {};
  }
  var text = typeof data.text === 'string' ? data.text : 'Något har hänt i din match.';
  event.waitUntil(
    self.registration.showNotification('Frontlinje', {
      body: text,
      icon: '/icon.svg',
      data: { url: safePath(data.url) },
    }),
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var path = safePath(event.notification.data && event.notification.data.url);
  var target = new URL(path, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
      for (var i = 0; i < windows.length; i++) {
        if (windows[i].url === target && 'focus' in windows[i]) return windows[i].focus();
      }
      return self.clients.openWindow(path);
    }),
  );
});
