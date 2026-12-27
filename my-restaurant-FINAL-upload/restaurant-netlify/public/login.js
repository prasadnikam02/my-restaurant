import { $app, act, api, h } from "./common.js";
const pin = h("input", { type: "password", inputmode: "numeric", autocomplete: "current-password", id: "pin", maxlength: 12 });
const go = act(async () => { await api("staff/login", { pin: pin.value }); location.href = "/manager"; });
const button = h("button", { class: "main" , onclick: go }, "Log in"); pin.addEventListener("keydown", (e) => e.key === "Enter" && button.click());
$app.append(h("h1", {}, "Staff login"), h("p", {}, "The PIN is in the window where the system is running."), h("div", { class: "field" }, h("label", { for: "pin" }, "PIN"), pin), button); pin.focus();
