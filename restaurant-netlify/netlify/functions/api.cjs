// Netlify Function: one entry point for the whole /api/* surface.
// Storage: Postgres (Neon/Supabase) via pg. Menu: menu.json (owner edits in GitHub -> auto redeploy).
const {createHash, randomBytes, randomUUID, timingSafeEqual} = require("node:crypto");
const {readFileSync} = require("node:fs");
const path = require("node:path");
const {qrSvg} = require("./lib/qr.cjs");
const store = require("./lib/store.cjs");

const SETTINGS_JSON = {
  "restaurantName": "Your Restaurant",
  "tables": 12,
  "firstOrderNumber": 107,
  "demoPayments": true,
  "upiId": "",
  "deliveryOpen": true,
  "takeawayOpen": true,
  "publicAddress": "",
  "n8nWebhookUrl": "",
  "daysBetweenOffers": 7
};
const MENU_JSON = [
  { "id": "paneer-tikka", "section": "Starters", "name": "Paneer Tikka", "price": 249, "photo": "paneer-tikka.jpg", "ingredients": ["Onion", "Capsicum"], "toppings": [{ "name": "Mint chutney", "price": 0 }, { "name": "Lemon", "price": 0 }, { "name": "Extra paneer", "price": 60 }] },
  { "id": "fries", "section": "Starters", "name": "Fries", "price": 119, "photo": "fries.jpg", "ingredients": ["Salt"], "toppings": [{ "name": "Peri peri", "price": 20 }, { "name": "Cheese dip", "price": 40 }] },
  { "id": "margherita-pizza", "section": "Mains", "name": "Margherita Pizza", "price": 299, "photo": "margherita-pizza.jpg", "ingredients": ["Basil"], "toppings": [{ "name": "Extra cheese", "price": 60 }, { "name": "Olives", "price": 40 }] },
  { "id": "veg-burger", "section": "Mains", "name": "Veg Burger", "price": 149, "photo": "veg-burger.jpg", "ingredients": ["Onion", "Tomato", "Lettuce"], "toppings": [{ "name": "Cheese slice", "price": 25 }] },
  { "id": "pasta", "section": "Mains", "name": "Pasta", "price": 219, "photo": "pasta.jpg", "ingredients": ["Basil"], "toppings": [{ "name": "Extra cheese", "price": 60 }] },
  { "id": "cold-coffee", "section": "Drinks", "name": "Cold Coffee", "price": 129, "photo": "cold-coffee.jpg", "ingredients": ["Sugar"], "toppings": [{ "name": "Ice cream", "price": 40 }] }
];
const here = path.dirname(__filename);
const up = (n) => path.join(...Array(n).fill(".."));
const rootTry = (...cands) => { for (const c of cands) { try { return readJson(c); } catch {} } throw new Error("data file not found"); };
const readJson = (f) => JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, ""));
const settings = { ...SETTINGS_JSON, ...(process.env.N8N_WEBHOOK_URL ? { n8nWebhookUrl: process.env.N8N_WEBHOOK_URL } : {}) };
const menu = MENU_JSON;
const TABLES = Math.min(200, Math.max(1, Math.floor(Number(settings.tables) || 1)));
const STEPS = ["new", "accepted", "preparing", "ready", "served"];

// ---------- helpers (ported from server.js) ----------
class Stop extends Error { constructor(code, message) { super(message); this.code = code; } }
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
const same = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());
const secret = (n = 12) => randomBytes(n).toString("base64url");
const mobile = (v) => { let d = String(v ?? "").replace(/\D/g, ""); if (d.length === 11 && d[0] === "0") d = d.slice(1); if (d.length === 10) d = `91${d}`; return /^91[6-9]\d{9}$/.test(d) ? d : ""; };
const money = (n) => Math.round(n * 100) / 100;
const csv = (v) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };

const sessions = new Map(), hits = new Map();
const limit = (key, max, minutes) => { const now = Date.now(), list = (hits.get(key) ?? []).filter((t) => now - t < minutes * 6e4); if (list.length >= max) throw new Stop(429, "Too many tries. Please wait a few minutes."); list.push(now); hits.set(key, list); };

function priceLines(input, soldOut) {
  if (!Array.isArray(input) || !input.length || input.length > 40) throw new Stop(400, "Your order is empty.");
  return input.map((l) => {
    const dish = menu.find((d) => d.id === l?.dish);
    if (!dish) throw new Stop(400, "That dish is not on the menu any more. Please reload the page.");
    if (soldOut.includes(dish.id)) throw new Stop(409, `${dish.name} just sold out. Please remove it.`);
    const qty = Number(l.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw new Stop(400, "Please choose between 1 and 20 of a dish.");
    const pick = (list, all) => [...new Set(Array.isArray(list) ? list : [])].filter((x) => all.includes(x));
    const removed = pick(l.removed, dish.ingredients ?? []), added = pick(l.added, (dish.toppings ?? []).map((t) => t.name));
    const each = money(dish.price + added.reduce((s, a) => s + dish.toppings.find((t) => t.name === a).price, 0));
    return { dish: dish.id, name: dish.name, qty, removed, added, each, sum: money(each * qty) };
  });
}
const view = (o) => ({ number: o.number, track: o.track, type: o.type, table: o.table, lines: o.lines, total: o.total, note: o.note, status: o.status, paid: o.paid, claimed: o.claimed || "", placedAt: o.placedAt });
const live = (o) => o.status !== "cancelled";
const bill = (orders) => ({ total: money(orders.filter(live).reduce((s, o) => s + o.total, 0)), due: money(orders.filter((o) => live(o) && !o.paid).reduce((s, o) => s + o.total, 0)) });
const upiLink = (amount, note) => (settings.upiId ? `upi://pay?${new URLSearchParams({ pa: settings.upiId, pn: settings.restaurantName, am: amount.toFixed(2), cu: "INR", tn: note }).toString().replaceAll("+", "%20")}` : "");
const payInfo = (due, note) => ({ due, demo: !!settings.demoPayments && !settings.upiId, upi: due ? upiLink(due, note) : "" });
function markPaid(orders, how) { for (const o of orders) if (live(o) && !o.paid) { o.paid = how; o.paidAt = new Date().toISOString(); delete o.claimed; } }
function customerPays(orders, how) {
  const open = orders.filter((o) => live(o) && !o.paid);
  if (!open.length) throw new Stop(409, "This bill is already paid.");
  if (how === "demo" && payInfo(0).demo) return markPaid(open, "demo");
  if (how === "upi" && settings.upiId) { for (const o of open) o.claimed = "upi"; return; }
  if (how === "counter") { for (const o of open) o.claimed = "counter"; return; }
  throw new Stop(400, "This way to pay is not switched on.");
}
const shop = (soldOut) => ({ restaurant: settings.restaurantName, takeaway: !!settings.takeawayOpen, delivery: !!settings.deliveryOpen, menu: menu.map((d) => ({ ...d, soldOut: soldOut.includes(d.id) })) });
const tableOf = (tables, n) => (/^\d+$/.test(n ?? "") && Number(n) <= TABLES ? tables[Number(n)] : undefined);
const address = () => String(settings.publicAddress || process.env.URL || "").replace(/\/+$/, "");

const handler = async (event) => {
  const method = event.httpMethod, post = method === "POST";
  const url = new URL(event.rawUrl || `http://x${event.path}`), p = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const ip = event.headers["client-ip"] || event.headers["x-forwarded-for"] || "x";
  const jsonResp = (code, body, extra = {}) => ({ statusCode: code, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra }, body: JSON.stringify(body) });

  let meta, dirtyMeta = false;
  const dirtyOrders = new Map();
  const out = async (code, body, extra = {}) => {
    for (const o of dirtyOrders.values()) await (o._call ? store.saveCall(o) : o._new ? store.insertOrder(o) : store.saveOrder(o));
    if (dirtyMeta) await store.setMeta(meta);
    return jsonResp(code, body, extra);
  };

  try {
    await store.initDb();
    meta = await store.getMeta();
    meta.tables ??= {};
    for (let n = 1; n <= TABLES; n++) meta.tables[n] ??= { key: secret(), visit: randomUUID() };
    const tables = meta.tables;
    const soldOut = await store.getSoldOut();
    const orders = await store.allOrders();

    const cookie = /(?:^|;\s*)staff=([\w-]+)/.exec(event.headers.cookie ?? "")?.[1];
    const isStaff = (sessions.get(cookie) ?? 0) > Date.now();

    let body = {};
    if (post) {
      if (!String(event.headers["content-type"] || "").startsWith("application/json")) throw new Stop(415, "Wrong format.");
      try { body = JSON.parse(event.body || "{}"); } catch { throw new Stop(400, "Wrong format."); }
      if (event.headers.origin && event.headers.origin.replace(/^https?:\/\//, "") !== (event.headers.host || "")) throw new Stop(403, "Not allowed from another site.");
    }

    if (p[1] === "events") return jsonResp(204, {}); // SSE impossible on serverless; pages poll instead
    if (p[1] === "shop") return jsonResp(200, shop(soldOut));

    if (p[1] === "table") {
      const n = Object.keys(tables).find((k) => tables[k].key === p[2]);
      if (!n) throw new Stop(404, "This QR code is not in use. Please ask the staff.");
      const t = tables[n], mine = orders.filter((o) => o.visit === t.visit);
      if (!post) {
        const b = bill(mine);
        return jsonResp(200, { ...shop(soldOut), table: Number(n), visit: t.visit, orders: mine.map(view), bill: { ...b, ...payInfo(b.due, `Table ${n}`) }, calling: orders.some((o) => o._call && o.callTable === Number(n) && !o.callDone) });
      }
      if (body.visit !== t.visit) throw new Stop(409, "This table was closed. Please scan the QR code again.");
      if (p[3] === "order") { limit(`order ${n}`, 15, 10); dirtyMeta = true; return out(201, view(createOrder(body, { type: "table", table: Number(n), visit: t.visit }))); }
      if (p[3] === "call") { limit(`call ${n}`, 10, 10); if (!orders.some((o) => o._call && o.callTable === Number(n) && !o.callDone)) { orders.push({ _call: true, _new: true, id: randomUUID(), callTable: Number(n), at: new Date().toISOString() }); } return out(200, { ok: true }); }
      if (p[3] === "pay") { customerPays(mine, body.how); for (const o of mine) dirtyOrders.set(o.id, o); return out(200, { ok: true }); }
    }

    if (p[1] === "order" && post) {
      limit(`web ${ip}`, 10, 10);
      const type = body.type;
      if (!((type === "takeaway" && settings.takeawayOpen) || (type === "delivery" && settings.deliveryOpen))) throw new Stop(400, "We are not taking these orders right now.");
      if (!clean(body.name, 60) || !mobile(body.phone)) throw new Stop(400, "Please enter your name and a 10-digit mobile number.");
      if (type === "delivery" && clean(body.address, 250).length < 8) throw new Stop(400, "Please enter your full address.");
      return out(201, view(createOrder(body, { type })));
    }

    if (p[1] === "track") {
      const o = orders.find((x) => x.track === p[2]);
      if (!o) throw new Stop(404, "We cannot find this order.");
      if (post) { if (o.type === "table") throw new Stop(400, "Please pay from the table's page."); customerPays([o], body.how); dirtyOrders.set(o.id, o); }
      return jsonResp(200, { restaurant: settings.restaurantName, order: view(o), bill: { total: o.total, ...payInfo(o.paid || !live(o) ? 0 : o.total, `Order ${o.number}`) } });
    }

    if (p[1] !== "staff") throw new Stop(404, "Not found.");
    if (p[2] === "login" && post) {
      limit(`login ${ip}`, 8, 10);
      if (!same(body.pin, meta.pin)) throw new Stop(401, "Wrong PIN.");
      const id = secret(24); sessions.set(id, Date.now() + 12 * 36e5);
      return jsonResp(200, { ok: true }, { "set-cookie": `staff=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200; Secure` });
    }
    if (!isStaff) throw new Stop(401, "Please log in.");

    if (!post) {
      if (p[2] === "state") {
        const list = Object.entries(tables).filter(([n]) => Number(n) <= TABLES).map(([n, t]) => { const mine = orders.filter((o) => o.visit === t.visit); return { table: Number(n), orders: mine.map((o) => ({ id: o.id, ...view(o) })), ...bill(mine) }; }).filter((t) => t.orders.length);
        const day = new Date(); day.setHours(0, 0, 0, 0); const today = orders.filter((o) => o.number && new Date(o.placedAt) >= day && live(o));
        return jsonResp(200, { restaurant: settings.restaurantName, tables: list, calls: orders.filter((o) => o._call && !o.callDone), open: orders.filter((o) => o.number && STEPS.indexOf(o.status) >= 0 && o.status !== "served").map((o) => ({ id: o.id, ...view(o), name: o.name })), away: orders.filter((o) => o.number && o.type !== "table" && live(o) && (o.status !== "served" || !o.paid)).map((o) => ({ id: o.id, ...view(o), name: o.name, phone: o.phone, address: o.address })), menu: shop(soldOut).menu.map(({ id, name, soldOut: so }) => ({ id, name, soldOut: so })), today: { orders: today.length, total: money(today.reduce((s, o) => s + o.total, 0)), paid: money(today.filter((o) => o.paid).reduce((s, o) => s + o.total, 0)) }, offers: [...new Set(orders.filter((o) => o.consent).map((o) => o.phone))], n8n: { on: !!settings.n8nWebhookUrl, waiting: 0, error: "", secret: meta.webhookSecret } });
      }
      if (p[2] === "codes") return jsonResp(200, { restaurant: settings.restaurantName, address: address(), phones: !/\/\/(localhost|127\.)/.test(address()), tables: Array.from({ length: TABLES }, (_, i) => i + 1), site: address() });
      if (p[2] === "code") { const t = tableOf(tables, p[3]); if (!t && p[3] !== "site") throw new Stop(404, "Not found."); return jsonResp(200, { svg: qrSvg(t ? `${address()}/t/${t.key}` : address()) }); }
      if (p[2] === "table-link") { const t = tableOf(tables, p[3]); if (!t) throw new Stop(404, "Not found."); return jsonResp(200, { link: `/t/${t.key}` }); }
      if (p[2] === "orders.csv") return { statusCode: 200, headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="orders.csv"', "cache-control": "no-store" }, body: "\uFEFF" + [["Order", "Placed at", "Type", "Table", "Items", "Total", "Status", "Payment", "Name", "Phone", "Offers allowed"], ...orders.filter((o) => o.number).map((o) => [o.number, o.placedAt, o.type, o.table, o.lines.map((l) => `${l.qty} x ${l.name}`).join("; "), o.total, o.status, o.paid || "pending", o.name, o.phone, o.consent ? "yes" : "no"])].map((r) => r.map(csv).join(",")).join("\r\n") };
      throw new Stop(404, "Not found.");
    }

    if (p[2] === "logout") { sessions.delete(cookie); return jsonResp(200, { ok: true }); }
    if (p[2] === "order") {
      const o = orders.find((x) => x.id === p[3]);
      if (!o) throw new Stop(404, "Order not found.");
      if (body.status) {
        const from = STEPS.indexOf(o.status), to = STEPS.indexOf(body.status);
        if (body.status === "cancelled") { if (o.paid) throw new Stop(409, "This order is paid. Refund it first."); if (o.status === "served") throw new Stop(409, "This order is already served."); o.status = "cancelled"; }
        else if (from < 0 || to !== from + 1) throw new Stop(409, "Somebody already changed this order.");
        else o.status = body.status;
      }
      if (body.paid) markPaid([o], ["cash", "upi", "card"].includes(body.paid) ? body.paid : "cash");
      dirtyOrders.set(o.id, o);
      return out(200, { ok: true });
    }
    if (p[2] === "table" && tableOf(tables, p[3])) {
      const t = tableOf(tables, p[3]), mine = orders.filter((o) => o.visit === t.visit);
      if (body.paid) { markPaid(mine, ["cash", "upi", "card"].includes(body.paid) ? body.paid : "cash"); for (const o of mine) dirtyOrders.set(o.id, o); }
      if (body.close) { if (bill(mine).due) throw new Stop(409, "The bill is not paid yet."); if (mine.some((o) => live(o) && o.status !== "served")) throw new Stop(409, "An order of this table is not served yet."); t.visit = randomUUID(); for (const o of orders) if (o._call && o.callTable === Number(p[3])) o.callDone = true; dirtyMeta = true; }
      if (body.newCode) { t.key = secret(); dirtyMeta = true; }
      return out(200, { ok: true });
    }
    if (p[2] === "call") { for (const o of orders) if (o._call && o.id === p[3]) { o.callDone = true; dirtyOrders.set(o.id, o); } return out(200, { ok: true }); }
    if (p[2] === "dish" && menu.some((d) => d.id === p[3])) {
      const list = soldOut.filter((x) => x !== p[3]); if (body.soldOut) list.push(p[3]);
      await store.setSoldOut(list);
      return jsonResp(200, { ok: true });
    }
    if (p[2] === "stop-offers") { for (const o of orders) if (o.number && o.phone === mobile(body.phone)) { o.consent = false; if (o.type === "table") o.phone = ""; dirtyOrders.set(o.id, o); } return out(200, { ok: true }); }
    throw new Stop(404, "Not found.");

    function createOrder(b, place) {
      const ref = clean(b.ref, 60);
      const twice = ref && orders.find((o) => o.ref === ref && o.type === place.type && o.visit === place.visit);
      if (twice) return twice;
      const lines = priceLines(b.lines, soldOut), phone = mobile(b.phone), consent = b.consent === true && !!phone;
      if (b.consent === true && !phone) throw new Stop(400, "For offers we need a 10-digit mobile number.");
      meta.nextNumber ??= Math.max(1, Math.floor(settings.firstOrderNumber) || 1);
      const order = { id: randomUUID(), ref, track: secret(), number: meta.nextNumber++, ...place, lines, total: money(lines.reduce((s, l) => s + l.sum, 0)), note: clean(b.note, 200), name: clean(b.name, 60), phone: consent || place.type !== "table" ? phone : "", address: place.type === "delivery" ? clean(b.address, 250) : "", consent, status: "new", paid: "", placedAt: new Date().toISOString(), _new: true };
      orders.push(order); dirtyOrders.set(order.id, order); dirtyMeta = true;
      return order;
    }
  } catch (e) {
    const code = e.code >= 400 && e.code < 600 ? e.code : 500, message = code === 500 ? "Something went wrong. Please try again." : e.message;
    if (code === 500) console.error(e);
    return jsonResp(code, { error: message });
  }
};

module.exports = { handler };
