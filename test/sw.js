self.addEventListener('fetch', event => {

    // SIMPLE PROXY - MODIFY EVERYTHING TO CAUSE CHAOS
    const originalUrl = event.request.url;

    Object.defineProperty(event.request, 'url', {
        get() {
            return btoa(originalUrl);
        },
        configurable: true
    });
s

    console.log('[SW] Fetch:', event.request.url, event);

    // Example: intercept the request
});
self.addEventListener('install', event => {
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(self.clients.claim());
    console.log('fini')
});