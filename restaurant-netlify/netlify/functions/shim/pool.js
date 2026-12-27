// In-memory Postgres shim: same query interface as pg.Pool, for local tests only.
export const shimPool = {
  async query(sqlText, params = []) {
    const s = sqlText.replace(/\s+/g, " ").trim();
    const rows = [];
    const kv = shimPool.kv, tables = shimPool.tables;
    if (s.startsWith("CREATE TABLE")) return { rowCount: 0, rows };
    if (s.startsWith("SELECT v FROM kv WHERE k = 'meta'")) return { rowCount: kv.has("meta") ? 1 : 0, rows: kv.has("meta") ? [{ v: kv.get("meta") }] : [] };
    if (s.startsWith("SELECT v FROM kv WHERE k = 'soldOut'")) return { rowCount: 1, rows: [{ v: kv.get("soldOut") ?? [] }] };
    if (s.startsWith("INSERT INTO kv (k, v) VALUES ('meta'")) { kv.set("meta", JSON.parse(params[0])); return { rowCount: 1, rows }; }
    if (/INSERT INTO kv \(k, v\) VALUES \('soldOut'/.test(s)) { kv.has("soldOut") || kv.set("soldOut", []); return { rowCount: 1, rows }; }
    if (s.startsWith("UPDATE kv SET v = $1")) { const key = /WHERE k = '([^']+)'/.exec(s)?.[1] ?? "meta"; kv.set(key, JSON.parse(params[0])); return { rowCount: 1, rows }; }
    if (s.startsWith("SELECT doc FROM orders")) return { rowCount: tables.length, rows: tables.map((d) => ({ doc: d })) };
    if (s.startsWith("SELECT v FROM kv WHERE k LIKE 'call:%'")) return { rowCount: [...kv.keys()].filter((k) => k.startsWith("call:")).length, rows: [...kv.entries()].filter(([k]) => k.startsWith("call:")).map(([, v]) => ({ v })) };
    if (s.startsWith("INSERT INTO orders")) { tables.push(JSON.parse(params[1])); return { rowCount: 1, rows }; }
    if (s.startsWith("UPDATE orders SET doc")) { const i = tables.findIndex((d) => d.id === params[1]); if (i >= 0) tables[i] = JSON.parse(params[0]); return { rowCount: 1, rows }; }
    if (s.startsWith("INSERT INTO kv (k, v) VALUES ($1")) { kv.set(params[0], JSON.parse(params[1])); return { rowCount: 1, rows }; }
    throw new Error("shim: unhandled sql: " + s.slice(0, 80));
  },
};
shimPool.kv = new Map();
shimPool.tables = [];
