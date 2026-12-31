import {proxyWrapUrl, getUnwrapped} from '../common/shared.js';

function run(locationVar, propertyVar, evalVar, urlWrapVar, metaVar){


    let originalWindow = window;
    let originalLocation = location;
    let originalThis = this;

    let locationProxy = {}
    Object.setPrototypeOf(locationProxy, Location.prototype); // since proxying raw location is a pain
    locationProxy.constructor = Location;

    let fakeLocation = getUnwrapped(originalLocation);
    const urlprops = [
        "protocol",
        "hash",
        "host",
        "hostname",
        "href",
        "origin",
        "pathname",
        "port",
        "search",
    ]; // shared between URL and Location
    for (let p of urlprops){
        if (!Object.hasOwn(originalLocation, p)) continue;
        let descriptor = Object.getOwnPropertyDescriptor(originalLocation, p);
        const desc = {
            configurable: false,
            enumerable: true,
        };
        if (descriptor.get){
            desc.get = new Proxy(descriptor.get, {
                apply(){
                    return fakeLocation[p]
                }
            })
        }
        if (descriptor.set){
            desc.set = new Proxy(descriptor.set, {
                apply(target, thisArg, argArray) {
                    if (p === 'hash'){
                        fakeLocation[p] = argArray[0];
                        // special case where you should never modify .href
                        originalLocation[p] = fakeLocation[p]
                    } else if (p === 'href'){
                        let resolved = new URL(String(argArray[0]), fakeLocation.href)
                        fakeLocation.href = resolved.href; // why. why. why. why. why.
                        originalLocation.href = proxyWrapUrl(fakeLocation.href, fakeLocation.origin);
                    } else {
                        fakeLocation[p] = argArray[0];
                        originalLocation.href = proxyWrapUrl(fakeLocation.href, fakeLocation.origin);
                    }
                }
            })
        }
        Object.defineProperty(locationProxy, p, desc);

    }

    locationProxy.toString = new Proxy(originalLocation.toString, {
        apply(){
            return locationProxy.href;
        }
    });
    if (originalLocation.valueOf){
        locationProxy.valueOf = new Proxy(originalLocation.valueOf, {
            apply(){
                return locationProxy;
            }
        });
    }
    if (originalLocation.assign){
        locationProxy.assign = new Proxy(originalLocation.assign, {
            apply(target, that, args){
                 args[0] = proxyWrapUrl(args[0], locationProxy.href);
                 Reflect.apply(target, originalLocation, args)
            }
        });
    }

    if (originalLocation.reload){
        locationProxy.reload = new Proxy(originalLocation.reload, {
            apply(target, that, args){
                Reflect.apply(target, originalLocation, args) // really bro
            }
        });
    }
    if (originalLocation.replace){
        locationProxy.replace = new Proxy(originalLocation.replace, {
            apply(target, that, args){
                args[0] = proxyWrapUrl(args[0], locationProxy.href);
                Reflect.apply(target, originalLocation, args)
            }
        });
    }
    if (!Object.hasOwn(window, urlWrapVar)) Object.defineProperty(window,urlWrapVar, {
        value: function(rawURL, basedURL){
            let url = String(rawURL);
            return proxyWrapUrl(url, basedURL || locationProxy.origin) // i mean might as well
        },
        enumerable: false,
        configurable: false,
        writable: false
    });
    if (!Object.hasOwn(Object.prototype, locationVar)) Object.defineProperty(Object.prototype,locationVar, {
        get() {
            if (this === originalWindow){
                return locationProxy;
            } else {
                return Reflect.get(this, 'location');
            }
        },
        set(newValue){
            if (this === originalWindow){
                // really.
                locationProxy.href = newValue;
            } else {
                return Reflect.set(this, 'location', newValue);
            }
        },
        enumerable: false,
        configurable: false

    });
    if (!Object.hasOwn(window, propertyVar)) {
        Object.defineProperty(window, propertyVar, {
            value: function(arg) {
                switch (arg) {
                    case "location":
                        return locationVar;
                    case "eval":
                        return evalVar;
                    default:
                        return arg;
                }
            },
            writable: false,
            enumerable: true,
            configurable: false
        });
    }
    history.pushState = new Proxy(history.pushState, {
        apply(target, thisArg, args) {
            if (!args[2]) return Reflect.apply(target, thisArg, args);
            args[2] = proxyWrapUrl(args[2].toString(), locationProxy);
            return Reflect.apply(target, thisArg, args);
        }
    })
    history.replaceState = new Proxy(history.replaceState, {
        apply(target, thisArg, args) {
            if (!args[2]) return Reflect.apply(target, thisArg, args);
            args[2] = proxyWrapUrl(args[2].toString(), locationProxy);
            return Reflect.apply(target, thisArg, args);
        }
    })
    let originalFetch = originalWindow.fetch;
    let originalXHROpen = XMLHttpRequest.prototype.open;
    let metaMap = new WeakMap();

    Object.defineProperty(window, metaVar, {
        writable: false,
        enumerable: true,
        configurable: false,
        value: function(meta, url) {
            if (metaMap.has(meta)) return meta;
            meta.url = url;
            metaMap.set(meta, true);
            return meta;
        }
    });

    originalWindow.fetch = new Proxy(originalWindow.fetch, {
        async apply(target, thisArg, args){
            args[0] = proxyWrapUrl(String(args[0]), locationProxy.href);
            return Reflect.apply(target, thisArg, args);
        }
    })
    originalWindow.XMLHttpRequest.prototype.open = new Proxy(originalWindow.XMLHttpRequest.prototype.open, {
        apply(target, thisArg, args){
            args[1] = proxyWrapUrl(args[1], locationProxy.href);
            return Reflect.apply(target, thisArg, args);
        }
    })
}
export {run};