// Local end-to-end test: runs the Netlify function with a pg shim (no real DB needed).
import assert from "node:assert";

const tables = new Map(); // name -> rows
const kv = new Map();
let idc = 0;

const exec = async (sqlText, params = []) => {
  const s = sqlText.replace(/\s+/g, " ").trim();
  const rows = [];
  if (s.startsWith("CREATE TABLE")) return { rowCount: 0, rows };
  if (s.startsWith("SELECT v FROM kv WHERE k = 'meta'")) return { rowCount: kv.has("meta") ? 1 : 0, rows: kv.has("meta") ? [{ v: kv.get("meta") }] : [] };
  if (s.startsWith("SELECT v FROM kv WHERE k = 'soldOut'")) return { rowCount: 1, rows: [{ v: kv.get("soldOut") ?? [] }] };
  if (s.startsWith("INSERT INTO kv (k, v) VALUES ('meta'")) { kv.set("meta", JSON.parse(params[0])); return { rowCount: 1, rows }; }
  if (/INSERT INTO kv \(k, v\) VALUES \('soldOut'/.test(s)) { kv.has("soldOut") || kv.set("soldOut", []); return { rowCount: 1, rows }; }
  if (s.startsWith("UPDATE kv SET v = $1")) return { rowCount: 1, rows };
  if (s.startsWith("SELECT doc FROM orders")) return { rowCount: tables.get("orders")?.length ?? 0, rows: (tables.get("orders") ?? []).map((d) => ({ doc: d })) };
  if (s.startsWith("SELECT v FROM kv WHERE k LIKE 'call:%'")) return { rowCount: 0, rows: [...kv.entries()].filter(([k]) => k.startsWith("call:")).map(([, v]) => ({ v })) };
  if (s.startsWith("INSERT INTO orders")) { if (!tables.has("orders")) tables.set("orders", []); tables.get("orders").push(JSON.parse(params[1])); return { rowCount: 1, rows }; }
  if (s.startsWith("UPDATE orders SET doc")) { const list = tables.get("orders"); const i = list.findIndex((d) => d.id === params[1]); if (i >= 0) list[i] = JSON.parse(params[0]); return { rowCount: 1, rows }; }
  if (s.startsWith("INSERT INTO kv (k, v) VALUES ($1")) { const c = JSON.parse(params[1]); c.id = c.id; kv.set(params[0], c); return { rowCount: 1, rows }; }
  throw new Error("shim: unhandled sql: " + s.slice(0, 80));
};
globalThis.__shimExec = exec;

process.env.DATABASE_URL = "postgres://shim";

const { handler } = await import("../netlify/functions/api.js");
const call = (path, { method = "GET", body, headers = {} } = {}) => handler({
  httpMethod: method,
  path,
  rawUrl: `http://x${path}`,
  headers: { "content-type": "application/json", host: "x", ...headers, ...(body ? {} : {}) },
  body: body ? JSON.stringify(body) : null,
});

// 1. shop
let r = await call("/api/shop");
assert.equal(r.statusCode, 200);
const shop = JSON.parse(r.body);
assert.equal(shop.menu.length, 6);
assert.equal(shop.restaurant, "Your Restaurant");
console.log("shop ok:", shop.menu.map((m) => m.name).join(", "));

// 2. takeaway order
r = await call("/api/order", { method: "POST", body: { type: "takeaway", name: "Asha", phone: "9876543210", lines: [{ dish: "fries", qty: 2, added: ["Peri peri"] }] } });
assert.equal(r.statusCode, 201, r.body);
const order = JSON.parse(r.body);
assert.equal(order.total, (119 + 20) * 2);
assert.equal(order.number, 107);
console.log("order ok:", order.number, "₹" + order.total, order.track);

// 3. wrong pin -> 401
r = await call("/api/staff/login", { method: "POST", body: { pin: "000000" } });
assert.equal(r.statusCode, 401);

// 4. right pin -> ok + state
r = await call("/api/staff/login", { method: "POST", body: { pin: JSON.parse(r.headers && "{}" ? "{}" : "{}") && undefined } }).catch(() => null);
// read the generated pin from the shim (store imports shim pool when USE_PG_SHIM=1)
const { shimPool } = await import("../netlify/functions/shim/pool.js");
const meta = shimPool.kv.get("meta");
r = await call("/api/staff/login", { method: "POST", body: { pin: meta.pin } });
assert.equal(r.statusCode, 200, r.body);
const cookie = /staff=([\w-]+)/.exec(r.headers["set-cookie"])[1];

r = await call("/api/staff/state", { headers: { cookie: `staff=${cookie}` } });
assert.equal(r.statusCode, 200, r.body);
const state = JSON.parse(r.body);
assert.equal(state.today.orders, 1);
assert.equal(state.away.length, 1);
console.log("staff state ok: today orders =", state.today.orders, "revenue = ₹" + state.today.total);

// 5. mark preparing then paid
r = await call(`/api/staff/order/${state.away[0].id}`, { method: "POST", body: { status: "accepted" }, headers: { cookie: `staff=${cookie}` } });
assert.equal(r.statusCode, 200, r.body);
r = await call(`/api/staff/order/${state.away[0].id}`, { method: "POST", body: { status: "preparing" }, headers: { cookie: `staff=${cookie}` } });
assert.equal(r.statusCode, 200, r.body);
r = await call(`/api/staff/order/${state.away[0].id}`, { method: "POST", body: { paid: "cash" }, headers: { cookie: `staff=${cookie}` } });
assert.equal(r.statusCode, 200, r.body);

// 6. track page shows paid
r = await call(`/api/track/${order.track}`);
const t = JSON.parse(r.body);
assert.equal(t.order.paid, "cash");
console.log("track ok: paid =", t.order.paid);

// 7. sold out toggle
r = await call("/api/staff/dish/pasta", { method: "POST", body: { soldOut: true }, headers: { cookie: `staff=${cookie}` } });
assert.equal(r.statusCode, 200, r.body);
r = await call("/api/shop");
assert.equal(JSON.parse(r.body).menu.find((d) => d.id === "pasta").soldOut, true);
console.log("sold-out toggle ok");

// 8. table flow via QR key
r = await call(`/api/table/${meta.tables[1].key}`);
assert.equal(r.statusCode, 200, r.body);
const visit = JSON.parse(r.body).visit;
r = await call(`/api/table/${meta.tables[1].key}/order`, { method: "POST", body: { visit, lines: [{ dish: "margherita-pizza", qty: 1, added: ["Extra cheese"] }] } });
assert.equal(r.statusCode, 201, r.body);
console.log("table order ok: ₹" + JSON.parse(r.body).total);

console.log("\nALL TESTS PASSED ✅");
