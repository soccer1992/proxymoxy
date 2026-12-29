import { getUnwrapped} from "../common/shared.js";
import { wrapJS } from "../common/rewriters.js";
import {__VARMAINNAME__, indexedName} from "../common/constants.js";
import {getCookieData, getCookieDataInfo, toSetCookie} from "../common/cookie.js";
export function run(evalVar, data){
  Object.defineProperty(Object.prototype, `$${__VARMAINNAME__}$rewrite`, {
    value:(a,b)=>wrapJS(a,b===undefined?getUnwrapped(location.href):b,data, getUnwrapped(location.href)),
    enumerable:!1,
    configurable:!0,
    writable:!1
  });
    const evalProxy = new Proxy(window.eval, {
    apply(target,thisArg, args) {
      args[0] = wrapJS(args[0].toString(), getUnwrapped(location.href), data, getUnwrapped(location.href));
      return Reflect.apply(target, thisArg, args);
    }
  })
      if (!Object.hasOwn(Object.prototype, evalVar)) Object.defineProperty(Object.prototype,evalVar, {
        get() {
            if (this === window){
                return evalProxy;
            } else {
                return Reflect.get(this, 'eval');
            }
        },
        set(newValue){
          return Reflect.set(this, 'eval', newValue);
        },
        enumerable: false,
        configurable: false

    });

    // new Function
    const FunctionProxy = new Proxy(window.Function, {
      construct(target, args, newTarget) {
        const nextArgs = [...args];
        if (nextArgs.length > 0) {
          nextArgs[nextArgs.length - 1] = wrapJS(String(nextArgs[nextArgs.length - 1]), getUnwrapped(location.href), data, getUnwrapped(location.href));
        } else {
          nextArgs.push(''); // bruh.
        }
        const actualNewTarget = newTarget === FunctionProxy ? target : newTarget;
        return Reflect.construct(target, nextArgs, actualNewTarget);
      },

      apply(target, thisArg, args) {
        const nextArgs = [...args];
        if (nextArgs.length > 0) {
          nextArgs[nextArgs.length - 1] = wrapJS(String(nextArgs[nextArgs.length - 1]), getUnwrapped(location.href), data, getUnwrapped(location.href));
        } else {
          nextArgs.push(''); // bruh.
        }
        return Reflect.construct(target, nextArgs);
      }
    });

window.Function = FunctionProxy;
Object.defineProperty(Function.prototype, 'constructor', {
  value: FunctionProxy,
  writable: true,
  configurable: true
});
  let proxyDB = indexedDB.open(indexedName, 1);
  proxyDB.onupgradeneeded = () => {
    // nothing here lmao.
    if (!proxyDB.result.objectStoreNames.contains("siteData")) {
      proxyDB.result.createObjectStore("siteData");
    }
  }
  navigator.serviceWorker.addEventListener('message', event => {
    const { domain, info, type } = event.data;
    if (type === 'COOKIE_UPDATE') {
      if (domain === getUnwrapped(location.href).hostname) {
        data = info
      }
    }
  });
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    enumerable: true,
    get() {
      return Object.entries(getCookieDataInfo(getUnwrapped(location.href), false, Date.now(), data))
          .map(([k, v]) => `${k}=${v}`)
          .join('; ');
    },
    set(value) {
      let rewritten = toSetCookie(value);
      if (!rewritten) return;
      const maxAgeMatch = rewritten.match(/(?:^|;\s*)max-age\s*=\s*(-?\d+)/i);
      if (maxAgeMatch) {
        const expiresDate = new Date(Date.now() + Number(maxAgeMatch[1]) * 1000).toUTCString();
        rewritten = rewritten
            .replace(/;\s*expires\s*=\s*[^;]*/i, "")      // drop any stale Expires
            .replace(maxAgeMatch[0], `; expires=${expiresDate}`); // swap Max-Age for the derived Expires
      }
      data.cookies = data.cookies ? `${data.cookies}, ${rewritten}` : rewritten;
      navigator.serviceWorker.getRegistration().then((reg) => {
        reg?.active?.postMessage({ type: 'COOKIE_UPDATE', domain: getUnwrapped(location.href).hostname, info: data });
      });
    }
  });

}