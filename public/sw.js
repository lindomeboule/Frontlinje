// Frontlinje's service worker: shows the game server's push notices and opens the match on a click.
// Plain JavaScript without imports; the payload is JSON { text, url }.

/**
 * Only a path on this site may be opened. The link is resolved against this origin and must stay on
 * it; tabs, line breaks and backslashes are refused outright (browsers drop or bend them into '//').
 * Returns the same-origin path with its query, or '/'.
 */
function safePath(url) {
  if (typeof url !== 'string' || url.charAt(0) !== '/' || /[\t\r\n\\]/.test(url)) return '/';
  var u;
  try {
    u = new URL(url, self.location.origin);
  } catch (e) {
    return '/';
  }
  return u.origin === self.location.origin ? u.pathname + u.search : '/';
}

/** origin and path of an address, without query or hash (a match tab carries its key after '#') */
function pageOf(url) {
  try {
    var u = new URL(url);
    return u.origin + u.pathname;
  } catch (e) {
    return '';
  }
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
  var text = typeof data.text === 'string' ? data.text : 'Something has happened in your match.';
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
  var target = pageOf(new URL(path, self.location.origin).href);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
      for (var i = 0; i < windows.length; i++) {
        if (pageOf(windows[i].url) === target && 'focus' in windows[i]) return windows[i].focus();
      }
      return self.clients.openWindow(path);
    }),
  );
});
