// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a device (#7604, the maintainer's decisions of 2026-12-06): an FPGA board on the bench replaced by another FPGA
// board (any family's, as Design Properties allows), in place, with the adaptations it needs. Its part takes the new
// board's type where the old one was, turned as it was, its label (its folder's name) and its settings kept (its
// module, language, VHDL standard; its constraints file in the new board's format). Its interfaces' signals, each on a
// pin of a connector of its board (a UART's tx on JA2), go to the same connector and pin of the new board, else to its
// first free Pmod, else the interface and the cables that reach it are removed; a wire that ends on one of its pins ends
// on the new board's pin of that name, else it is removed. Its constraints are remapped: each port on the pin the new
// board names as the old one named it (a connector's JA2, a resource's led<0>), the others by Auto-assign from Board
// (by their names, then by direction), those left listed. A name that is the old board's default (basys2) follows the
// board (nexys2), as Design Properties renames a single device's folder (#7410). The interface's (web/js/device-change-ui.js)
// and the MCP server's change_device (server/mcp-device-change.js); one set of messages. Isomorphic module.
import { BOARD_PARTS } from './circuit-boards.js';
import { partDefOf, partPins } from './circuit-parts.js';
import { mcuBoard } from './system-doc.js';
import { resolveBoard } from './devices.js';
import { resourceOfPin } from './pin-board.js';
import { readPins } from './constraints-format.js';
import { planPins } from './pin-planning.js';
import { folderBase } from './import-source.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';

const lc = (s) => String(s ?? '').toLowerCase();
const UP = (s) => String(s ?? '').toUpperCase();

// an FPGA's bench part (its definition `d`): a board of no microcontroller, or a device's own chip (#6840)
const fpgaDef = (d) => d?.kind === 'chip' || (d?.kind === 'board' && !!d.board && !mcuBoard(d.board));
/** Whether the part `p` of a bench is an FPGA device (a board, or a device's own chip, #6840) that Change… changes. */
export const isFpgaDevice = (p) => !!p && fpgaDef(partDefOf(p));

/** The board (its id) of an FPGA device's part, or null (a device's own chip). */
export const partBoard = (p) => partDefOf(p)?.board ?? null;

/** The FPGA boards a device can become (#7604, decision 1: any family's): [{ board, variant (its id, or null), label }],
 *  one per board and variant, in the bench's order (its Parts panel's), its own (board and variant) left out. */
export function fpgaTargets(p = null) {
  const now = partBoard(p), was = p?.variant != null ? String(p.variant) : null, out = [];
  for (const d of BOARD_PARTS.filter((x) => x.board && fpgaDef(x))) {
    const r = resolveBoard(d.board, {});
    const variants = r?.board.variants?.length > 1 ? r.board.variants : [null];
    for (const v of variants) {
      const variant = v ? String(v.id) : null;
      if (d.board === now && (variant === null || variant === (was ?? String(r.variant?.id ?? '')))) continue;
      out.push({ board: d.board, variant, label: v ? v.label : d.title });
    }
  }
  return out;
}

/** The target `{ board, variant }` resolved: { board (resolveBoard's, with its device and resources), variant, part (its
 *  bench part's definition) }, or { error }. */
export function resolveTarget({ board, variant = null } = {}) {
  const d = BOARD_PARTS.find((x) => x.board === board);
  if (!d || !fpgaDef(d)) return { error: `'${board}' is no FPGA board of the bench (list_devices: an FPGA board)` };
  const r = resolveBoard(board, { variant: variant ?? undefined });
  if (!r) return { error: `unknown board '${board}'` };
  if (variant != null && String(r.variant?.id) !== String(variant)) return { error: `the ${d.title} has no variant '${variant}' (${(r.board.variants ?? []).map((v) => v.id).join(', ') || 'none'})` };
  return { board: { ...r.board, device: r.device, resources: r.resources }, variant: r.variant?.id != null && r.board.variants?.length > 1 ? String(r.variant.id) : null, part: d };
}

// ------------------------------------------------------------------ connectors

// a board's connector pins as its bench part names them (JA1…): Map name → package pin, upper case
const pinLocs = (board) => new Map((BOARD_PARTS.find((x) => x.board === board)?.pins ?? []).filter((q) => q.loc).map((q) => [UP(q.name), UP(q.loc)]));
// a connector pin's name split: { conn: JA, n: 2 }, or null
const split = (name) => { const m = /^(.*?)(\d+)$/.exec(UP(name)); return m && m[1] ? { conn: m[1], n: Number(m[2]) } : null; };

/** A board's connectors (#7604): Map name → the numbers of its pins (JA → 1, 2, 3, 4, 7, 8, 9, 10). */
export function connectorsOf(board) {
  const out = new Map();
  for (const name of pinLocs(board).keys()) { const s = split(name); if (s) out.set(s.conn, [...(out.get(s.conn) ?? []), s.n]); }
  return out;
}
/** Whether a connector's pins (`ns`) are a Pmod's: 1 to 4, and 7 to 10 on a 12-pin one. */
export const isPmod = (ns) => [1, 2, 3, 4].every((n) => ns.includes(n)) && ns.every((n) => [1, 2, 3, 4, 7, 8, 9, 10].includes(n));

// an interface's signals that name pins, by kind (a GPIO's its pins)
const SIGNALS = { uart: ['tx', 'rx'], spi: ['sck', 'mosi', 'miso', 'ss'], i2c: ['scl', 'sda'] };
const signalsOf = (f) => (f.kind === 'gpio' ? (f.pins ?? []).map((v, i) => [i, v]) : (SIGNALS[f.kind] ?? []).filter((s) => f[s] != null).map((s) => [s, f[s]]));
const withSignal = (f, key, v) => (f.kind === 'gpio' ? { ...f, pins: f.pins.map((x, i) => (i === key ? v : x)) } : { ...f, [key]: v });

/**
 * The FPGA interfaces `interfaces` of a device on the board `from` remapped onto the board `to` (#7604, decision 4): an
 * interface's signals on one connector of `from` go to the same connector and pins of `to` when it has them, else to its
 * first Pmod that has them and no other interface uses, else it is removed; a signal that names a port, not a pin, is
 * kept. { interfaces, moved: [{ name, from, to }] (connectors), removed: [names], connectors: Map old → new }.
 */
export function remapInterfaces(interfaces = [], from, to) {
  const oldPins = pinLocs(from), conns = connectorsOf(to), used = new Set(), out = [], moved = [], removed = [], connectors = new Map();
  // (each interface's connectors of the old board: those its signals name)
  const connsOf = (f) => [...new Set(signalsOf(f).map(([, v]) => (oldPins.has(UP(v)) ? split(v)?.conn : null)).filter(Boolean))];
  // (the connectors kept first: those the new board has with the pins named)
  const fits = (f, c, at) => signalsOf(f).every(([, v]) => !oldPins.has(UP(v)) || split(v).conn !== c || conns.get(at)?.includes(split(v).n));
  const plan = interfaces.map((f) => ({ f, cs: connsOf(f) }));
  for (const { cs } of plan) for (const c of cs) if (conns.has(c)) used.add(c);
  for (const { f, cs } of plan) {
    let g = f, ok = true;
    for (const c of cs) {
      const at = connectors.get(c) ?? (conns.has(c) && fits(f, c, c) ? c : [...conns.keys()].find((k) => !used.has(k) && isPmod(conns.get(k)) && fits(f, c, k)));
      if (!at) { ok = false; break; }
      used.add(at);
      connectors.set(c, at);
      if (at !== c) moved.push({ name: f.name, from: c, to: at });
      for (const [key, v] of signalsOf(f)) { const s = split(v); if (oldPins.has(UP(v)) && s.conn === c) g = withSignal(g, key, `${at}${s.n}`); }
    }
    if (ok) out.push(g); else removed.push(f.name);
  }
  return { interfaces: out, moved, removed, connectors };
}

// ------------------------------------------------------------------ the bench

/** The wires of the bench `m` once its part `old` is `now` (the same id): a wire's end on a pin of `old` on the pin of
 *  `now` of the same name (an elbow added to keep it square), else the wire removed (#7604, decision 5). { wires, moved,
 *  removed } (their counts). */
export function movedWires(m, old, now) {
  const at = (p) => new Map(partPins(p).map((q) => [`${q.x},${q.y}`, q.name]));
  const byName = new Map(partPins(now).map((q) => [UP(q.name), [q.x, q.y]]));
  const before = at(old);
  let moved = 0, removed = 0;
  const wires = [];
  for (const w of m.wires ?? []) {
    const pts = w.points.map((q) => [...q]);
    let gone = false, changed = false;
    for (const end of [0, pts.length - 1]) {
      const name = before.get(`${pts[end][0]},${pts[end][1]}`);
      if (name == null) continue;
      const to = byName.get(UP(name));
      if (!to) { gone = true; break; }
      if (to[0] === pts[end][0] && to[1] === pts[end][1]) continue;
      const next = pts[end === 0 ? 1 : end - 1];
      pts[end] = [...to];
      // (an elbow where the moved end would leave a slanted segment)
      if (next && next[0] !== to[0] && next[1] !== to[1]) pts.splice(end === 0 ? 1 : end, 0, [next[0], to[1]]);
      changed = true;
    }
    if (gone) { removed++; continue; }
    if (changed) moved++;
    wires.push(changed ? { ...w, points: pts } : w);
  }
  return { wires, moved, removed };
}

/** The name a device keeps (#7604, decision 3): its own, unless it is its old board's default (basys2), which follows the
 *  new board (nexys2; a name `taken` (lower case) adds _2…). */
export function followName(label, from, to, taken = []) {
  if (!from || lc(label) !== lc(folderBase(from))) return label;
  const base = folderBase(to), used = new Set(taken.map(lc).filter((x) => x !== lc(label)));
  if (!used.has(lc(base))) return base;
  let i = 2;
  while (used.has(lc(`${base}_${i}`))) i++;
  return `${base}_${i}`;
}

/** The path `path` once the folder `from` is `to` (a device's folder renamed with its board): itself when it is not in it. */
export const movedPath = (path, from, to) => (from && to && from !== to && String(path).startsWith(`${from}/`) ? to + String(path).slice(from.length) : path);

/** The constraints path `path` of a device in the format of the device `device` (uart.ucf → uart.xdc); itself when it is. */
export const constraintsFor = (path, device) => (path ? String(path).replace(/\.[^./]*$/, '') + constraintsExtOf(device) : path);

/**
 * The bench `m` with its FPGA device's part `id` the board `target` ({ board, variant }) now (#7604): { model, part (the
 * new one), was (the old), interfaces (remapInterfaces'), wires (movedWires' counts), cables (the ids removed), lines (what
 * is said, a WARNING for what could not be kept) } or { error }.
 */
export function changedBenchPart(m, id, target) {
  const old = (m.parts ?? []).find((p) => p.id === id);
  if (!old) return { error: `no part ${id} on the bench` };
  if (!isFpgaDevice(old)) return { error: `${old.label || old.id} (${partDefOf(old)?.title ?? old.type}) is no FPGA device: Change… changes an FPGA board for another` };
  const t = resolveTarget(target);
  if (t.error) return t;
  const from = partBoard(old);
  if (from === t.board.id && String(old.variant ?? '') === String(t.variant ?? '')) return { error: `${old.label || old.id} is a ${t.part.title}${t.variant ? ` (${t.variant})` : ''} already` };
  const name = String(old.label || old.id);
  const f = remapInterfaces(old.interfaces ?? [], from, t.board.id);
  const keep = Object.fromEntries(Object.entries(old).filter(([k]) => !['type', 'variant', 'interfaces', 'constraints'].includes(k)));
  const part = { ...keep, type: t.part.type, ...(t.variant ? { variant: t.variant } : {}),
    ...(old.constraints ? { constraints: constraintsFor(old.constraints, t.board.device) } : {}), ...(f.interfaces.length || old.interfaces ? { interfaces: f.interfaces } : {}) };
  // (the cables that reach a removed interface, removed with it)
  const ends = new Set(f.removed.map((x) => lc(`${name}.${x}`)));
  const cables = (m.cables ?? []).filter((c) => ends.has(lc(c.a)) || ends.has(lc(c.b)));
  const w = movedWires(m, old, part);
  const model = { ...m, parts: m.parts.map((p) => (p === old ? part : p)), wires: w.wires, ...(m.cables ? { cables: m.cables.filter((c) => !cables.includes(c)) } : {}) };
  const was = partDefOf(old)?.title ?? old.type, now = `${t.part.title}${t.variant ? ` (${t.variant})` : ''}`;
  const lines = [`${name}: its ${was} the ${now} now, where it was`];
  for (const x of f.moved) lines.push(`${name}: its ${x.name} on the ${t.part.title}'s ${x.to} (its ${x.from} has not its pins)`);
  for (const x of f.removed) lines.push(`WARNING: ${name}: its ${x} removed, no connector of the ${t.part.title} has its pins${cables.some((c) => [c.a, c.b].some((e) => lc(e) === lc(`${name}.${x}`))) ? `, and its cable ${cables.filter((c) => [c.a, c.b].some((e) => lc(e) === lc(`${name}.${x}`))).map((c) => c.id).join(', ')}` : ''}`);
  if (w.moved) lines.push(`${name}: ${w.moved} wire(s) moved to the ${t.part.title}'s pins of the same names`);
  if (w.removed) lines.push(`WARNING: ${name}: ${w.removed} wire(s) removed, the ${t.part.title} has no pin of their names`);
  return { model, part, was: old, target: t, interfaces: f, wires: w, cables: cables.map((c) => c.id), lines };
}

// ------------------------------------------------------------------ the constraints

/**
 * A device's constraints remapped onto its new board (#7604, decision 6): `text` its constraints (the old device
 * `fromDevice`'s format, or null), `from` / `to` the old and new boards (resolveTarget's board, or null for a device's own
 * chip), `connectors` (remapInterfaces': an interface's connector moved), `top` and `ports` its module's (I/O Pin
 * Planning's). Each port bit on a pin the new board names as the old one did (a connector's JA2, a resource's led<0>),
 * then Auto-assign from Board for the others (by their names, then by direction), in the new device's format:
 * { text, kept (bits on a pin of the same name), auto (bits Auto-assign placed), unassigned (bits on no pin) }.
 */
export function remapConstraints({ text = null, fromDevice = null, from = null, to, connectors = new Map(), top, ports }) {
  const pins = {};
  if (text != null && fromDevice) {
    let a = {};
    try { a = readPins(fromDevice, text, { ports }).assignments ?? {}; } catch { a = {}; }
    const oldNames = new Map([...pinLocs(from?.id)].map(([n, loc]) => [loc, n])), newLocs = pinLocs(to.id), used = new Set();
    const put = (net, loc) => { if (loc && !used.has(loc) && !Object.hasOwn(pins, net)) { pins[net] = loc; used.add(loc); } };
    const locs = Object.entries(a).map(([net, x]) => [net, UP(x?.loc)]).filter(([, loc]) => loc);
    // (a connector's pin first, the interfaces' signals: the same connector, or the one its interface moved to, and the
    // same number)
    for (const [net, loc] of locs) {
      const name = oldNames.get(loc), s = name ? split(name) : null;
      if (s) put(net, newLocs.get(`${connectors.get(s.conn) ?? s.conn}${s.n}`));
    }
    // (then a resource's pin: the new board's resource of the same name, its pin of the same index; a pin taken, none)
    for (const [net, loc] of locs) {
      const r = from ? resourceOfPin(from, loc) : null, res = r && to.resources.find((y) => lc(y.name) === lc(r.res.name));
      if (res?.pins[r.idx]) put(net, UP(res.pins[r.idx]));
    }
  }
  // (Auto-assign for the others: its pins taken by a kept bit given up)
  const auto = planPins({ device: to.device, board: to, top, ports, auto: true });
  const taken = new Set(Object.values(pins));
  const off = Object.fromEntries(Object.entries(auto.assignments).filter(([net, x]) => !Object.hasOwn(pins, net) && taken.has(UP(x.loc))).map(([net]) => [net, '']));
  const r = planPins({ device: to.device, board: to, top, ports, auto: true, pins: { ...off, ...pins } });
  const kept = Object.keys(pins);
  return { text: r.text, kept, auto: Object.keys(r.assignments).filter((n) => !kept.includes(n)), unassigned: r.unassigned };
}

/** What remapConstraints did, said: its lines (the bits left on no pin a WARNING). */
export function constraintsLines(name, path, r, boardName) {
  return [`${name}: ${path} written for the ${boardName}: ${r.kept.length} I/O(s) on the pins of the same names, ${r.auto.length} by Auto-assign from Board`,
    ...(r.unassigned.length ? [`WARNING: ${name}: no pin of the ${boardName} for ${r.unassigned.join(', ')} (I/O Pin Planning)`] : [])];
}
