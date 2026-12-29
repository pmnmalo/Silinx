// Silinx - an arrayed instance (#3755), as ISE's schematic makes one: a module's instance named with a range, reg(3:0)
// (or reg[3:0]), is that many copies of its module, reg_3 … reg_0. Each pin of width w connected to a net of N × w bits
// (N copies) takes its slice of the net for each copy, the copy of index i the bits of its place from the net's low end
// (reg(3:0)'s D on D(3:0): reg_i's D is D(i)); a pin connected to a net of w bits is shared by every copy (a clock, an
// enable). The generated VHDL and Verilog write the copies one by one (core/schdoc-hdl-more.js). An output shared by
// the copies drives its net N times: an error. Isomorphic (no DOM).

const RANGE = /^([A-Za-z][A-Za-z0-9_]*)\s*[([]\s*(\d+)\s*:\s*(\d+)\s*[)\]]$/;
export const MAX_COPIES = 1024;

/** An instance name with a range: { base, msb, lsb, n, indices (msb first) }, else null. */
export function arrayName(name) {
  const m = RANGE.exec(String(name ?? '').trim());
  if (!m) return null;
  const msb = +m[2], lsb = +m[3], n = Math.abs(msb - lsb) + 1;
  if (n > MAX_COPIES) return null;
  const step = msb >= lsb ? -1 : 1;
  return { base: m[1], msb, lsb, n, indices: Array.from({ length: n }, (_, k) => msb + k * step) };
}

/** Is `name` one with a range that makes no array: one copy, reg(2:2), or more than MAX_COPIES (#10823)? */
export const noArray = name => RANGE.test(String(name ?? '').trim()) && !(arrayName(name)?.n > 1);

/** The array of an instance (a module's, named with a range of 2 copies or more), else null. */
export function arrayOf(sym) {
  if (sym?.type !== 'module') return null;
  const a = arrayName(sym.name);
  return a && a.n > 1 ? a : null;
}

/** The name of copy `i` of an array: reg_3. */
export const copyName = (a, i) => `${a.base}_${i}`;

/** The names an instance has in the HDL: its own, or its copies' (reg_3 … reg_0) for an array. */
export const instanceLabels = sym => { const a = arrayOf(sym); return a ? a.indices.map(i => copyName(a, i)) : [String(sym.name)]; };

/** Check Schematic's errors of the instances of `symbols` whose name another one has, an array's its copies' as the HDL has
 *  them (#10791: r_1 beside r(1:0)), the first one repeated said; nk(name): a name as it is compared in the language. */
export function repeatedInstances(symbols, nk) {
  const seen = new Map(), out = [];
  for (const s of symbols) {
    const labels = instanceLabels(s), again = labels.find(l => seen.has(nk(l))), other = again && seen.get(nk(again));
    if (other) {
      const arr = arrayOf(other) ? other : arrayOf(s) ? s : null, same = nk(other.name) === nk(s.name);
      out.push({ severity: 'error', message: same || !arr ? `duplicate instance name '${s.name}'` : `duplicate instance name '${again}': a copy of ${arr.name} has it`, ref: { kind: 'symbol', id: s.id }, x: s.x, y: s.y });
    }
    for (const l of labels) seen.set(nk(l), s);
  }
  return out;
}

/** The pins of an instance marked shared by its copies (#3966, its Properties' Shared pins, params.shared: ['C', 'CE']):
 *  their names, lower case (matched whatever their case). Only an input is shared (#4053): a mark on another pin is
 *  ignored (isSharedPin). */
export const sharedPins = sym => new Set((Array.isArray(sym?.params?.shared) ? sym.params.shared : []).map(n => String(n).toLowerCase()));

/** An instance's Shared pins for a list of pin names (#3966, the MCP's shared): { names } in its pins' order and case
 *  ([] none), or { error } naming a pin it does not have, or one not an input (#4053). */
export const isSharedPin = (marked, p) => p.dir === 'in' && marked.has(String(p.name).toLowerCase());

export function sharedList(pins, names) {
  const want = new Set((names || []).map(n => String(n).trim().toLowerCase())), have = new Set(pins.map(p => p.name.toLowerCase()));
  const bad = (names || []).filter(n => !have.has(String(n).trim().toLowerCase()));
  if (bad.length) return { error: `Shared pins: no pin ${bad.join(', ')} (its pins: ${pins.map(p => p.name).join(', ')})` };
  // (an output or a bidirectional pin: each copy would drive its net, #4053)
  const notIn = pins.filter(p => want.has(p.name.toLowerCase()) && p.dir !== 'in').map(p => p.name);
  if (notIn.length) return { error: `Shared pins: ${notIn.join(', ')} not ${notIn.length > 1 ? 'inputs' : 'an input'}: only an input is shared by the copies` };
  return { names: pins.filter(p => want.has(p.name.toLowerCase())).map(p => p.name) };
}

/**
 * The widths of a net's arrayed pins (netlist(), each endpoint { kind, dir, width, arr, shared }): the instance's width
 * defines its pins' (#4451), each pin sliced over the copies, N × w bits (set on the endpoint, with sliced: true), its
 * net adapting to it (its wires, a name with no range); unless the net's width is fixed elsewhere (otherWidths, its I/O
 * markers' and labels', and its other pins') and is not N × w: there, a pin as wide as that fixed width is shared by
 * the copies (autoShared: true, said in a warning, sharedWarning), one of another width left as it is (the width
 * mismatch). A pin marked shared (#3966) is never sliced: on a net of another width it is an error (misfit: true, its
 * width left out of the net's); only an input is marked (#4053). Returns the endpoints in error: the shared arrayed
 * outputs (each copy driving the net), the misfit shared pins.
 */
export function sliceArrayed(eps, otherWidths) {
  const arr = eps.filter(e => e.kind === 'pin' && e.arr > 1);
  if (!arr.length) return [];
  const fixed = [...otherWidths, ...eps.filter(e => !arr.includes(e) && e.kind === 'pin').map(e => e.width)].filter(w => typeof w === 'number');
  for (const e of arr) {
    if (e.shared) continue;
    const wide = (e.width || 1) * e.arr;
    if (!fixed.length || fixed.includes(wide)) { e.width = wide; e.sliced = true; } else if (fixed.every(w => w === (e.width || 1))) e.autoShared = true;
  }
  // (a pin marked shared: the net's other widths, its slices' too, its own)
  const all = [...otherWidths, ...eps.filter(e => e.kind === 'pin').map(e => e.width)].filter(w => typeof w === 'number');
  for (const e of arr.filter(x => x.shared)) {
    const rest = [...all]; rest.splice(rest.indexOf(e.width), 1);
    if (rest.some(w => w !== e.width)) e.misfit = true;
  }
  return arr.filter(e => (e.dir === 'out' && !e.sliced) || e.misfit);
}

/** The warning of an arrayed pin sliceArrayed shared by the copies on its own (autoShared, #4451): an input on a net
 *  whose width is fixed elsewhere at the pin's (inst its instance's name, net the net's { name, width }). */
export const sharedWarning = (e, inst, net) => `${inst}: pin ${e.pin} is shared by its ${e.arr} copies: its net '${net.name}' is ${net.width} bit${net.width > 1 ? 's' : ''} wide; tick it in Shared pins, or connect it to a ${e.arr * e.width}-bit bus`;

/** A pin's width on its net (netlist()'s pinNet): an arrayed instance's sliced pin N × w (#4451), else the pin's own;
 *  `fallback` (the symbol's pin width) when the net does not have it. */
export const pinWidthOn = (net, symId, pin, fallback) => net?.endpoints?.find(e => e.kind === 'pin' && e.sym === symId && e.pin === pin)?.width ?? fallback;

/** The error of an arrayed pin sliceArrayed returned: a shared output, or an input marked shared on a net of another
 *  width (inst its instance's name, net the net's { name, width }). */
export function arrayedError(e, inst, net) {
  if (e.dir === 'out') return `${inst}: output ${e.pin} of its ${e.arr} copies drives the ${net.width}-bit net '${net.name}': connect it to a ${e.arr * e.width}-bit bus`;
  return `${inst}: pin ${e.pin} is shared by its ${e.arr} copies, but its net '${net.name}' is ${net.width} bits wide: connect it to a ${e.width}-bit net, or untick it in Shared pins`;
}

/** The HDL slice of copy number k (0: the low end) of a pin `w` bits wide on a net whose signal is `name`, its bits
 *  from `off` (its low index). */
export function sliceOf(name, off, k, w, vhdl) {
  const lo = off + k * w, hi = lo + w - 1;
  return vhdl ? (w === 1 ? `${name}(${lo})` : `${name}(${hi} downto ${lo})`) : (w === 1 ? `${name}[${lo}]` : `${name}[${hi}:${lo}]`);
}

/** An instance's width (#3950): its number of copies, 1 when it is not named with a range. */
export const arrayWidth = name => arrayName(name)?.n ?? 1;

/**
 * An instance's name for a width (#3950, its Properties' Width): { name } (reg(7:0) for 8, reg for 1, its base kept;
 * the name as it is when its width is already that), or { error } (not an integer from 1 to 1024).
 */
export function withArrayWidth(name, width) {
  const n = Number(width), cur = String(name ?? '').trim();
  if (!Number.isInteger(n) || n < 1 || n > MAX_COPIES) return { error: `Width ${String(width).trim() || '(empty)'}: a whole number from 1 to ${MAX_COPIES}` };
  if (n === arrayWidth(cur)) return { name: cur };
  const base = arrayName(cur)?.base ?? cur;
  return { name: n === 1 ? base : `${base}(${n - 1}:0)` };
}

/**
 * The symbol of an arrayed instance as drawn (#3950): each pin sliced over its copies a bus of N × w bits, its name
 * with its range, D(7:0), when its side of the box has room; a pin on a net of its own width (nl, the netlist), shared
 * by the copies, as it is, and one marked shared (#3966) whatever its net; a pin not connected yet a bus. Its title with the number of copies, REG1bit ×8. The def
 * itself when it is not an array (its pins' places never change: only their widths and names as drawn).
 */
export function arrayedDef(sym, def, nl) {
  const a = arrayOf(sym);
  if (!a || !def?.pins) return def;
  const marked = sharedPins(sym);
  const shared = p => {
    if (isSharedPin(marked, p)) return true;   // (marked shared, #3966: a single pin whatever its net; an input, #4053)
    const net = nl?.pinNet?.get(`${sym.id}/${p.name}`);
    const connected = !!net && ((net.endpoints?.length || 0) > 1 || net.labels?.length > 0);   // (its own net alone: open)
    return connected && !net.endpoints.some(e => e.sym === sym.id && e.pin === p.name && e.sliced);
  };
  const pins = def.pins.map(p => (shared(p) ? p : { ...p, width: (p.width || 1) * a.n, sliced: true }));
  // (a name with its range only when the names of every row, left and right, still fit the body: 6.2 px a letter, 3.2
  // a narrow one, a bracket, a colon; the top and bottom ones when the names of that side fit its width)
  const label = p => (p.sliced ? `${p.name}(${p.width - 1}:0)` : p.name);
  const len = p => [...label(p)].reduce((n, c) => n + (/[()[\]:.,;|!il1]/.test(c) ? 3.2 : 6.2), 0) + (p.clock ? 8 : 0);
  const row = y => pins.filter(p => (p.side === 'W' || p.side === 'E') && p.y === y).reduce((n, p) => n + len(p) + 4, 0);
  const across = side => pins.filter(p => p.side === side).reduce((n, p) => n + len(p) + 4, 0);
  const fits = pins.every(p => row(p.y) <= def.body.w) && across('N') <= def.body.w && across('S') <= def.body.w;
  return { ...def, pins: pins.map(p => (p.sliced && fits ? { ...p, label: label(p) } : p)), title: `${def.title} ×${a.n}`, copies: a.n };
}
