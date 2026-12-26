import {htmlWrap, wrapJS} from "./common/rewriters.js";
import {getUnwrapped, proxyWrapUrl, returnOnSuccess} from "./common/shared.js";
import {getCookieData, toSetCookie, writeCookieData} from "./common/cookie.js";

function shouldWrap(url){
    // expected to have the correct origin, since how else would this service worker be called?
    return !(url.pathname.startsWith('/pub/') || url.pathname.startsWith('/api/') || url.pathname==='/favicon.ico' || url.pathname === '/');

}
function dynamicWrap(contentType, resp, reqURL, siteInfo){
    if (contentType.includes('text/html') || contentType.includes('javascript')) {

        // TODO: Hook up your Cheerio (HTML) or Babel (JS) parsing here!
        if (contentType.startsWith("text/html")){
            return htmlWrap(resp, reqURL, siteInfo);

        } else if (contentType.includes("javascript")){
            return wrapJS(resp, reqURL, siteInfo);

        }
    }
    return null;
}
async function  __wrap__(response_async, __request__, db) {
    let response = await response_async;
    let reqURL;
    try {
        reqURL = getUnwrapped(__request__.url);
    } catch {
        return response; // dawg.
    }

    const tx = db.transaction("siteData", "readonly");
    const store = tx.objectStore("siteData");
    const siteData = await returnOnSuccess(store.get(reqURL.hostname));
    const siteInfo = siteData.target.result || { localStorage: {}, sessionStorage: {}, cookies: "" };

    if (!(response instanceof Response)){ // this means its a WISP call
        let newHeaders = {}
        for (let header of response.headers){
            let key = header[0];
            let value = header[1];
            if (key.toLowerCase() === 'set-cookie'){
                let correctString = toSetCookie(value);
                console.log(siteInfo, correctString);
                siteInfo.cookies += ', ' + correctString;
                await writeCookieData(reqURL, db, siteInfo)
            } else {
                newHeaders[key] = value;
            }
        }
        self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
            .then(clients => {
                clients.forEach(client => {
                    client.postMessage({ type: 'COOKIE_UPDATE', info: siteInfo, domain: reqURL.hostname });
                });
            });
        delete newHeaders['content-encoding'];
        delete newHeaders['content-security-policy'];
        delete newHeaders['x-frame-options'];
        if (response.status >= 300 && response.status < 400) {
            const locHeader = newHeaders['location'];
            if (locHeader) {
                newHeaders['location'] = proxyWrapUrl(locHeader, new URL(__request__.url));
            }
        }
        response = new Response(response.body, {
            headers: newHeaders,
            status: response.status,
            statusText: response.statusText
        })
    }

    if (response.status === 0) return response;

    const buffer = await response.arrayBuffer();
        let resp = new TextDecoder().decode(buffer);
        let contentType = response.headers.get('content-type') || '';
        let dynamicWrapped = dynamicWrap(contentType, resp, reqURL, siteInfo);
        if (dynamicWrapped == null) return new Response(buffer, response); // remake so response.text is no longer read
        return new Response(dynamicWrapped, response);
}
export { shouldWrap, __wrap__, dynamicWrap };