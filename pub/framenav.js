import {getUnwrapped, proxyWrapUrl} from "../api/common/shared.js";
import {__PROXY_URL__} from "../api/common/constants.js";

function nav(url){
    iframe.src = proxyWrapUrl(url, location.href);
}
let iframe;
let updatedURL = ''

window.addEventListener('sload', ()=>{
    iframe = document.getElementById('frame');
    nav("https://example.com")
    setInterval(() => {
        if (updatedURL !== iframe.contentWindow.location.href){
            updatedURL = iframe.contentWindow.location.href;
            try{
            document.getElementById('url').value = updatedURL.startsWith(__PROXY_URL__)?getUnwrapped(updatedURL):updatedURL;
            } catch {
                document.getElementById('url').value = updatedURL;
            }
        }
    })
})
