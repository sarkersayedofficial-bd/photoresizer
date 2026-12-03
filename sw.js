const CACHE_NAME = "photo-resizer-v2";

const APP_SHELL = [
    "/",
    "/index.html",
    "/manifest.webmanifest",
    "/photo-resizer-icon.svg"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys
                    .filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            )
        ).then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", event => {
    const request = event.request;

    if (request.method !== "GET") return;

    const url = new URL(request.url);

    // Cache MediaPipe files from trusted sources.
    const isMediaPipeAsset =
        (
            url.hostname === "cdn.jsdelivr.net" &&
            url.pathname.startsWith(
                "/npm/@mediapipe/tasks-vision@0.10.14"
            )
        ) ||
        (
            url.hostname === "storage.googleapis.com" &&
            url.pathname.startsWith(
                "/mediapipe-models/face_detector/blaze_face_short_range/float16/1/"
            )
        );

    if (isMediaPipeAsset) {
        event.respondWith(
            caches.open(CACHE_NAME).then(async cache => {
                const cached = await cache.match(request);

                if (cached) return cached;

                const response = await fetch(request);

                if (response.ok && response.type !== "opaque") {
    try {
        await cache.put(request, response.clone());
    } catch (cacheError) {
        console.warn("MediaPipe cache failed:", cacheError);
    }
                }

                return response;
            })
        );
        return;
    }

    // Only handle remaining requests from this website.
    if (url.origin !== self.location.origin) return;

    // Network-first for pages.
    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request)
                .then(response => {
                    if (response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then(cache =>
                            cache.put(request, copy)
                        );
                    }
                    return response;
                })
                .catch(async () => {
                    return (
                        await caches.match(request) ||
                        await caches.match("/") ||
                        await caches.match("/index.html")
                    );
                })
        );
        return;
    }

    // Cache static files.
    const isStaticFile =
        /\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2?|webmanifest)$/i
        .test(url.pathname);

    if (!isStaticFile) return;

    event.respondWith(
        caches.match(request).then(cached => {
            if (cached) return cached;

            return fetch(request).then(response => {
                if (response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_NAME).then(cache =>
                        cache.put(request, copy)
                    );
                }
                return response;
            });
        })
    );
});
