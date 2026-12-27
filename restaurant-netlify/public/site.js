import { $app, api, h, toast } from "./common.js";
import { bar, field, makeCart, menuList, review } from "./shop.js";
let s, type; const cart = makeCart("cart web", () => s && draw());
const order = () => {
  const [n, name] = field("Your name", { maxlength: 60, autocomplete: "name" }), [p, phone] = field("Mobile number", { type: "tel", inputmode: "numeric", maxlength: 16, autocomplete: "tel" }), [a, address] = field("Full address", { rows: 3, maxlength: 250, autocomplete: "street-address" });
  review(s.menu, cart, { phone, nodes: [n, p, type === "delivery" && a] }, async (o) => { const r = await api("order", { ...o, type, name: name.value, address: address.value }); setTimeout(() => (location.href = "/o/" + r.track), 50); }, "Only if you want. You can stop any time: call the restaurant.");
};
function draw() {
  const kinds = [s.takeaway && ["takeaway", "Takeaway"], s.delivery && ["delivery", "Delivery"]].filter(Boolean); type ??= kinds[0]?.[0];
  $app.replaceChildren(h("header", {}, h("span", {}, s.restaurant)), h("h1", {}, "Order from home."), kinds.length ? h("div", { class: "switch" }, kinds.map(([k, t]) => h("button", { class: k === type ? "on" : "", "aria-pressed": String(k === type), onclick: () => { type = k; draw(); } }, t))) : h("p", {}, "We are not taking online orders right now."), ...menuList(s.menu, cart), (kinds.length && bar(s.menu, cart, order)) || "");
}
try { s = await api("shop"); draw(); } catch (e) { toast(e.message, true); }
