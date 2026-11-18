// Minimal service worker: caches the app shell so the installed app opens fast
// and shows the interface without a connection. Data (/api/*) is never cached.
const CACHE = "plantes-shell-v1";
const SHELL = ["/", "/alumne/", "/styles.css", "/i18n.js", "/js/core.js", "/js/alumne.js", "/js/geo.js", "/js/images.js", "/assets/apple-touch-icon.png"];

self.addEventListener("install", (event) => {
	event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => self.clients.claim()),
	);
});

self.addEventListener("fetch", (event) => {
	const req = event.request;
	const url = new URL(req.url);
	if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
	// Network first so updates show up; fall back to the cache when offline.
	event.respondWith(
		fetch(req)
			.then((res) => {
				if (res.ok) {
					const copy = res.clone();
					caches.open(CACHE).then((c) => c.put(req, copy));
				}
				return res;
			})
			.catch(() => caches.match(req).then((hit) => hit ?? caches.match("/alumne/"))),
	);
});
