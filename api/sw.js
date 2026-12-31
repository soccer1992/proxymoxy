import {shouldWrap, __wrap__} from './wrap.js';
import EpoxyClient from "@mercuryworkshop/epoxy-transport";
import {getUnwrapped} from "./common/shared.js";
import {__PROXY_URL__, indexedName} from "./common/constants.js";
import {getCookieData, writeCookieData} from "./common/cookie.js";
self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        await self.skipWaiting();
        console.log('Registered');
    })());
});
function createClient() {
    return new EpoxyClient({
        wisp: "wss://anura.pro",
    });
}

function ensureInit() {
    if (!initPromise) {
        initPromise = (async () => {
            try {
                client = createClient();
                await client.init();
                return client;
            } catch (err) {
                client = null;
                initPromise = null;
                throw err;
            }
        })();
    }
    return initPromise;
}
let initPromise = null;
let client = null;
let proxyDB = indexedDB.open(indexedName, 2);
proxyDB.onupgradeneeded = () => {
    // nothing here lmao.
    if (!proxyDB.result.objectStoreNames.contains("firebaseLocalStorage")) {
        proxyDB.result.createObjectStore("firebaseLocalStorage");
    }
}

self.addEventListener('message', (event) => {
    const {type, info, domain} = event.data;
    if (type !== 'COOKIE_UPDATE') return;

    event.waitUntil((async () => {
        // Do your work here (e.g., write once to IndexedDB / Cache)
        await writeCookieData({hostname: domain}, proxyDB.result, info) // a little bit weird but it should work ngl
        self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
            .then(clients => {
                clients.forEach(client => {
                    client.postMessage({ type, info, domain });
                });
            });
    })());
});

self.addEventListener('fetch', (event) => {
    let urlObj = new URL(event.request.url);
    if (urlObj.origin !== self.location.origin) return; // HOW IS THIS POSSIBLE I DONT EVEN KNOW

    let z=atob("cmVzcG9uZFdpdGg=")
    if (shouldWrap(urlObj)) {
        event[z]((async()=> {
            await ensureInit();
            let unwrapped;
            try {
                unwrapped = getUnwrapped(event.request.url);
            } catch (e){
                return new Response("Page failed to load<br><p style='color: red'>" + e.toString().replaceAll('\n','<br>') + "</p>", {
                    status: 200,
                    headers: {"Content-Type":"text/html"}
                })
            }
            const rewrittenHeaders = new Headers(event.request.headers);
            let cookieJSON = await getCookieData(unwrapped, proxyDB.result, true);
            if (rewrittenHeaders.has("Origin")) {
                rewrittenHeaders.set("Origin", unwrapped.origin);
            }
            if (event.request.referrer) {
                rewrittenHeaders.set("Referer", (event.request.referrer.startsWith(__PROXY_URL__)?getUnwrapped(event.request.referrer):unwrapped).href);
            }
            if (Object.keys(cookieJSON).length !== 0){
                rewrittenHeaders.set("Cookie", Object.entries(cookieJSON).map(a => `${a[0]}=${a[1]}`).join('; '));
            }

            let connectFailed = true;
            let raw;
            let buffer = ["GET", "HEAD"].includes(event.request.method) ? null : await event.request.arrayBuffer();
            while (connectFailed) {
                try {

                    raw = await client.request(
                        unwrapped,
                        event.request.method,
                        buffer?.slice(0) ?? null,
                        [...rewrittenHeaders],
                        event.request.signal
                    );
                    connectFailed = false;
                } catch (e){
                    console.log(e,unwrapped)
                    if (String(e).includes("MuxTaskEnded")) {
                        client = null;
                        initPromise = null;
                        connectFailed = true;
                        await ensureInit();
                    } else {
                        throw e;
                    }
                }
            }
            try {
                return (__wrap__(raw, event.request, proxyDB.result))
            } catch (e){
                return new Response("Page failed to load<br><p style='color: red'>" + e.toString().replaceAll('\n','<br>') + "</p>", {
                    status: 200,
                    headers: {"Content-Type":"text/html"}
                })
            }
        })());
    }
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});