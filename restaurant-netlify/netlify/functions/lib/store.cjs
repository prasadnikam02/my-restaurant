// Storage layer: Postgres (Neon/Supabase) via pg.
const { Pool } = require("pg");
// Local-test hook (test/run.js only): lazy require, so bundling never needs the shim.
const shims = new Map();
const getPool = () => {
  if (process.env.USE_PG_SHIM === "1") {
    if (!shims.has("pool")) shims.set("pool", require("../shim/pool.js").shimPool);
  }
  return shims.get("pool");
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS kv (k text primary key, v jsonb not null, updated timestamptz not null default now());
CREATE TABLE IF NOT EXISTS orders (id uuid primary key, doc jsonb not null, placedAt timestamptz not null default now());
`;

let pool;
function sql() {
  if (process.env.USE_PG_SHIM === "1") return getPool();
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  return pool;
}

async function initDb() {
  const p = sql();
  await p.query(SCHEMA);
  const q = await p.query("SELECT v FROM kv WHERE k = 'meta'");
  if (q.rowCount === 0) {
    const { randomInt, randomBytes } = require("node:crypto");
    await p.query("INSERT INTO kv (k, v) VALUES ('meta', $1)", [JSON.stringify({
      pin: String(randomInt(100000, 1000000)),
      webhookSecret: randomBytes(12).toString("base64url"),
      nextNumber: null,
      tables: {},
    })]);
  }
  await p.query("INSERT INTO kv (k, v) VALUES ('soldOut', '[]'::jsonb) ON CONFLICT (k) DO NOTHING");
}

async function getMeta() {
  const { rows } = await sql().query("SELECT v FROM kv WHERE k = 'meta'");
  return rows[0].v;
}
async function setMeta(meta) {
  await sql().query("UPDATE kv SET v = $1, updated = now() WHERE k = 'meta'", [JSON.stringify(meta)]);
}
async function getSoldOut() {
  const { rows } = await sql().query("SELECT v FROM kv WHERE k = 'soldOut'");
  return rows[0].v;
}
async function setSoldOut(list) {
  await sql().query("UPDATE kv SET v = $1, updated = now() WHERE k = 'soldOut'", [JSON.stringify(list)]);
}
async function allOrders() {
  const o = await sql().query("SELECT doc FROM orders ORDER BY placedAt ASC");
  const c = await sql().query("SELECT v FROM kv WHERE k LIKE 'call:%' ORDER BY updated ASC");
  return [...o.rows.map((r) => ({ ...r.doc, _call: false })), ...c.rows.map((r) => ({ ...r.v, _call: true }))];
}
const cleanDoc = (o) => JSON.stringify(o, (k, v) => (k.startsWith("_") ? undefined : v));
async function insertOrder(order) {
  await sql().query("INSERT INTO orders (id, doc) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO UPDATE SET doc = $2::jsonb", [order.id, cleanDoc(order)]);
}
async function saveOrder(order) {
  await sql().query("UPDATE orders SET doc = $1 WHERE id = $2", [cleanDoc(order), order.id]);
}
async function saveCall(call) {
  await sql().query("INSERT INTO kv (k, v) VALUES ($1, $2::jsonb) ON CONFLICT (k) DO UPDATE SET v = $2::jsonb, updated = now()", [`call:${call.id}`, cleanDoc(call)]);
}

Object.assign(module.exports, { allOrders, getMeta, getSoldOut, initDb, insertOrder, saveCall, saveOrder, setMeta, setSoldOut, sql });
