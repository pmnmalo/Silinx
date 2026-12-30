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
import { partDef, partDefOf, partPins, chipType, withPinout } from './circuit-parts.js';
import { LANGUAGE_FIELDS, fieldsLanguage, languageFields, languageName } from './preferred-language.js';
import { mcuBoard } from './bench-doc.js';
import { resolveBoard } from './devices.js';
import { resourceOfPin } from './pin-board.js';
import { readPins } from './constraints-format.js';
import { planPins } from './pin-planning.js';
import { folderBase } from './import-source.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/parts.js';
import { chipDevice } from './bench-shape.js';

const lc = (s) => String(s ?? '').toLowerCase();
const UP = (s) => String(s ?? '').toUpperCase();

// an FPGA's bench part (its definition `d`): a board of no microcontroller, or a device's own chip (#6840)
const fpgaDef = (d) => (d?.kind === 'chip' && !mcuBoard(d.board)) || (d?.kind === 'board' && !!d.board && !mcuBoard(d.board));   // (a microcontroller's chip a processor device, #7675)
/** Whether the part `p` of a bench is an FPGA device (a board, or a device's own chip, #6840) that Change… changes. */
export const isFpgaDevice = (p) => !!p && fpgaDef(partDefOf(p));

/** The board (its id) of an FPGA device's part, or null (a device's own chip). */
export const partBoard = (p) => partDefOf(p)?.board ?? null;
/** What an FPGA device's default name comes of (#7604, decision 3): its board's id, else its own chip's part (xc3s250e, its
 *  name when placed, #7658, #7675), for followName. */
export const nameBase = (p) => partBoard(p) ?? (partDefOf(p)?.kind === 'chip' ? String(partDefOf(p).device).toLowerCase() : null);

/** A device's own target (its board and variant, or its chip's device): its language alone changed. */
export const ownTarget = (p) => (partBoard(p) ? { board: partBoard(p), variant: p.variant ?? null } : { device: chipDevice(p.type) });

/** The target of a Change… resolved (#7604, decision 1: any FPGA, as New Project and Design Properties choose it): a board
 *  (`board`, its variant `variant` or the one of its device's `part`), or with none a device (`device`: { part, package,
 *  speed }) on its own chip (#6840). { board (resolveBoard's, with its device and resources; null: a chip), device,
 *  variant, part (its bench part's definition) }, or { error }. */
export function resolveTarget({ board = null, variant = null, part = null, device = null } = {}) {
  if (!board) {
    const t = device?.part && device?.package ? chipType(device.part, device.package) : null, d = t ? partDef(t) : null;
    if (!d) return { error: `no FPGA ${device?.part ? `${UP(device.part)} in a ${UP(device.package)} package` : 'device'} to place on the bench (list_devices)` };
    return { board: null, device: { ...device }, variant: null, part: d };
  }
  const r = resolveBoard(board, { variant: variant ?? undefined, part: part ?? undefined });
  if (!r || mcuBoard(board)) return { error: `'${board}' is no FPGA board (list_devices)` };
  if (variant != null && String(r.variant?.id) !== String(variant)) return { error: `the ${r.board.name} has no variant '${variant}' (${(r.board.variants ?? []).map((v) => v.id).join(', ') || 'none'})` };
  if (part && lc(r.device.part) !== lc(part)) return { error: `the ${r.board.name} has no ${UP(part)} (${(r.board.variants ?? []).map((v) => UP(v.device.part)).join(', ') || UP(r.device.part)})` };
  const d = BOARD_PARTS.find((x) => x.board === r.board.id && fpgaDef(x)) ?? partDef(chipType(r.device.part, r.device.package));
  if (!d) return { error: `the ${r.board.name} has no part on the bench` };
  return { board: { ...r.board, device: r.device, resources: r.resources }, device: r.device, variant: r.variant?.id != null && r.board.variants?.length > 1 ? String(r.variant.id) : null, part: d };
}

// ------------------------------------------------------------------ connectors

// a board's connector pins as its bench part names them (JA1…): Map name → package pin, upper case
// (its connectors' pins: its own I/O's, #8931, not)
const pinLocs = (board) => new Map(((board && BOARD_PARTS.find((x) => x.board === board)?.pins) || []).filter((q) => q.loc && !q.onboard).map((q) => [UP(q.name), UP(q.loc)]));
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

// a processor board's one supply may be called VCC, its pins' own (a Pro Mini's, 5 V or 3.3 V, #10121): where the supply `name` of the
// board part `old` is on `now`, a board with a VCC or changed from one: the pins' own supply on the pins' own (an Uno's 5V and
// a Pro Mini's VCC), else one of its voltage; its point, or null (an Uno's 3V3 on a Pro Mini at 5 V: none)
function supplyOn(old, now, name) {
  const own = (p) => mcuBoard(partDefOf(p)?.board)?.vio, volts = (p) => partDefOf(p).pins.filter((q) => q.supply && q.dir === 'vcc');
  if (own(old) == null || own(now) == null) return null;
  const from = volts(old).find((q) => UP(q.name) === name), to = volts(now);
  if (!from || (name !== 'VCC' && !to.some((q) => q.name === 'VCC'))) return null;
  const q = (from.volts === own(old) && to.find((x) => x.volts === own(now))) || to.find((x) => x.volts === from.volts), at = q && partPins(now).find((x) => x.n === q.n);
  return at ? [at.x, at.y] : null;
}

// the wires of the bench `m` once its part `old` is `now` (the same id): a wire's end on a pin of `old` on the pin of
// `now` of the same name (an elbow added to keep it square), else the wire removed (#7604, decision 5); a microcontroller
// chip's pin by its board's pin's name (PB5 the Uno's D13, #7675); a board's supply with no pin of its name, on the
// one supplyOn gives (an Uno's 5V, a Pro Mini's VCC, #10121). { wires, moved, removed } (their counts).
export function movedWires(m, old, now) {
  const key = (p) => { const d = partDefOf(p); return d?.kind === 'chip' ? (q) => d.pins.find((x) => x.n === q.n)?.as ?? q.name : (q) => q.name; };
  const at = (p) => new Map(partPins(p).map((q) => [`${q.x},${q.y}`, key(p)(q)]));
  const byName = new Map(partPins(now).map((q) => [UP(key(now)(q)), [q.x, q.y]]));
  const before = at(old);
  let moved = 0, removed = 0;
  const wires = [];
  for (const w of m.wires ?? []) {
    const pts = w.points.map((q) => [...q]);
    let gone = false, changed = false;
    // (its last end first: an elbow added at its first end moves the points after it, #7675)
    for (const end of [pts.length - 1, 0]) {
      const name = before.get(`${pts[end][0]},${pts[end][1]}`);
      if (name == null) continue;
      const to = byName.get(UP(name)) ?? supplyOn(old, now, UP(name));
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

/** The name a device keeps (#7604, decision 3): its own, unless it is its old board's default (basys2; `base(board)` its
 *  default name, a processor's uno), which follows the new board (nexys2; a name `taken` (lower case) adds _2…). */
export function followName(label, from, to, taken = [], base0 = folderBase) {
  if (!from || lc(label) !== lc(base0(from))) return label;
  const base = base0(to), used = new Set(taken.map(lc).filter((x) => x !== lc(label)));
  if (!used.has(lc(base))) return base;
  let i = 2;
  while (used.has(lc(`${base}_${i}`))) i++;
  return `${base}_${i}`;
}

/** The path `path` once the folder `from` is `to` (a device's folder renamed with its board): itself when it is not in it. */
export const movedPath = (path, from, to) => (from && to && from !== to && String(path).startsWith(`${from}/`) ? to + String(path).slice(from.length) : path);

/** The constraints path `path` of a device in the format of the device `device` (uart.ucf → uart.xdc); itself when it is. */
export const constraintsFor = (path, device) => (path ? String(path).replace(/\.[^./]*$/, '') + constraintsExtOf(device) : path);

/** A part's language (an FPGA's: its part's, else `was`, a single device's project's): vhdl-93, vhdl-2008 or verilog. */
export const partLanguage = (p, was) => fieldsLanguage(p, was ?? 'vhdl-93');
const langFields = languageFields;

/**
 * The bench `m` with its FPGA device's part `id` the device `target` now (#7604; resolveTarget's: a board, or a device on
 * its own chip), in the language `lang` (vhdl-93, vhdl-2008 or verilog; default its own: its part's, else `wasLang`, a
 * single device's project's): { model, part (the new one), was (the old), target, lang (the new one when it changed, else
 * null), interfaces (remapInterfaces'), wires (movedWires' counts), cables (the ids removed), lines (what is said, a
 * WARNING for what could not be kept) } or { error }.
 */
export function changedBenchPart(m, id, target, { lang = null, wasLang = null } = {}) {
  const old = (m.parts ?? []).find((p) => p.id === id);
  if (!old) return { error: `no part ${id} on the bench` };
  if (!isFpgaDevice(old)) return { error: `${old.label || old.id} (${partDefOf(old)?.title ?? old.type}) is no FPGA device: Change… changes an FPGA board for another` };
  const t = resolveTarget(target);
  if (t.error) return t;
  const from = partBoard(old), name = String(old.label || old.id), was = partLanguage(old, wasLang), to = lang ?? was;
  const same = old.type === t.part.type && String(old.variant ?? '') === String(t.variant ?? '');
  if (same && to === was) return { error: `${name} is a ${t.part.title}${t.variant ? ` (${t.variant})` : ''} in ${languageName(was)} already` };
  const f = same ? { interfaces: old.interfaces ?? [], moved: [], removed: [], connectors: new Map() } : remapInterfaces(old.interfaces ?? [], from, t.board?.id);
  const keep = Object.fromEntries(Object.entries(old).filter(([k]) => !['type', 'variant', 'interfaces', 'constraints', ...(to !== was ? LANGUAGE_FIELDS : [])].includes(k)));
  const part = withPinout({ ...keep, type: t.part.type, ...(t.variant ? { variant: t.variant } : {}), ...(to !== was ? langFields(to) : {}),
    ...(old.constraints ? { constraints: constraintsFor(old.constraints, t.device) } : {}), ...(f.interfaces.length || old.interfaces ? { interfaces: f.interfaces } : {}) });
  // (the cables that reach a removed interface, removed with it)
  const ends = new Set(f.removed.map((x) => lc(`${name}.${x}`)));
  const cables = (m.cables ?? []).filter((c) => ends.has(lc(c.a)) || ends.has(lc(c.b)));
  const w = same ? { wires: m.wires, moved: 0, removed: 0 } : movedWires(m, old, part);
  const model = { ...m, parts: m.parts.map((p) => (p === old ? part : p)), wires: w.wires, ...(m.cables ? { cables: m.cables.filter((c) => !cables.includes(c)) } : {}) };
  const now = `${t.part.title}${t.variant ? ` (${t.variant})` : ''}`, lines = [];
  if (!same) lines.push(`${name}: its ${partDefOf(old)?.title ?? old.type} the ${now} now, where it was`);
  if (to !== was) lines.push(`${name}: its language ${languageName(to)} now`);
  for (const x of f.moved) lines.push(`${name}: its ${x.name} on the ${t.part.title}'s ${x.to} (its ${x.from} has not its pins)`);
  for (const x of f.removed) lines.push(`WARNING: ${name}: its ${x} removed, no connector of the ${t.part.title} has its pins${cables.some((c) => [c.a, c.b].some((e) => lc(e) === lc(`${name}.${x}`))) ? `, and its cable ${cables.filter((c) => [c.a, c.b].some((e) => lc(e) === lc(`${name}.${x}`))).map((c) => c.id).join(', ')}` : ''}`);
  const wireLines = [];
  if (w.moved) wireLines.push(`${name}: ${w.moved} wire(s) moved to the ${t.part.title}'s pins of the same names`);
  if (w.removed) wireLines.push(`WARNING: ${name}: ${w.removed} wire(s) removed, the ${t.part.title} has no pin of their names`);
  lines.push(...wireLines);
  return { model, part, was: old, target: t, same, lang: to !== was ? to : null, interfaces: f, wires: w, cables: cables.map((c) => c.id), lines, wireLines };
}

/** The bench of `r` (changedBenchPart's) with its part's language as it was (a single device's: its project's, #7191, which
 *  Design Properties then changes with its drawings' HDL). */
export function withOldLanguage(r) {
  const { lang, vhdlStandard, verilogStandard, ...rest } = r.part, old = Object.fromEntries(LANGUAGE_FIELDS.filter((k) => r.was[k] != null).map((k) => [k, r.was[k]]));
  return { ...r.model, parts: r.model.parts.map((p) => (p === r.part ? { ...rest, ...old } : p)) };
}

// ------------------------------------------------------------------ the constraints

/**
 * A device's constraints remapped onto its new board (#7604, decision 6): `text` its constraints (the old device
 * `fromDevice`'s format, or null), `from` / `to` the old and new boards (resolveTarget's board, or null for a device's own
 * chip), `connectors` (remapInterfaces': an interface's connector moved), `top`, `ports` and `generics` its module's (I/O
 * Pin Planning's). Each port bit on a pin the new board names as the old one did (a connector's JA2, a resource's led<0>),
 * then Auto-assign from Board for the others (by their names, then by direction), in the new device's format:
 * { text, kept (bits on a pin of the same name), auto (bits Auto-assign placed), unassigned (bits on no pin) }.
 */
export function remapConstraints({ text = null, fromDevice = null, from = null, to, connectors = new Map(), top, ports, generics = [] }) {
  const pins = {}, auto = planPins({ device: to.device, board: to, top, ports, generics, auto: true });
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
    // (two resources of the new board on the same pins, `shares`, the design's ports on both: theirs Auto-assign's, #8770)
    const names = new Set(locs.map(([net]) => lc(net).replace(/<.*$/, '')));
    const both = new Set(to.resources.filter((r) => r.shares && names.has(lc(r.name)) && names.has(lc(r.shares))).flatMap((r) => [r.name, r.shares]));
    for (const [net, loc] of locs) {
      // (a pin its display had `before`, in a project made then: the same digit's)
      const old = from?.resources.find((r) => lc(r.name) === lc(net).replace(/<.*$/, '') && r.before?.includes(loc));
      const r = old ? { res: old, idx: old.before.indexOf(loc) } : from ? resourceOfPin(from, loc, net) : null;
      // (on no part of the old board, or of a device on its own chip, which has none: Auto-assign's, #11829)
      if (!r || both.has(r.res.name)) continue;
      const res = to.resources.find((y) => lc(y.name) === lc(r.res.name));
      // (a header's whose board's own come first, `first`: the pin Auto-assign gives that bit, at the level of the top's generics, #10451)
      const own = res?.first && auto.assignments[`${lc(r.res.name)}<${(r.res.at ?? 0) + r.idx}>`]?.loc;
      // (from a spare part's pin, #10932: sw<4>, the part's fifth)
      const k = (r.res.at ?? 0) + r.idx;
      if (own || res?.pins[k]) put(net, UP(own || res.pins[k]));
    }
  }
  // (Auto-assign for the others: its pins taken by a kept bit given up)
  const taken = new Set(Object.values(pins));
  const off = Object.fromEntries(Object.entries(auto.assignments).filter(([net, x]) => !Object.hasOwn(pins, net) && taken.has(UP(x.loc))).map(([net]) => [net, '']));
  const r = planPins({ device: to.device, board: to, top, ports, generics, auto: true, pins: { ...off, ...pins } });
  const kept = Object.keys(pins);
  return { text: r.text, kept, auto: Object.keys(r.assignments).filter((n) => !kept.includes(n)), unassigned: r.unassigned };
}

/** A device made its own chip's (no board: a board's pin names mean nothing there): its constraints kept, said, as Design
 *  Properties says it (`oldPath` its file, `path` the new format's). */
export const chipConstraintsLine = (label, oldPath, path, device) => (oldPath === path ? `WARNING: check the pin locations in ${path} — they must exist on the ${UP(device.package)} package.`
  : `WARNING: ${label}: ${oldPath} not converted to ${path} (I/O Pin Planning)`);

/** A device made its own chip's pins chosen by Silinx (#8078, core/chip-bench.js chosenPins' `c`: { constraints, missing }),
 *  said: its file `path` (`oldPath` before) written for the chip `device`, the bits left on no pin a WARNING. */
export function chipPinsLines(label, path, c, device, oldPath = path) {
  const title = `${UP(device.part)} ${UP(device.package)}`, n = Object.keys(c.constraints.assignments).length;
  return [`${label}: ${path} written for the ${title}: ${n} I/O(s) on pins chosen by Silinx among its free I/O pins (its pins of before another package's); change them in I/O Pin Planning`,
    ...(c.missing.length ? [`WARNING: ${label}: no pin Silinx knows of the ${title} for ${c.missing.join(', ')} (I/O Pin Planning)`] : []),
    ...(oldPath !== path ? [`${label}: ${oldPath} kept, no longer its constraints file`] : [])];
}

/** What remapConstraints did, said: its lines (the bits left on no pin a WARNING). */
export function constraintsLines(name, path, r, boardName) {
  return [`${name}: ${path} written for the ${boardName}: ${r.kept.length} I/O(s) on the pins of the same names, ${r.auto.length} by Auto-assign from Board`,
    ...(r.unassigned.length ? [`WARNING: ${name}: no pin of the ${boardName} for ${r.unassigned.join(', ')} (I/O Pin Planning)`] : [])];
}
