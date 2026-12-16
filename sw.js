// Makes the app work without internet.

"use strict";

// Service worker: keeps a copy of the app on your device, so it works offline.
// It never touches your progress or your own words.
//  - App files: newest version from the internet, saved copy if that fails.
//  - Recordings: saved copy right away, refreshed in the background.

const CACHE = "pronounce-it-v1";
const NETWORK_TIMEOUT_MS = 3000;

const APP_FILES = [
  "./",
  "index.html",
  "style.css",
  "srs.js",
  "app.js",
  "words.js",
  "manifest.webmanifest",
  "data/pl.json",
  "audio/pl/credits.json",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

// First visit: save the app and every recording named in the word list.
async function saveEverything() {
  const cache = await caches.open(CACHE);
  const fresh = (url) => new Request(url, { cache: "no-cache" });
  await cache.addAll(APP_FILES.map(fresh));
  const words = await (await cache.match("data/pl.json")).json();
  await cache.addAll(words.cards.filter((c) => c.audio).map((c) => fresh(c.audio)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(saveEverything().then(() => self.skipWaiting()));
});

// Remove old copies of this app (other apps on the same address are left alone).
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((n) => n.startsWith("pronounce-it-") && n !== CACHE).map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

async function download(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (response.status === 200) {
    const cache = await caches.open(CACHE);
    await cache.put(url, response.clone());
  }
  return response;
}

async function saved(url) {
  const cache = await caches.open(CACHE);
  return cache.match(url, { ignoreSearch: true });
}

async function networkFirst(url) {
  const network = download(url);
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS));
  try {
    const response = await Promise.race([network, timeout]);
    if (response && response.ok) return response;
  } catch (error) {
    // offline: fall through to the saved copy
  }
  return (await saved(url)) || network;
}

// iPhones ask for sound in pieces ("Range" requests), so cut the piece
// out of the saved file ourselves.
async function slice(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || response.status !== 200 || (!match[1] && !match[2])) return response;
  const data = await response.arrayBuffer();
  const size = data.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": response.headers.get("Content-Type") || "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
    },
  });
}

async function recording(event) {
  const url = event.request.url;
  let response = await saved(url);
  if (response) event.waitUntil(download(url).catch(() => {}));
  else response = await download(url);
  const range = event.request.headers.get("range");
  return range ? slice(response, range) : response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only this app's own files. Your recordings ("blob:") and other sites pass through.
  if (request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith(url.pathname.endsWith(".mp3") ? recording(event) : networkFirst(request.url));
});
