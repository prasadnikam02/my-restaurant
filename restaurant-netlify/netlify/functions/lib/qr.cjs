// QR codes (byte mode, error level M, versions 1 to 10), without any package.
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [0, [16], [28], [44], [32, 32], [43, 43], [27, 27, 27, 27], [31, 31, 31, 31], [38, 38, 39, 39], [36, 36, 36, 37, 37], [43, 43, 43, 43, 44]];
const ALIGN = [0, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
const ecc = (data, n) => {
  let g = [1];
  for (let i = 0; i < n; i++) { const next = Array(g.length + 1).fill(0); g.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]); }); g = next; }
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); }
  return r.slice(data.length);
};
const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2];

function qrMatrix(text, forceMask) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = BLOCKS.findIndex((b, i) => i && b.reduce((a, x) => a + x, 0) * 8 >= 4 + (i > 9 ? 16 : 8) + bytes.length * 8);
  if (v < 1) throw new Error("This address is too long for a QR code");
  const cap = BLOCKS[v].reduce((a, x) => a + x, 0), bits = [];
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  put(4, 4); put(bytes.length, v > 9 ? 16 : 8); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 17 : 236);
  let at = 0; const blocks = BLOCKS[v].map((n) => data.slice(at, (at += n))), checks = blocks.map((b) => ecc(b, EC[v])), all = [];
  for (let i = 0; i < Math.max(...BLOCKS[v]); i++) blocks.forEach((b) => i < b.length && all.push(b[i]));
  for (let i = 0; i < EC[v]; i++) checks.forEach((b) => all.push(b[i]));
  const size = 17 + 4 * v, m = Array.from({ length: size }, () => Array(size).fill(null)), set = (r, c, x) => { if (r >= 0 && c >= 0 && r < size && c < size) m[r][c] = x; };
  for (const [r, c] of [[0, 0], [0, size - 7], [size - 7, 0]]) for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) { const d = Math.max(Math.abs(y - 3), Math.abs(x - 3)); set(r + y, c + x, d !== 2 && d < 4 ? 1 : 0); }
  for (const r of ALIGN[v]) for (const c of ALIGN[v]) if (m[r][c] === null) for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) set(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) === 1 ? 0 : 1);
  for (let i = 8; i < size - 8; i++) { if (m[6][i] === null) m[6][i] = +!(i % 2); if (m[i][6] === null) m[i][6] = +!(i % 2); }
  const info = (mask, put2) => { let d = mask << 10; for (let i = 14; i > 9; i--) if ((d >> i) & 1) d ^= 0x537 << (i - 10); const f = ((mask << 10) | d) ^ 0x5412; for (let i = 0; i < 15; i++) { const b = (f >> i) & 1; put2(i < 6 ? i : i < 8 ? i + 1 : size - 15 + i, 8, b); put2(8, i < 8 ? size - 1 - i : i < 9 ? 7 : 14 - i, b); } put2(size - 8, 8, 1); };
  info(0, set);
  if (v > 6) { let d = v << 12; for (let i = 17; i > 11; i--) if ((d >> i) & 1) d ^= 0x1f25 << (i - 12); const f = (v << 12) | d; for (let i = 0; i < 18; i++) { const b = (f >> i) & 1, r = Math.floor(i / 3), c = (i % 3) + size - 11; set(r, c, b); set(c, r, b); } }
  const free = []; let up = true;
  for (let c = size - 1; c > 0; c -= 2) { if (c === 6) c--; for (let i = 0; i < size; i++) { const r = up ? size - 1 - i : i; for (const x of [c, c - 1]) if (m[r][x] === null) free.push([r, x]); } up = !up; }
  const build = (k) => { const g = m.map((r) => [...r]); free.forEach(([r, c], i) => { g[r][c] = (((all[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) ^ +!MASKS[k](r, c); }); info(k, (r, c, b) => { g[r][c] = b; }); return g; };
  const score = (g) => { let s = 0, dark = 0; const cols = g.map((_, i) => g.map((r) => r[i])); for (const l of [...g, ...cols]) { const t = l.join(""); for (const q of t.match(/0{5,}|1{5,}/g) ?? []) s += q.length - 2; for (let i = 0; i <= size - 11; i++) { const q = t.slice(i, i + 11); if (q === "10111010000" || q === "00001011101") s += 40; } } for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) { dark += g[r][c]; if (r && c && g[r][c] + g[r - 1][c] + g[r][c - 1] + g[r - 1][c - 1] === (g[r][c] ? 4 : 0)) s += 3; } return s + Math.floor(Math.abs((dark * 20) / size ** 2 - 10)) * 10; };
  if (forceMask !== undefined) return build(forceMask);
  return MASKS.map((_, k) => build(k)).map((g) => [score(g), g]).sort((a, b) => a[0] - b[0])[0][1];
}
const qrSvg = (text) => {
  const m = qrMatrix(text), n = m.length + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${m.flatMap((r, y) => r.map((d, x) => (d ? `M${x + 4} ${y + 4}h1v1h-1z` : ""))).join("")}"/></svg>`;
};

Object.assign(module.exports, { EC, BLOCKS, ALIGN, EXP, mul, ecc, MASKS, qrSvg });
