import * as __CHEERIO__ from 'https://cdn.jsdelivr.net/npm/cheerio@1.2.0/+esm';
import { parse } from 'https://cdn.jsdelivr.net/npm/@babel/parser/+esm';
import { generate } from 'https://cdn.jsdelivr.net/npm/@babel/generator/+esm';
import {encodeb64, parseMetaRefresh, proxyWrapUrl} from "./shared.js";
import {__VARMAINNAME__, supportedElements} from "./constants.js";
import {
    parse as parseCss,
    walk as walkCss,
    generate as generateCss
} from 'https://cdn.jsdelivr.net/npm/css-tree@2.3.1/+esm';
export function htmlWrap(html, fromOrigin, siteInfo, origPath){
    const $ = __CHEERIO__.load(html);

    $(Object.keys(supportedElements).join(', ')).each((i, el) => {
        if (
            el.name === 'script' ||
            (el.name === 'link' &&
                ["modulepreload", "preload", "stylesheet"].includes($(el).attr("rel")))
        ) {
            $(el).removeAttr("integrity");
        }
        if (el.name === 'meta' && $(el).attr("http-equiv")==='content-security-policy'){
            $(el).removeAttr("http-equiv");
        }

        let attrName = supportedElements[el.name]
        if (!attrName)return;
        const href = $(el).attr(attrName);
        if (href){
            $(el).attr(attrName, proxyWrapUrl(href, fromOrigin));
            $(el).attr(`${__VARMAINNAME__}-orig-${attrName}`, href)
        } else{
            let type = $(el).attr('type')
            if (el.name === 'script' && ( type === 'module' || !type || type === 'application/javascript' || type === 'text/javascript') ){
                $(el).attr(`${__VARMAINNAME__}-orig-script`, encodeb64($(el).html()))

                $(el).html(wrapJS($(el).html(), fromOrigin, siteInfo, origPath));
            }
            if (el.name === 'meta' && $(el).attr('http-equiv')==='refresh'){
                const content = $(el).attr('content');
                const parsed = parseMetaRefresh(content);
                if (parsed && parsed.url !== null) {
                    const rawUrl = parsed.url === '' ? '.' : parsed.url;
                    const rewrittenUrl = proxyWrapUrl(rawUrl, fromOrigin);
                    $(el).attr(`${__VARMAINNAME__}-orig-content`, content);
                    $(el).attr('content', `${parsed.delay}; url=${rewrittenUrl}`);

                }
            }
        }

    });
    $('head').prepend($(`<script src="${location.origin}/api/dist/webhook.bundle.js" ${__VARMAINNAME__}-injected="true"></script>`));
    $('head').prepend($(`<script ${__VARMAINNAME__}-injected="true"> window.__${__VARMAINNAME__} = JSON.parse(decodeURIComponent('${encodeURIComponent(JSON.stringify(siteInfo))}'))</script>`));
    return $.html();
}
function walkAST(__node__, visitor, parent = null) {
    if (!__node__ || typeof __node__ !== 'object') return;
    if (visitor[__node__.type]) {
        visitor[__node__.type](__node__, parent);
    }

    for (const key of Object.keys(__node__)) {
        if (key === 'loc' || key === 'start' || key === 'end') continue;

        const child = __node__[key];
        if (Array.isArray(child)) {
            for (const item of child) {
                walkAST(item, visitor, __node__);
            }
        } else if (child && typeof child === 'object') {
            walkAST(child, visitor, __node__);
        }
    }
}
export function wrapJS(js, fromOrigin, siteInfo, origPath) {
    if (typeof js !== 'string') return js;
    let ast;
    try {
        ast = parse(js, {
            sourceType: "unambiguous",
            allowAwaitOutsideFunction: true,
            allowReturnOutsideFunction: true
        });
    } catch (e){
        console.error(e);
        return js;
    }
    const wrapFnName = `$${__VARMAINNAME__}$prop`;

    const rewriteMember = (__node__) => {
        // 1. Skip private fields (e.g., this.#secret)
        if (__node__.property.type === "PrivateName") {
            return;
        }

        // 2. Skip if already wrapped with $...$prop(...)
        if (
            __node__.computed &&
            __node__.property.type === "CallExpression" &&
            __node__.property.callee.type === "Identifier" &&
            __node__.property.callee.name === wrapFnName
        ) {
            return;
        }

        // 3. Build plain Babel AST nodes (no @babel/types import needed)
        const propArg = __node__.computed
            ? __node__.property
            : { type: "StringLiteral", value: __node__.property.name };

        __node__.property = {
            type: "CallExpression",
            callee: { type: "Identifier", name: wrapFnName },
            arguments: [propArg]
        };
        __node__.computed = true;
    };

    walkAST(ast, {
        CallExpression(__node__) {
            if (
                __node__.callee.type === "Identifier" &&
                __node__.callee.name === "eval" &&
                !__node__.optional
            ) {
                // Rewrite eval arguments
                __node__.arguments = __node__.arguments.map((arg) => ({
                    type: "CallExpression",
                    callee: { type: "Identifier", name: `$${__VARMAINNAME__}$rewrite` },
                    arguments: [arg]
                }));
            } else if (
                __node__.callee.type === "MemberExpression" &&
                __node__.callee.property.type === "Identifier" &&
                __node__.callee.property.name === "eval" &&
                !__node__.optional
            ) {
                // Indirect eval (window.eval, globalThis.eval)
                __node__.callee.property.name = `$${__VARMAINNAME__}$eval`;
            }
        },
        MemberExpression: rewriteMember,
        OptionalMemberExpression: rewriteMember,
        ImportDeclaration: (__node__) => {
            try{
                __node__.source.value = proxyWrapUrl(__node__.source.value, fromOrigin.href)
            }catch(e){}
        },
        ImportExpression: (__node__) => {
            try{
                __node__.source = {
                    type: 'CallExpression',
                    callee: { type: 'Identifier', name: `$${__VARMAINNAME__}$url` },
                    arguments: [ __node__.source, {type: "StringLiteral", value: origPath.href} ],
                    optional: false
                }
            }catch(e){}
        },
        Identifier: (__node__, __parent__) => {
            if (__node__.name !== "location") return;
            if (
                __parent__?.type === "ObjectProperty" &&
                __parent__?.key === __node__
            ) return;
            if (
                __parent__?.type === "ObjectMethod" &&
                (__parent__.kind === "get" || __parent__.kind === "set")
            ) return;

            if (
                __parent__?.type === "MethodDefinition" &&
                (__parent__.kind === "get" || __parent__.kind === "set")
            ) return;

            __node__.name = `$${__VARMAINNAME__}$${__node__.name}`;
        },
        MetaProperty: (node, parent) => {
            if (node.meta.name !== "import" || node.property.name !== "meta") return;
            if (
                parent &&
                parent.type === "CallExpression" &&
                parent.callee?.type === "Identifier" &&
                parent.callee.name === `$${__VARMAINNAME__}$meta`
            ) {
                return;
            }
            const original = { ...node };
            node.type = 'CallExpression';
            delete node.meta;
            delete node.property;
            node.callee = { type: 'Identifier', name: `$${__VARMAINNAME__}$meta` };
            node.arguments = [
                original,
                { type: 'StringLiteral', value: origPath.href }
            ];
            node.optional = false;
        }
    });

    return generate(ast).code;
}
export function wrapCSS(css, fromOrigin, siteInfo, origPath){
    const parsed = parseCss(css);
    walkCss(parsed, {
        enter(node){
            if (node.type === 'Url') {
                const raw = node.value.trim();
                if (raw && !/^(blob:|#)/i.test(raw)) {
                    node.value = proxyWrapUrl(raw, fromOrigin.href);
                }
            }

            // 2. Rewrite bare @import "style.css" strings (without url())
            if (node.type === 'Atrule' && node.name.toLowerCase() === 'import' && node.prelude) {
                const firstChild = node.prelude.children.first;
                if (firstChild && firstChild.type === 'String') {
                    const raw = firstChild.value.trim();
                    if (raw && !/^(blob:|#)/i.test(raw)) {
                        firstChild.value = proxyWrapUrl(raw, fromOrigin.href);
                    }
                }
            }
        }
    })
    return generateCss(parsed);
}