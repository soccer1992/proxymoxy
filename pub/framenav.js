
import {getUnwrapped, proxyWrapUrl} from "../api/common/shared.js";
import {__PROXY_URL__, workerURL} from "../api/common/constants.js";


function nav(url){
    iframe.src = proxyWrapUrl(url, location.href);
}
window.nav = nav;
let iframe;
let updatedURL = ''




let originalHTML = document.body.innerHTML;
document.body.innerHTML = "<h1>Waiting for service worker</h1>"
if (!window.isSecureContext) {
    document.body.innerHTML = `
   <div style="color: red; display: flex; align-items: baseline">
     <h1>WARNING!</h1>
     <p>PROXY IS NOT ON SECURE CONTEXT</p>
   </div>
 `;
} else if (navigator.serviceWorker) {
    addEventListener('load', async () => {
        try {
            const registration = await navigator.serviceWorker.register(workerURL, {
                //type: 'module',
                scope: '/'
            });
            await registration.update();
            document.body.innerHTML = originalHTML
            iframe = document.getElementById('frame');
            nav("https://example.com")
            setInterval(() => {
                try {
                    if (updatedURL !== iframe.contentWindow.location.href) {
                        updatedURL = iframe.contentWindow.location.href;
                        try {
                            document.getElementById('url').value = updatedURL.startsWith(__PROXY_URL__) ? getUnwrapped(updatedURL) : updatedURL;
                        } catch {
                            document.getElementById('url').value = updatedURL;
                        }
                    }
                } catch {}
            })
        } catch (err) {
            document.body.innerHTML = "Service worker failed to load<br><p style='color: red'>" + err.toString().replaceAll('\n','<br>') + "</p"

        }
    });
} else {
    document.body.innerHTML = "The proxy requires serviceworker support to function"
}






