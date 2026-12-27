import { act, api, extras, h } from "./common.js";
import { place, staffPage } from "./staff.js";
const NEXT = { new: ["accepted", "Accept"], accepted: ["preparing", "Start preparing"], preparing: ["ready", "Ready"], ready: ["served", "Served"] };
const since = (t) => { const m = Math.floor((Date.now() - new Date(t)) / 6e4); return m < 1 ? "just now" : `${m} min`; };
const card = (o) => h("article", { class: "card ticket " + o.status }, h("div", { class: "row" }, h("strong", { class: "number" }, `#${o.number}`), h("span", { class: "tag" }, since(o.placedAt))), h("p", {}, place(o)), h("ul", { class: "cook" }, o.lines.map((l) => h("li", {}, h("b", {}, `${l.qty} × ${l.name}`), extras(l) && h("small", {}, extras(l))))), o.note && h("p", { class: "note" }, o.note),
  h("button", { class: "main", onclick: act(() => api(`staff/order/${o.id}`, { status: NEXT[o.status][0] })) }, o.status === "ready" && o.type !== "table" ? "Handed over" : NEXT[o.status][1]));
staffPage("Kitchen", (s) => h("div", { class: "columns" }, [["New", ["new"]], ["Cooking", ["accepted", "preparing"]], ["Ready", ["ready"]]].map(([t, list]) => { const mine = s.open.filter((o) => list.includes(o.status)); return h("section", {}, h("h2", {}, t, h("i", {}, String(mine.length))), mine.map(card), !mine.length && h("p", { class: "quiet" }, "Nothing here")); })));
