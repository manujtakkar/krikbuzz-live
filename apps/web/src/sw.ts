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
  const { title, body } = event.data?.json() as { title: string; body: string };
  // One tag, so a new alert replaces the last one instead of piling up.
  const options = { body, tag: "wicket", renotify: true, icon: "/icon-192.png", badge: "/icon-192.png" };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window" })
      .then((windows) => (windows[0] ? windows[0].focus() : self.clients.openWindow("/"))),
  );
});
