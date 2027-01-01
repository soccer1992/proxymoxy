import {proxyWrapUrl, getUnwrapped, parseMetaRefresh} from '../common/shared.js';
import {wrapJS} from '../common/rewriters.js';
import {__PROXY_URL__, __VARMAINNAME__, supportedElements} from "../common/constants.js";


function run() {
    document.querySelectorAll(`script[${__VARMAINNAME__}-injected]`).forEach(a => a.remove());

    function handleMeta(el) {
        if (el.tagName !== "META") return;
        const httpEquiv = el.getAttribute("http-equiv")?.toLowerCase();
        if (httpEquiv === "content-security-policy") { // bad CSP :<
            el.removeAttribute("http-equiv");
            return;
        }

        if (httpEquiv === "refresh") {
            const content = el.getAttribute("content");
            if (!content) return;
            const parsed = parseMetaRefresh(content);
            if (parsed && parsed.url !== null) {
                const rawUrl = parsed.url === '' ? '.' : parsed.url;
                let resolved;
                try {
                    resolved = new URL(rawUrl, getUnwrapped(location.href));
                } catch {
                    return;
                }
                if (resolved.origin === new URL(__PROXY_URL__).origin) return;
                const rewrittenUrl = proxyWrapUrl(rawUrl, getUnwrapped(location.href));
                el.setAttribute(`${__VARMAINNAME__}-orig-content`, content);
                el.setAttribute('content', `${parsed.delay}; url=${rewrittenUrl}`);
            }
        }
    }

    function wrap(eleName, eleNode) {
        if (eleName === "meta") handleMeta(eleNode);
        let attrType = supportedElements[eleName];
        if (!attrType) return;
        if (!eleNode.getAttribute(attrType)) return;
        let attrOut = new URL(eleNode.getAttribute(attrType),  getUnwrapped(location.href));
        if (attrOut.origin === new URL(__PROXY_URL__).origin) return
        eleNode.setAttribute(__VARMAINNAME__ + '-orig-' + attrType, eleNode.getAttribute(attrType));
        console.log(proxyWrapUrl(eleNode.getAttribute(attrType), getUnwrapped(location.href)))
        eleNode.setAttribute(attrType, proxyWrapUrl(eleNode.getAttribute(attrType), getUnwrapped(location.href)));
    }
    document.querySelectorAll("*").forEach(a => wrap(a.tagName.toLowerCase(), a));

    (function () {
        const observer = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                if (mutation.type === "attributes"){
                    const changedElement = mutation.target;
                    const attrName = mutation.attributeName;

                    if (
                        attrName === "integrity" &&
                        (
                            changedElement.tagName === "SCRIPT" ||
                            (
                                changedElement.tagName === "LINK" &&
                                ["modulepreload", "preload", "stylesheet"].includes(
                                    changedElement.getAttribute("rel")
                                )
                            )
                        )
                    ) {
                        changedElement.removeAttribute("integrity");
                        continue;
                    }

                    const oldValue = mutation.oldValue;
                    const newValue = changedElement.getAttribute(attrName);
                    console.log(changedElement + ' changed attr ' + attrName + ' from ' + oldValue + ' to ' + newValue);
                    if (oldValue !== newValue) wrap(changedElement.nodeName.toLowerCase(), changedElement);
                } else {
                    for (const __node__ of mutation.addedNodes) {
                        // Check newly injected scripts, iframes, etc.
                        if (__node__.nodeType === Node.ELEMENT_NODE) {
                            if (__node__.nodeName.toLowerCase() === "script") {
                                let type = __node__.getAttribute('type');
                                if (__node__.getAttribute('src') == null && (type === 'module' || type === '' || type === 'application/javascript' || type === 'text/javascript')) {
                                    __node__.textContent = wrapJS(__node__.textContent, getUnwrapped(location.href), null, getUnwrapped(location.href));
                                    continue;
                                }
                            }
                            //console.log(__node__, __node__.getAttribute('src'), __node__.getAttribute("href"))
                            // handle element
                            wrap(__node__.nodeName.toLowerCase(), __node__);
                            __node__.querySelectorAll?.("meta, [src], [href]").forEach(child => {
                                wrap(child.nodeName.toLowerCase(), child);
                            });
                        }
                    }
                }
            }
        });

        observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["src", "href", "integrity", "http-equiv", "content"],
            attributeOldValue: true
        });
    })();
}
export {run}