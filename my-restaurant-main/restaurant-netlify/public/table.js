import { $app, act, api, h, lines, live, payBox, rupees, steps, toast } from "./common.js";
import { bar, makeCart, menuList, review } from "./shop.js";
const key = location.pathname.split("/")[2], base = "table/" + encodeURIComponent(key);
let s, cart, tab = "menu", visit;
const send = (path, body) => api(`${base}/${path}`, { visit, ...body });
const go = (t) => { tab = t; draw(); scrollTo(0, 0); };
const order = () => review(s.menu, cart, { nodes: [] }, async (o) => { const r = await send("order", o); await load(); go("orders"); toast(`Order #${r.number} is in the kitchen`); }, "Only if you want. You can stop any time: tell the staff.");
function draw() {
  const open = s.orders.filter((o) => !["served", "cancelled"].includes(o.status)).length, claimed = s.orders.find((o) => !o.paid && o.claimed);
  $app.replaceChildren(
    h("header", {}, h("span", {}, s.restaurant), h("b", { class: "tag" }, `Table ${s.table}`)),
    tab === "menu" ? h("div", {}, h("h1", {}, "Our menu"), menuList(s.menu, cart)) :
      h("div", {}, h("h1", {}, "My orders"), !s.orders.length && h("p", {}, "Nothing ordered yet."),
        [...s.orders].reverse().map((o) => h("section", { class: "card" }, h("div", { class: "row" }, h("strong", { class: "number" }, `#${o.number}`), h("span", {}, rupees(o.total))), o.status === "served" ? h("p", { class: "tag ok" }, "Served") : steps(o), lines(o))),
        s.orders.length > 0 && payBox({ ...s.bill }, claimed && claimed.claimed, async (how) => { await send("pay", { how }); await load(); })),
    tab === "menu" && bar(s.menu, cart, order) || "",
    h("nav", {}, h("button", { class: tab === "menu" ? "on" : "", onclick: () => go("menu") }, "Menu"), h("button", { class: tab === "orders" ? "on" : "", onclick: () => go("orders") }, "My orders", open > 0 && h("i", {}, String(open))),
      h("button", { class: s.calling ? "called" : "", onclick: act(async () => { if (s.calling) return toast("The staff already know. Somebody is coming."); await send("call", {}); await load(); toast("Staff notified"); }) }, s.calling ? "Waiter is coming" : "Call waiter")));
}
async function load() {
  try { s = await api(base); } catch (e) { if (e.code === 404) return $app.replaceChildren(h("h1", {}, "Please ask the staff"), h("p", {}, e.message)); throw e; }
  if (visit && visit !== s.visit) { $app.replaceChildren(h("h1", {}, "Thank you!"), h("p", {}, "This table is closed. To order again, scan the QR code on the table.")); return; }
  visit ??= s.visit; cart ??= makeCart("cart " + visit, () => s && draw());
  draw();
}
live(load);
