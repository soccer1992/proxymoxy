const out = document.getElementById("out");
const button = document.getElementById("btn");
if (button && out) {
    button.addEventListener("click", () => {

        out.textContent = "Hello from fakeorigin assets served via Scramjet request hook.";
    });
}
