// The menu, the choices for a dish and the cart. Used at the table and on the website.
import { act, api, extras, h, rupees, toast } from "./common.js";
const id = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
const dialog = (...kids) => { const d = h("dialog", {}, h("button", { class: "x", "aria-label": "Close", onclick: () => d.close() }, "×"), ...kids); d.addEventListener("close", () => d.remove()); d.addEventListener("click", (e) => e.target === d && d.close()); document.body.append(d); d.showModal(); return d; };
const stepper = (get, set) => { const n = h("b", { "aria-live": "polite" }, String(get())), go = (by) => () => { set(Math.min(20, Math.max(1, get() + by))); n.textContent = get(); }; return h("div", { class: "stepper" }, h("button", { "aria-label": "One less", onclick: go(-1) }, "−"), n, h("button", { "aria-label": "One more", onclick: go(1) }, "+")); };

export const makeCart = (key, changed) => {
  let cart = []; try { cart = JSON.parse(sessionStorage.getItem(key)) ?? []; } catch { /* private window */ }
  const save = () => { try { sessionStorage.setItem(key, JSON.stringify(cart)); } catch { /* private window */ } changed(); };
  const same = (a, b) => a.dish === b.dish && a.removed.join() === b.removed.join() && a.added.join() === b.added.join();
  return {
    get items() { return cart; },
    each: (menu, l) => { const d = menu.find((x) => x.id === l.dish); return d ? d.price + l.added.reduce((s, a) => s + (d.toppings.find((t) => t.name === a)?.price ?? 0), 0) : 0; },
    total(menu) { return cart.reduce((s, l) => s + this.each(menu, l) * l.qty, 0); },
    count: (dish) => cart.filter((l) => !dish || l.dish === dish).reduce((s, l) => s + l.qty, 0),
    add(line) { const have = cart.find((l) => same(l, line)); if (have) have.qty = Math.min(20, have.qty + line.qty); else cart.push(line); save(); },
    set(i, qty) { if (qty < 1) cart.splice(i, 1); else cart[i].qty = Math.min(20, qty); save(); },
    clear() { cart = []; save(); },
  };
};
export const menuList = (menu, cart) => [...new Set(menu.map((d) => d.section))].map((s) => h("section", {}, h("h2", {}, s), h("div", { class: "dishes" }, menu.filter((d) => d.section === s).map((d) => {
  const n = cart.count(d.id);
  return h("button", { class: "dish" + (n ? " on" : ""), disabled: d.soldOut, onclick: () => choose(d, cart) }, d.photo && h("img", { src: "/photos/" + d.photo, alt: "", loading: "lazy" }), h("span", {}, h("b", {}, d.name), h("i", {}, d.soldOut ? "Sold out" : rupees(d.price))), !d.soldOut && h("span", { class: "plus" }, n ? String(n) : "+"));
}))));
function choose(d, cart) {
  let qty = 1; const off = new Set(), on = new Set(), price = h("span", {});
  const show = () => (price.textContent = rupees((d.price + d.toppings.filter((t) => on.has(t.name)).reduce((s, t) => s + t.price, 0)) * qty));
  const tick = (name, checked, note, flip) => h("label", { class: "choice" }, h("span", {}, name, note && h("small", {}, note)), h("input", { type: "checkbox", checked, onchange: (e) => { flip(e.target.checked); show(); } }));
  const box = dialog(h("div", { class: "head" }, d.photo && h("img", { src: "/photos/" + d.photo, alt: "" }), h("div", {}, h("h2", {}, d.name), h("i", {}, rupees(d.price)))),
    d.ingredients?.length > 0 && [h("h3", {}, "Ingredients"), d.ingredients.map((x) => tick(x, true, "", (v) => (v ? off.delete(x) : off.add(x))))],
    d.toppings?.length > 0 && [h("h3", {}, "Extra toppings"), d.toppings.map((t) => tick(t.name, false, t.price ? "+ " + rupees(t.price) : "Free", (v) => (v ? on.add(t.name) : on.delete(t.name))))],
    h("div", { class: "row" }, stepper(() => qty, (v) => { qty = v; show(); }), h("button", { class: "main", onclick: () => { cart.add({ dish: d.id, qty, removed: [...off], added: [...on] }); box.close(); } }, "Add ", price)));
  show();
}
/** The last look before ordering. `fields` are extra inputs, `place` sends the order. */
export const review = (menu, cart, fields, place, consentText) => {
  const ref = id(), body = h("div", {}), phoneIn = fields.phone ?? h("input", { type: "tel", autocomplete: "tel", inputmode: "numeric", maxlength: 16, id: "offer-phone" }), ok = h("input", { type: "checkbox" }), note = h("input", { maxlength: 200, id: "note" });
  const draw = () => {
    if (!cart.items.length) return box.close();
    body.replaceChildren(h("ul", { class: "lines" }, cart.items.map((l, i) => h("li", {}, h("span", {}, h("b", {}, menu.find((d) => d.id === l.dish)?.name ?? "Not available"), extras(l) && h("small", {}, extras(l)), h("div", { class: "stepper" }, h("button", { "aria-label": "One less", onclick: () => { cart.set(i, l.qty - 1); draw(); } }, "−"), h("b", {}, String(l.qty)), h("button", { "aria-label": "One more", onclick: () => { cart.set(i, l.qty + 1); draw(); } }, "+"))), h("span", {}, rupees(cart.each(menu, l) * l.qty))))), h("div", { class: "row" }, h("span", {}, "Total"), h("strong", { class: "big" }, rupees(cart.total(menu)))));
  };
  const ownPhone = !fields.phone && h("div", { class: "field", hidden: true }, h("label", { for: "offer-phone" }, "Mobile number"), phoneIn);
  ok.addEventListener("change", () => ownPhone && (ownPhone.hidden = !ok.checked));
  const box = dialog(h("h2", {}, "Your order"), body, fields.nodes, h("div", { class: "field" }, h("label", { for: "note" }, "Note for the kitchen (optional)"), note),
    h("label", { class: "choice" }, h("span", {}, "Send me offers on WhatsApp", h("small", {}, consentText)), ok), ownPhone,
    h("button", { class: "main", onclick: act(async () => { await place({ ref, note: note.value, consent: ok.checked, phone: phoneIn.value, lines: cart.items }); cart.clear(); box.close(); }) }, "Place order"));
  draw();
};
export const field = (label, props) => { const input = h(props.rows ? "textarea" : "input", { id: "f-" + label.replace(/\W/g, ""), ...props }); return [h("div", { class: "field" }, h("label", { for: input.id }, label), input), input]; };
export const bar = (menu, cart, open) => cart.items.length > 0 && h("div", { class: "bar" }, h("button", { class: "main wide", onclick: open }, h("span", {}, `Review order (${cart.count()})`), h("b", {}, rupees(cart.total(menu)))));
export { api, toast };
