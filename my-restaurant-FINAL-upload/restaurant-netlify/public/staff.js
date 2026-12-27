import { $app, act, api, h, live } from "./common.js";
let known;
const beep = () => { try { const a = (beep.a ??= new AudioContext()); [0, 0.18].forEach((t) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.25, a.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + t + 0.16); o.connect(g).connect(a.destination); o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.17); }); } catch { /* no sound on this device */ } };
let sound = false;
export const staffPage = (title, draw) => {
  const load = async () => {
    let s; try { s = await api("staff/state"); } catch (e) { if (e.code === 401) return void (location.href = "/staff"); throw e; }
    const now = new Set([...s.open.filter((o) => o.status === "new").map((o) => o.id), ...s.calls.map((c) => c.id)]);
    if (sound && known && [...now].some((x) => !known.has(x))) beep(); known = now;
    const link = (href, t) => h("a", { href, class: location.pathname === href ? "on" : "" }, t);
    const y = scrollY; $app.replaceChildren(h("header", {}, h("span", {}, s.restaurant), h("nav", {}, link("/manager", "Manager"), link("/kitchen", "Kitchen"), link("/codes", "QR codes")), h("button", { onclick: () => { sound = !sound; if (sound) beep(); load(); } }, sound ? "Sound is on" : "Turn sound on"), h("button", { onclick: act(async () => { await api("staff/logout", {}); location.href = "/staff"; }) }, "Log out")),
      s.calls.length > 0 && h("div", { class: "calls" }, s.calls.map((c) => h("div", {}, h("b", {}, `Table ${c.table} needs a waiter`), h("button", { onclick: act(() => api(`staff/call/${c.id}`, {})) }, "I am going")))) || "", ...[draw(s, load)].flat().filter(Boolean)); scrollTo(0, y);
  };
  document.title = title; return live(load);
};
export const place = (o) => (o.type === "table" ? `Table ${o.table}` : `${o.type === "delivery" ? "Delivery" : "Takeaway"}${o.name ? ", " + o.name : ""}`);
