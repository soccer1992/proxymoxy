import {dynamicWrap} from "../wrap.js";
import {__PROXY_URL__} from "./constants.js";
import {returnOnSuccess} from "./shared.js";

const WKDAY_RE = /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*$/i;
const EXPIRES_TAIL_RE = /(?:^|;)\s*expires\s*=\s*[^;]*$/i;

export function splitCookieString(cookieString, delimiter = ";") {
    if (typeof cookieString !== "string" || !cookieString) return [];

    const parts = [];
    let start = 0;
    let inQuotes = false;

    for (let i = 0; i < cookieString.length; i++) {
        const ch = cookieString[i];
        if (ch === '"') {
            inQuotes = !inQuotes;
            continue;
        }

        if (ch === delimiter && !inQuotes) {
            // When splitting a joined Set-Cookie string on ",", do not split inside
            // "Expires=Wed, 23 Dec 2026 18:39:00 GMT".
            if (delimiter === ",") {
                const segment = cookieString.slice(start, i);
                if (EXPIRES_TAIL_RE.test(segment) && WKDAY_RE.test(segment)) {
                    const nextSemi = cookieString.indexOf(";", i + 1);
                    if (nextSemi === -1) {
                        i = cookieString.length - 1;
                    } else {
                        i = nextSemi - 1;
                    }
                    continue;
                }
            }

            parts.push(cookieString.slice(start, i));
            start = i + 1;
        }
    }

    parts.push(cookieString.slice(start));
    return parts;
}

function normalizePath(rawPath) {
    if (!rawPath || typeof rawPath !== "string") return "/";
    const clean = rawPath.split(/[?#]/, 1)[0].trim();
    if (!clean) return "/";
    return clean.startsWith("/") ? clean : `/${clean}`;
}

function pathMatches(requestPath, cookiePath) {
    const req = normalizePath(requestPath);
    const path = normalizePath(cookiePath);
    if (req === path) return true;
    if (path.endsWith("/")) return req.startsWith(path);
    return req.startsWith(`${path}/`);
}

function domainMatches(requestHost, cookieDomain) {
    const host = (requestHost || "").toLowerCase().replace(/\.$/, "");
    if (!cookieDomain) return true;
    const domain = cookieDomain.toLowerCase().replace(/^\.+/, "").replace(/\.$/, "");
    if (!domain) return true;
    return host === domain || host.endsWith(`.${domain}`);
}

function isExpired(expiresAttr, maxAgeAttr, nowMs) {
    if (maxAgeAttr !== null && maxAgeAttr !== "") {
        const seconds = Number(maxAgeAttr);
        if (Number.isFinite(seconds) && seconds <= 0) return true;
    }
    if (expiresAttr) {
        const expMs = Date.parse(expiresAttr);
        if (!Number.isNaN(expMs) && expMs <= nowMs) return true;
    }
    return false;
}

export async function writeCookieData(unwrapped, db, newCookieData) {
    const tx = db.transaction("siteData", "readwrite");
    const store = tx.objectStore("siteData");

    const existingRaw = await returnOnSuccess(store.get(unwrapped.hostname));
    const existing =
        existingRaw?.target?.result ??
        existingRaw?.result ??
        existingRaw ??
        { cookies: "" };

    const nextRecord =
        typeof newCookieData === "string"
            ? { ...existing, cookies: newCookieData }
            : { ...existing, ...newCookieData };

    const nowMs = Date.now();

    if (typeof nextRecord.cookies === "string") {
        const bestByName = new Map(); // name -> { rawCookie, expired }

        for (const rawCookie of safeSplitCookies(nextRecord.cookies)) {
            const parts = splitCookieString(rawCookie, ";")
                .map((p) => p.trim())
                .filter(Boolean);

            if (!parts.length) continue;

            const eq = parts[0].indexOf("=");
            if (eq <= 0) continue;

            const name = parts[0].slice(0, eq).trim();

            let expires = null;
            let maxAge = null;

            for (const attr of parts.slice(1)) {
                const i = attr.indexOf("=");
                const key = (i === -1 ? attr : attr.slice(0, i)).trim().toLowerCase();
                const val = i === -1 ? "" : attr.slice(i + 1).trim();

                if (key === "expires") expires = val;
                else if (key === "max-age") maxAge = val;
            }

            bestByName.set(name, { rawCookie, expired: isExpired(expires, maxAge, nowMs) });
        }

        nextRecord.cookies = [...bestByName.values()]
            .filter(({ expired }) => !expired)
            .map(({ rawCookie }) => rawCookie)
            .join(", ");
    }

    await returnOnSuccess(store.put(nextRecord, unwrapped.hostname));
    return nextRecord;
}
export async function getCookieData(unwrapped, db, acceptHttpOnly = false, nowMs = Date.now()){
    const tx = db.transaction("siteData", "readonly");
    const store = tx.objectStore("siteData");
    const rawResult = await returnOnSuccess(store.get(unwrapped.hostname));

    const siteInfo =
        rawResult?.target?.result ??
        rawResult?.result ??
        rawResult ??
        { cookies: "" };
    return getCookieDataInfo(unwrapped, acceptHttpOnly, nowMs, siteInfo);
}
function safeSplitCookies(str) {
    if (!str) return [];
    const results = [];
    let current = "";
    let inExpires = false;

    for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (!inExpires && str.slice(i, i + 8).toLowerCase() === "expires=") {
            inExpires = true;
        } else if (inExpires && ch === ";") {
            inExpires = false;
        }

        if (ch === "," && !inExpires) {
            if (current.trim()) results.push(current.trim());
            current = "";
        } else {
            current += ch;
        }
    }
    if (current.trim()) results.push(current.trim());
    return results;
}

export function getCookieDataInfo(unwrapped, acceptHttpOnly = false, nowMs = Date.now(), siteInfo) {
    const cookieString = typeof siteInfo.cookies === "string" ? siteInfo.cookies : "";
    const protocol = (unwrapped.protocol || "").toLowerCase();
    const isHttps = protocol === "https:" || protocol === "https";
    const pathname = normalizePath(unwrapped.pathname);

    const bestByName = new Map();

    for (const rawCookie of safeSplitCookies(cookieString)) {
        const cookie = rawCookie.trim();
        if (!cookie) continue;

        const parts = splitCookieString(cookie, ";")
            .map((p) => p.trim())
            .filter(Boolean);
        if (!parts.length) continue;

        const eq = parts[0].indexOf("=");
        if (eq <= 0) continue;

        const name = parts[0].slice(0, eq).trim();
        let value = parts[0].slice(eq + 1).trim();
        if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
            value = value.slice(1, -1);
        }

        let isHttpOnly = false;
        let isSecure = false;
        let sameSite = "";
        let cookiePath = "/";
        let cookieDomain = "";
        let expires = null;
        let maxAge = null;

        for (const attr of parts.slice(1)) {
            const i = attr.indexOf("=");
            const key = (i === -1 ? attr : attr.slice(0, i)).trim().toLowerCase();
            const val = i === -1 ? "" : attr.slice(i + 1).trim();

            if (key === "httponly") isHttpOnly = true;
            else if (key === "secure") isSecure = true;
            else if (key === "samesite") sameSite = val.toLowerCase();
            else if (key === "path") cookiePath = normalizePath(val);
            else if (key === "domain") cookieDomain = val;
            else if (key === "expires") expires = val;
            else if (key === "max-age") maxAge = val;
        }

        if (isHttpOnly && !acceptHttpOnly) continue;
        if (isSecure && !isHttps) continue;
        if (sameSite === "none" && !isSecure) continue;
        if (!domainMatches(unwrapped.hostname, cookieDomain)) continue;
        if (!pathMatches(pathname, cookiePath)) continue;

        if (name.startsWith("__Host-") && (!isSecure || !isHttps || cookieDomain || cookiePath !== "/")) {
            continue;
        }
        if (name.startsWith("__Secure-") && (!isSecure || !isHttps)) {
            continue;
        }

        const prev = bestByName.get(name);
        if (!prev || cookiePath.length >= prev.pathLength) {
            if (isExpired(expires, maxAge, nowMs)) {
                bestByName.delete(name);
                continue;
            }
            bestByName.set(name, { value, pathLength: cookiePath.length });
        }
    }

    const cookieJSON = {};
    for (const [name, entry] of bestByName.entries()) {
        cookieJSON[name] = entry.value;
    }
    return cookieJSON;
}

export function toSetCookie(raw) {
    if (typeof raw !== "string") return null;

    const parts = splitCookieString(raw.replace(/[\r\n\0]/g, ""), ";")
        .map((s) => s.trim())
        .filter(Boolean);

    if (parts.length === 0) return null;

    const eq = parts[0].indexOf("=");
    if (eq <= 0) return null;

    const name = parts[0].slice(0, eq).trim();
    let value = parts[0].slice(eq + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
        value = value.slice(1, -1);
    }

    const out = [`${name}=${value}`];

    for (const part of parts.slice(1)) {
        const i = part.indexOf("=");
        const key = (i === -1 ? part : part.slice(0, i)).trim().toLowerCase();
        const val = i === -1 ? "" : part.slice(i + 1).trim();

        if (key === "path") out.push(`Path=${normalizePath(val)}`);
        else if (key === "domain" && val) out.push(`Domain=${val.replace(/^\.+/, "").toLowerCase()}`);
        else if (key === "max-age" && /^-?\d+$/.test(val)) out.push(`Max-Age=${val}`);
        else if (key === "expires" && !Number.isNaN(Date.parse(val))) {
            out.push(`Expires=${new Date(val).toUTCString()}`);
        } else if (key === "samesite" && /^(strict|lax|none)$/i.test(val)) {
            out.push(`SameSite=${val[0].toUpperCase() + val.slice(1).toLowerCase()}`);
        } else if (key === "httponly") out.push("HttpOnly");
        else if (key === "secure") out.push("Secure");
        else if (key === "partitioned") out.push("Partitioned");
    }

    return out.join("; ");
}