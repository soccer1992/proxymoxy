import {htmlWrap, wrapCSS, wrapJS} from "./common/rewriters.js";
import {getUnwrapped, proxyWrapUrl, returnOnSuccess} from "./common/shared.js";
import {toSetCookie, writeCookieData} from "./common/cookie.js";
import {__PROXY_URL__} from "./common/constants.js";

function shouldWrap(url){
    // expected to have the correct origin, since how else would this service worker be called?
    return url.href.startsWith(__PROXY_URL__) && !(url.pathname.startsWith('/pub/') || url.pathname.startsWith('/api/') || url.pathname==='/favicon.ico' || url.pathname === '/');

}
function dynamicWrap(contentType, resp, reqURL, siteInfo, requestURL){
    if (contentType.includes('text/html') || contentType.includes('javascript') || contentType.includes('text/css')) {

        // TODO: Hook up your Cheerio (HTML) or Babel (JS) parsing here!
        if (contentType.startsWith("text/html")){
            return htmlWrap(resp, reqURL, siteInfo, requestURL);

        } else if (contentType.includes("javascript")){
            return wrapJS(resp, reqURL, siteInfo, requestURL);

        } else if (contentType.startsWith('text/css')){
            return wrapCSS(resp, reqURL, siteInfo, requestURL);
        }
    }
    return null;
}
async function  __wrap__(response_async, __request__, db) {
    let response = await response_async;
    let reqURL;
    reqURL = getUnwrapped(__request__.url);

    const tx = db.transaction("firebaseLocalStorage", "readonly");
    const store = tx.objectStore("firebaseLocalStorage");
    const siteData = await returnOnSuccess(store.get(reqURL.hostname));
    const siteInfo = siteData.target.result || { localStorage: {}, sessionStorage: {}, cookies: "" };

    if (!(response instanceof Response)){ // this means its a WISP call
        let newHeaders = {}
        for (let header of response.headers){
            let key = header[0];
            let value = header[1];
            if (key.toLowerCase() === 'set-cookie'){
                let correctString = toSetCookie(value);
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
                newHeaders['location'] = proxyWrapUrl(locHeader, reqURL);
            }
        }
        response = new Response([101,204,205,304].includes(response.status)?null:response.body, {
            headers: newHeaders,
            status: response.status,
            statusText: response.statusText
        })
    }

    if (response.status === 0) return response;
    if ([101, 204, 205, 304].includes(response.status)) {
        return new Response(null, response);
    }
    const buffer = await response.arrayBuffer();
        let resp = new TextDecoder().decode(buffer);
        let contentType = response.headers.get('content-type') || '';
        let dynamicWrapped = dynamicWrap(contentType, resp, reqURL, siteInfo, reqURL);
        if (dynamicWrapped == null) return new Response(buffer, response); // remake so response.text is no longer read
        return new Response(dynamicWrapped, response);
}
export { shouldWrap, __wrap__, dynamicWrap };