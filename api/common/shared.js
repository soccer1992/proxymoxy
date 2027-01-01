///import { dynamicWrap } from '/api/wrap.js';
import {dynamicWrap} from "../wrap.js";
import {__PROXY_URL__} from "./constants.js";


export function returnOnSuccess(onSuccessReq) {
    return new Promise((resolve, reject) => {
        onSuccessReq.onsuccess = resolve;
        onSuccessReq.onerror = reject;
    });
}

export function proxyWrapUrl(url, fromOrigin){
    if (url.startsWith("data:")){
        let urlData = url.substring(5);
        let readMime = false;
        let mimeType = 'text/plain;charset=US-ASCII';
        if (urlData[0]!==';' && urlData[0]!==','){
            readMime = true;
            // mime type
            mimeType = urlData.split(';base64')[0].split(',')[0];
        }
        let b64encoded = urlData.includes(';base64');
        let restOfData=urlData.substring(urlData.indexOf(",")+1);
        if (b64encoded) restOfData = atob(restOfData);
        let dynamicWrapped = dynamicWrap(mimeType, restOfData, fromOrigin, null, new URL(url));
        if (dynamicWrapped == null) return url;
        return 'data:' + (readMime?mimeType:'') + (b64encoded?';base64':'') + ',' + (b64encoded?btoa(dynamicWrapped):encodeURIComponent(dynamicWrapped));
    }
    if (new URL(__PROXY_URL__).origin===new URL(url,fromOrigin).origin) {
        // its using smth like auto added /'es
        return __PROXY_URL__ + encodeURL(new URL(new URL(url).pathname, fromOrigin).href);
    }
    return __PROXY_URL__ + encodeURL(new URL(url, fromOrigin).href);
    //if (url.startsWith('/')) {
    //    return `${PROXY_URL}${fromOrigin}${url}`;
    //} else {
    //    return `${PROXY_URL}${url}`;
    //}
}
export function getUnwrapped(url){
    try{
        return new URL(
            decodeURL(
                new URL(url).pathname.substring(
                    new URL(__PROXY_URL__).pathname.length
                )
            )
        );
    } catch (e){
        return new URL(url);
    }

}

// yes these were stolen from UV
export function encodeURL(url) {
    return encodeURIComponent(url);
}

export function decodeURL(url) {
    return decodeURIComponent(url)
}
export function encodeb64(str) {
    const bytes = new TextEncoder().encode(str);
    const binString = Array.from(bytes, (byte) => String.fromCodePoint(byte)).join("");
    return btoa(binString);
}

export function decodeb64(base64) {
    const binString = atob(base64);
    const bytes = Uint8Array.from(binString, (m) => m.codePointAt(0));
    return new TextDecoder().decode(bytes);
}
export function parseMetaRefresh(content) {
    if (typeof content !== 'string') return null;

    let i = 0;
    const len = content.length;

    // 1. Skip leading ASCII whitespace
    while (i < len && /[\t\n\f\r ]/.test(content[i])) {
        i++;
    }

    // 2. Read integer digits for the delay
    const timeStart = i;
    while (i < len && content[i] >= '0' && content[i] <= '9') {
        i++;
    }

    // Invalid if no digits were found
    if (i === timeStart) return null;
    const delay = parseInt(content.slice(timeStart, i), 10);

    // 3. Skip characters until the first delimiter (';', ',', or whitespace)
    while (i < len && !/[;,\t\n\f\r ]/.test(content[i])) {
        i++;
    }

    // If we hit the end of the string, it's a self-reload with no URL
    if (i >= len) {
        return { delay, url: null };
    }

    // Skip the delimiter and any whitespace/delimiters immediately following it
    while (i < len && /[;,\t\n\f\r ]/.test(content[i])) {
        i++;
    }

    if (i >= len) {
        return { delay, url: null };
    }

    let url = content.slice(i);

    // 4. Case-insensitively strip leading `url=` (and optional whitespace around it)
    if (/^url\s*=/i.test(url)) {
        url = url.replace(/^url\s*=\s*/i, '');
    }

    // 5. Trim trailing whitespace
    url = url.replace(/[\t\n\f\r ]+$/, '');

    // 6. Strip matching single or double quotes
    if (
        (url.startsWith('"') && url.endsWith('"')) ||
        (url.startsWith("'") && url.endsWith("'"))
    ) {
        url = url.slice(1, -1);
    }

    return { delay, url };
}



