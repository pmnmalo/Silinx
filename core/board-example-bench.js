// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA example's project on a board that has not all the example needs (#10324; Pedro: "limit the example to the board
// resources or else add external resources (LEDs, 7-segment displays, etc.)"): its bench the board and, wired to the header
// pins the board's constraints give the example's ports, the parts the board lacks: an LED on each bit of `led`, a logic
// switch on each of `sw` (a slide switch to GND, pulled up, where on is '0'), a push button on each of `btn` (pulled to its level when released),
// 7-segment displays (common anode) on `seg`, `dp` and `an`, their digit enables, active low, through a 7404; powered from
// the board's own 3V3 and GND pins, from a supply where its headers have no 3V3. None for a port on the board's own part,
// on no pin, or for an LED beyond the board's own that the top keeps to (LED_COUNT, #10321). A board that has them all: its
// bench as before, the board alone. Each part is labelled with its port (led[6]: core/circuit-io.js), as a bare chip's
// (core/chip-bench.js). Shared by the server's New Project (server/project-create.js), the browser edition's
// (web/js/project-store.js) and so the MCP's. The project's board changed (Design Properties, Change…): the bench made again
// for the new board while it is still the one made here (untouchedBench, benchMadeAgain). Isomorphic module.
import { normalizeCircuit } from './circuit.js';
import { partPins, partDefOf } from './circuit-parts.js';
import { portBits, SEG_PIN, COM, chainDigits } from './chip-bench.js';
import { fpgaBoardPart } from './project-bench.js';
import { boardGenericValues, boardLedCount } from './board-generics.js';
import { addStyledWire } from './circuit-route.js';
import { resolveBoard } from './devices.js';
import { hdlLanguageOf } from './preferred-language.js';
import { BENCH_PATH } from './bench-doc.js';
import { systemOnBench } from './project-devices.js';
import { topGenerics, ucfPort } from './board-constraints.js';
import { readPins } from './constraints-format.js';

// the 7404's inverters: [input, output] pins
const GATES = [[1, 2], [3, 4], [5, 6], [9, 8], [11, 10], [13, 12]];

/** The bits of the top's `ports` (ucfPort's) that a part is needed for on the board `resolved` (resolveBoard's), their pins
 *  `locs` ({ 'led<6>': '51' }): [{ port, key, label, loc }], those on a header's pin that no part of the board's own is on.
 *  `generics`: the top's generics' names. */
function missingBits(resolved, part, ports, locs, generics = []) {
  const pins = partDefOf(part)?.pins ?? [], res = resolved.resources, up = (x) => String(x).toUpperCase();
  const header = new Set(pins.filter((p) => p.loc && !p.onboard).map((p) => up(p.loc)));
  // (the board's own: drawn on it, or the LEDs its board data puts first, whose lines go to a header too)
  const own = new Set([...pins.filter((p) => p.loc && p.onboard).map((p) => up(p.loc)),
    ...res.filter((r) => r.first).flatMap((r) => res.find((x) => x.name === r.first && !x.place)?.pins ?? []).map(up)]);
  const keeps = generics.some((g) => /^LED_COUNT$/i.test(g)) ? boardLedCount(resolved) : 8;
  const bits = ports.filter((p) => /^(led|sw|btn|seg|dp|an)$/i.test(p.name)).flatMap((p) => portBits(p).map((b, i) => ({ port: p.name.toLowerCase(), i, ...b, loc: locs[b.key] })))
    .filter((b) => b.loc && header.has(up(b.loc)) && !own.has(up(b.loc)) && !(b.port === 'led' && b.i >= keeps));
  // (a display is its segments and its digit enables: none with one of them alone)
  const all = (n) => bits.some((b) => b.port === n), shown = all('seg') && all('an');
  // (a bus of which the board has the first bits: each part named alone, led4, no bus led with no bit 0)
  const whole = (b) => bits.some((x) => x.port === b.port && x.i === 0);
  return bits.filter((b) => shown || !/^(seg|dp|an)$/.test(b.port)).map((b) => (whole(b) ? b : { ...b, label: `${b.port}${b.i}` }));
}

/** The bench: the board's part `part` (at 0, 0) and the parts for `bits` (missingBits') wired to it; levels: { btn, sw, led }
 *  true where the port's buttons, switches and LEDs are active low. The circuit's model. */
function boardCircuit(part, bits, levels = {}, { lang = 'vhdl' } = {}) {
  const size = partDefOf(part).size, pins = partPins(part), defs = partDefOf(part).pins;
  const pinOf = (loc) => { const i = defs.findIndex((d) => d.loc && !d.onboard && d.loc.toUpperCase() === String(loc).toUpperCase()); return [pins[i].x, pins[i].y]; };
  const of = (port) => bits.filter((b) => b.port === port);
  const parts = [part], ids = {}, local = [], far = [];
  const put = (pre, type, x, y, more = {}) => { const p = { id: `${pre}${ids[pre] = (ids[pre] ?? 0) + 1}`, type, x, y, ...more }; parts.push(p); return p; };
  const top = Math.floor(size.y0), xL = Math.floor(size.x0) - 14, xR = Math.ceil(size.x1) + 14;
  const leds = of('led'), btns = of('btn'), segs = of('seg'), digits = of('an').reverse();   // (digit 0 the rightmost, as a board's)
  // (the board's 3V3 and GND pins; with no 3V3, a supply's, its − on the board's GND when a header has one)
  const rail = (dir, volts) => { const q = pins.find((p, i) => p.dir === dir && defs[i].supply && !defs[i].onboard && (volts == null || defs[i].volts === volts)); return q && [q.x, q.y]; };
  const v33 = rail('vcc', 3.3), gnd = rail('gnd'), needs = leds.length || btns.length || digits.length || (levels.sw && of('sw').length);
  const power = needs && !(v33 && gnd) ? put('P', 'supply', xR + 8, top - 12) : null;
  const plus = power ? [power.x, power.y] : v33, minus = power ? [power.x, power.y + 1] : gnd;
  // (each rail from the board to its first part, then from part to part: a header's pin has room for a wire or two; the
  // parts of a column joined straight, rails before the ports' wires)
  const rails = [], last = {};
  const toRail = (color, to) => {
    const from = last[color] ?? (color === 'red' ? plus : minus);
    (last[color] && from[0] === to[0] ? local : rails).push([color, from, to]);
    last[color] = to;
  };
  // the inputs, on the left
  [...of('sw'), ...btns].forEach((b, i) => {
    const y = top + 3 * i;
    if (b.port === 'sw' && levels.sw) {   // (on: '0'; off: its pull-up's '1', as a DIP switch's)
      const s = put('S', 'spdt', xL, y, { label: b.label }), r = put('R', 'pull-up', xL + 1, y + 1);
      local.push(['black', [r.x, r.y], [s.x + 1, s.y]]);
      far.push(['blue', [s.x + 1, s.y], pinOf(b.loc)]);
      toRail('black', [s.x + 2, s.y]);
      return;
    }
    if (b.port === 'sw') { const s = put('S', 'logic-switch', xL, y, { label: b.label }); far.push(['blue', [s.x, s.y], pinOf(b.loc)]); return; }
    const k = put('B', 'button', xL - 3, y, { label: b.label }), r = put('R', levels.btn ? 'pull-up' : 'pull-down', xL, y + 1);
    local.push(['black', [r.x, r.y], [xL, y]]);
    far.push(['blue', [xL, y], pinOf(b.loc)]);
    toRail(levels.btn ? 'black' : 'red', [k.x, k.y]);
  });
  // the LEDs, on the right
  leds.forEach((b, i) => {
    const y = top + 3 * i, d = put('D', 'led', xR, y, { label: b.label });
    // (active low: from + to the pin, turned round)
    const [pin, end] = levels.led ? [[d.x + 1, y], [d.x, y]] : [[d.x, y], [d.x + 1, y]];
    far.push(['blue', pin, pinOf(b.loc)]);
    toRail(levels.led ? 'red' : 'black', end);
  });
  // the displays, under the LEDs: their digit enables through the 7404
  if (segs.length && digits.length) {
    const y = top + Math.max(3 * leds.length, 0) + 12, x0 = xR + 10, names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const lines = [...segs.filter((b) => b.i < 7).map((b) => ({ ...b, pin: SEG_PIN[names[b.i]] })), ...of('dp').map((b) => ({ ...b, pin: SEG_PIN.dp }))];
    const at = (d, n) => { const q = partPins(d).find((p) => p.n === n); return [q.x, q.y]; };
    const shown = digits.map((b, k) => put('DS', 'seg7-ca', x0 + 7 * k, y, { label: `digit${b.i}` }));
    local.push(...chainDigits(shown, lines.map((l) => l.pin)).map((w) => ['blue', ...w]));
    for (const l of lines) far.push(['blue', at(shown[0], l.pin), pinOf(l.loc)]);
    const u = put('U', '7404', x0, y + 14);
    toRail('red', at(u, 14));
    toRail('black', at(u, 7));
    digits.forEach((b, k) => far.push(['blue', at(u, GATES[k][1]), at(shown[k], COM)], ['blue', pinOf(b.loc), at(u, GATES[k][0])]));
  }
  if (power && gnd) rails.push(['black', minus, gnd]);
  const bare = normalizeCircuit({ name: 'bench', lang, wireStyle: 'orthogonal', parts, wires: local.map(([color, ...points], i) => ({ id: `w${i + 1}`, points, color })) });
  return routed(bare, [...rails, ...far]);
}

// the wires `far` ([colour, from, to]) added to the circuit `m`, routed; one left with no clear path (a pin boxed in by the wires
// before it) is routed first in the next try: the fewest such wires of a few tries
function routed(m, far, tries = 3) {
  let best = null, order = far;
  for (let k = 0; k < tries && best?.straight !== 0; k++) {
    let c = m;
    const boxed = [];
    for (const w of order) {
      const r = addStyledWire(c, { color: w[0], from: w[1], to: w[2] });
      if (r.error) throw new Error(r.error);
      if (r.warning) boxed.push(w);
      c = r.model;
    }
    if (!best || boxed.length < best.straight) best = { model: c, straight: boxed.length };
    order = [...boxed, ...order.filter((w) => !boxed.includes(w))];
  }
  return best.model;
}

/** The bench of an FPGA example's project `pj` (its silinx.json, its board another part than the example's or the same) of
 *  these files ({ path: text }: its HDL): its text, or null (no board, nothing missing on it, a top that does not elaborate:
 *  the board alone, core/project-bench.js missingBench). Its pins those New Project writes in its constraints, or those of
 *  `constraints`, a constraints file's text in the device's format. */
export const exampleBoardBench = async (pj, files, opts) => (await boardBench(pj, files, opts))?.text ?? null;

// exampleBoardBench's text and whether the pins it was made on are those New Project gives: { text (or null), ownPins }; null: no board, or a top that does not elaborate
async function boardBench(pj, files, { constraints = null } = {}) {
  const part = pj.board && pj.top ? fpgaBoardPart(pj.board, pj.device) : null, resolved = part && resolveBoard(pj.board, { part: pj.device?.part });
  if (!resolved) return null;
  const sources = (pj.files || []).filter((f) => f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang) && typeof files[f.path] === 'string').map((f) => ({ path: f.path, lang: f.lang, text: files[f.path] }));
  const [{ compile, elaborate }, { primitiveSources }, { boardAutoAssign }] = await Promise.all([import('./compile.js'), import('./unisim.js'), import('../packages/silinx-fpga/src/parts.js')]);
  let top;
  try { top = elaborate(compile([...primitiveSources(sources), ...sources]), pj.top)?.top; } catch { return null; }
  if (!top) return null;
  const ports = top.ports.map(ucfPort), generics = topGenerics(top);
  const locsOf = ({ assignments }) => Object.fromEntries(Object.entries(assignments).filter(([, a]) => a.loc).map(([k, a]) => [k, a.loc.toUpperCase()]));
  const own = locsOf(boardAutoAssign(ports, { ...resolved.board, device: resolved.device, resources: resolved.resources }, { byDirection: true, generics }));
  let locs = own;
  if (constraints != null) try { locs = locsOf(readPins(resolved.device, constraints, { ports })); } catch { return null; }
  const nets = Object.keys({ ...own, ...locs });
  const ownPins = nets.every((k) => own[k] === locs[k]), bits = missingBits(resolved, part, ports, locs, generics);
  if (!bits.length) return { text: null, ownPins };
  // (a level the top takes as a generic: the board's own parts'; one it does not, gates' switches: its port's own resource's, whose
  // inverter the drawing got, core/example-levels.js)
  const values = boardGenericValues(resolved);
  const low = (port) => { const n = `${port.toUpperCase()}_LOW`; return !!(generics.some((g) => g.toUpperCase() === n) ? values[n] : resolved.resources.find((x) => x.name === port)?.extra?.activeLow); };
  const m = boardCircuit(part, bits, { led: low('led'), btn: low('btn'), sw: low('sw') }, { lang: hdlLanguageOf(pj) });
  return { text: `${JSON.stringify(m, null, 2)}\n`, ownPins };
}

// the parts by their ports, as the line says them
const SAID = [['sw', 'switches'], ['btn', 'buttons'], ['led', 'LEDs'], ['digit', 'a 7-segment display']];

/** What an example's bench holds around its board, said (the console's line, the MCP's), or null: the board alone, or no
 *  FPGA board's. `m` the bench's model. */
export function boardBenchLine(m) {
  const board = m?.parts?.find((p) => partDefOf(p)?.kind === 'board');
  if (!board) return null;
  const has = SAID.filter(([port]) => m.parts.some((p) => p !== board && new RegExp(`^${port}(\\[?\\d|$)`).test(p.label ?? ''))).map(([, what]) => what);
  return has.length ? `its bench bench.circ.json: the ${partDefOf(board).title} and, wired to its header pins, what the example uses and the board lacks: ${has.join(', ')}` : null;
}

// ------------------------------------------------------------------ another board chosen for the project

const isBoard = (p) => partDefOf(p)?.kind === 'board';
const LANGUAGE = ['lang', 'vhdlStandard', 'verilogStandard'];
// (where the board's part is and what it is; its other fields, its device's name and settings, no part of the comparison)
const PLACE = ['id', 'type', 'variant', 'x', 'y', 'rot', 'mirror', 'interfaces', 'pinout'];
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const read = (text) => { try { return normalizeCircuit(JSON.parse(text)); } catch { return null; } };
// a bench as it is compared: its language and its device's name and settings aside
const compared = (m) => JSON.stringify(Object.entries({ ...without(m, LANGUAGE), parts: m.parts.map((p) => (isBoard(p) ? Object.fromEntries(PLACE.filter((k) => p[k] != null).map((k) => [k, p[k]])) : p)) }).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Whether the bench `text` of the project `pj` (its silinx.json, `files` its HDL and its constraints, { path: text }) is
 *  still the one exampleBoardBench makes for its board (#10324: no part or wire moved, added or taken off): { settings (its device's, to
 *  keep), ownPins (its constraints' pins are still those New Project gives) }, or null. The board alone: null, as nothing says an example made it. */
export async function untouchedBench(text, pj, files) {
  const m = read(text);
  if (!m || m.parts.filter(isBoard).length !== 1 || m.parts.length < 2) return null;
  const now = compared(m), given = files[pj.constraints];
  // (on its constraints' pins; or on New Project's, its constraints changed since)
  const own = typeof given === 'string' ? await boardBench(pj, files, { constraints: given }) : null;
  const same = (made) => !!made?.text && compared(read(made.text)) === now;
  if (!same(own) && (own?.ownPins || !same(await boardBench(pj, files)))) return null;
  return { settings: without(m.parts.find(isBoard), PLACE), ownPins: own?.ownPins ?? true };
}

/** The bench `text`, its board's part the new one's already, made again for the project `pj` as it is now, on its
 *  constraints' pins; `was` untouchedBench's: { text, line (what is said) }, or null (no board on it, or the
 *  same as it is: another variant's). */
export async function benchMadeAgain(text, pj, files, was) {
  const m = read(text), board = m?.parts.find(isBoard);
  if (!board) return null;
  const made = await exampleBoardBench(pj, files, { constraints: files[pj.constraints] ?? null });
  const again = made ? JSON.parse(made) : { ...m, wires: [] }, part = { ...was.settings, ...board };
  const out = normalizeCircuit({ ...again, ...Object.fromEntries(LANGUAGE.filter((k) => m[k] != null).map((k) => [k, m[k]])), parts: [part, ...(made ? again.parts.filter((p) => !isBoard(p)) : [])] });
  if (JSON.stringify(out) === JSON.stringify(m)) return null;
  return { text: `${JSON.stringify(out, null, 2)}\n`, line: `${boardBenchLine(out) ?? `its bench ${BENCH_PATH}: the ${partDefOf(board).title} alone, which has all the example uses`}.` };
}

// what the two above read of the project `name` in the store `P`: { pj, bench, files }, or null (no board, no bench, several devices)
async function benchFiles(P, name) {
  const pj = await P.readProject(name), tree = await P.fileTree(name);
  if (!pj.board || systemOnBench(pj) || !tree.includes(BENCH_PATH)) return null;
  const files = {};
  for (const f of [...(pj.files ?? []).filter((x) => x.role !== 'sim').map((x) => x.path), pj.constraints]) if (f && tree.includes(f)) files[f] = await P.readFile(name, f);
  return { pj, bench: await P.readFile(name, BENCH_PATH), files };
}

/** The project `name`'s bench (in the store `P`), before its board changes: untouchedBench's. */
export async function exampleBenchOf(P, name) {
  const x = await benchFiles(P, name);
  return x && untouchedBench(x.bench, x.pj, x.files);
}

/** The project `name`'s bench made again and written, once its board has changed and its constraints are the new board's
 *  (`was` exampleBenchOf's, of before): the line said, or null. */
export async function remakeExampleBench(P, name, was) {
  const x = await benchFiles(P, name), r = x && await benchMadeAgain(x.bench, x.pj, x.files, was);
  if (!r) return null;
  await P.writeFile(name, BENCH_PATH, r.text);
  return r.line;
}
