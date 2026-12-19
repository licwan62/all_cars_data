"use strict";
// Only public icons have an offline fallback. Never handle documents or API calls.
const prefix = "ecs-platform-icons-";
const version = prefix + "v1";
const icons = new Set(["icon-192.png", "icon-512.png", "maskable-512.png"]
  .map(name => new URL("/pwa/" + name, self.location.origin).href));

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== version) await caches.delete(key);
  }
  await self.clients.claim();
})()));

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.destination !== "image" || !icons.has(request.url)) return;
  event.respondWith((async () => {
    let response;
    try {
      response = await fetch(request);
    } catch (error) {
      const hit = await caches.match(request, { cacheName: version });
      if (hit) return hit;
      throw error;
    }
    if (response.status === 200 && !response.redirected &&
        response.headers.get("Content-Type") === "image/png") {
      try {
        const cache = await caches.open(version);
        await cache.put(request, response.clone());
      } catch { /* Storage may be disabled. Keep the network response. */ }
    }
    return response;
  })());
});
