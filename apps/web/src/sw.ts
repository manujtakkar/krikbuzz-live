/// <reference lib="webworker" />
import { clientsClaim } from "workbox-core";
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope;

// A new version takes over at once. The app keeps no state in the worker, so this is safe.
void self.skipWaiting();
clientsClaim();

// The app itself works offline. Scores always come from the network, never from this cache.
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html"), { denylist: [/^\/api/, /^\/ws/] }));

self.addEventListener("push", (event) => {
  const { title, body, matchId, path } = event.data?.json() as Record<string, string>;
  event.waitUntil(
    self.registration.showNotification(title!, {
      body,
      // One tag for each match, so a new alert replaces the last one instead of piling up.
      tag: `wicket-${matchId}`,
      renotify: true,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: path,
    } as NotificationOptions),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data as string;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((windows) => {
      const open = windows.find((each) => new URL(each.url).pathname === path);
      return open ? open.focus() : self.clients.openWindow(path);
    }),
  );
});
