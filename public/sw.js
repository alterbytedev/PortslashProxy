// Only for push notifications: no pages and no data are stored, so there is nothing to get stale.

self.addEventListener("push", (event) => {
  const { title, href } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { icon: "/icons/app-192.png", data: { href } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let url = new URL(event.notification.data.href, self.location.origin);
  // Never a page of another site.
  if (url.origin !== self.location.origin) url = new URL("/dashboard", self.location.origin);
  event.waitUntil(open(url.href));
});

/** The tab that shows this page already, else a new one: what someone typed in another tab stays. */
async function open(href) {
  const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const tab = tabs.find((client) => client.url === href);
  return tab ? tab.focus() : self.clients.openWindow(href);
}
