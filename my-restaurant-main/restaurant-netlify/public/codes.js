import { $app, api, h, toast } from "./common.js";
try {
  const s = await api("staff/codes");
  const card = (n, title, text, svg) => h("article", {}, h("p", {}, s.restaurant), h("span", { style: "display:block", innerHTML: svg }), h("h2", {}, title), h("p", {}, text));
  $app.append(h("header", { class: "noprint" }, h("a", { href: "/manager" }, "Back"), h("button", { class: "main", onclick: () => print() }, "Print")),
    !s.phones && h("p", { class: "warn noprint" }, "Add your site address in settings.json (publicAddress) so the codes work on phones, then print."), h("p", { class: "noprint" }, `Address in the codes: ${s.address}`),
    h("div", { class: "sheet" }, await Promise.all([...s.tables.map(async (n) => card(n, `Table ${n}`, "Scan to see the menu and order", (await api(`staff/code/${n}`)).svg)), card("site", "Takeaway and delivery", "Scan to order from home", (await api("staff/code/site")).svg)])));
  if (!s.phones) $app.querySelectorAll("article").forEach((a, i) => i < s.tables.length && a.append(h("button", { class: "noprint", onclick: async () => window.open((await api(`staff/table-link/${i + 1}`)).link) }, "Open")));
} catch (e) { if (e.code === 401) location.href = "/staff"; else toast(e.message, true); }
