// Only for push notifications: no pages and no data are stored, so there is nothing to get stale.

self.addEventListener("push", (event) => {
  const { title, href } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { icon: "/portslash/icons/app-192.png", data: { href } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { origin } = self.location;
  const asked = new URL(event.notification.data.href, origin);
  // Never a page of another site.
  const path = asked.origin === origin ? asked.href.slice(origin.length) : "/dashboard";
  event.waitUntil(open(`${origin}/portslash${path}`));
});

/** The tab that shows this page already, else a new one: what someone typed in another tab stays. */
async function open(href) {
  const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const tab = tabs.find((client) => client.url === href);
  return tab ? tab.focus() : self.clients.openWindow(href);
}
