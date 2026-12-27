// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA example's project with no evaluation board (#6898; Pedro: with no board chosen, a circuit around the device,
// with switches, LEDs, whatever the example needs to show it): its bench the device's chip (#6840) and, around it, what a
// board would give the example's top: a clock source on its clock input, at the frequency the design is written for (#11163), a logic switch on each switch input's bit, a
// push button on each button's (from +5 V, a pull-down on the chip's side), an LED on each output's bit (its cathode on
// GND), and 7-segment displays, common anode, when the top drives segments and digit enables (seg, dp, an: each digit's
// segments joined to the next one's, its common to its enable). Each part labelled with its port (sw[0], led[3]: the
// circuit's ports, core/circuit-io.js) and wired to the chip's pin the example's constraints give it (its LOC), when
// that pin is the chip's; one whose pin is not (another package) placed, not wired, and said. Inputs on the chip's left,
// outputs on its right, the displays beyond the LEDs; every wire's two ends alone join (core/circuit-net.js). The top's
// levels follow the parts, active high (BTN_LOW, SW_LOW, LED_LOW, AN_LOW false: core/board-generics.js). Shared by the
// server's New Project (server/projects.js), the browser edition's (web/js/project-store.js) and so the MCP's. Isomorphic
// module.
import { normalizeCircuit } from './circuit.js';
import { partPins, partDefOf, chipType } from './circuit-parts.js';
import { circuitNets } from './circuit-net.js';
import { setGenericDefaults, topFileOf } from './board-generics.js';
import { hdlLanguageOf } from './preferred-language.js';
import { writtenHz } from './bench-own-clock.js';
import { defaultPins, packagePins, boardClockPin } from './package-pins.js';
import { familyOf, findFamily } from './devices.js';

const CLOCK = /^(m?clk|clock|sys_?clk|clk_?in|osc)$/i;
const BUTTON = /^(btn|buttons?|keys?|push|rst|reset)/i;
const SEGMENTS = /^(seg|sseg|segs|segments)$/i, DOT = /^dp$/i, DIGITS = /^(an|anodes?)$/i;
// a 7-segment display's pins (core/circuit-parts.js sevenSeg): a…g, DP, its common
export const SEG_PIN = { a: 7, b: 6, c: 4, d: 2, e: 1, f: 9, g: 10, dp: 5 };
export const COM = 8;
// (the header that says a constraints file's pins Silinx's default ones, #8049)
const CHOSEN = 'Pins chosen by Silinx';
/** A bare chip's clock where its design and its constraints say none (Hz), as a run's (core/bench-build.js fpgaClock). */
const CHIP_HZ = 50e6;
/** The levels of a bench's parts, active high, as the top's generics' defaults (core/board-generics.js). */
export const BENCH_LEVELS = Object.freeze({ BTN_LOW: false, SW_LOW: false, LED_LOW: false, AN_LOW: false });

/** A port's bits: [{ key, label }] (key: the constraints' name, sw<0>; label: the circuit's port, sw[0]), lsb first. */
export function portBits(p) {
  if (p.msb == null && !(p.width > 1)) return [{ key: p.name, label: p.name }];
  const a = p.msb ?? p.width - 1, b = p.lsb ?? 0;
  return Array.from({ length: Math.abs(a - b) + 1 }, (_, k) => Math.min(a, b) + k).map((i) => ({ key: `${p.name}<${i}>`, label: `${p.name}[${i}]` }));
}

/** The wires that join the pins `pins` (their numbers) of each display of `shown` (seg7 parts, 7 apart, left to right) to the
 *  one before's: [[[x, y], …], …]. */
export function chainDigits(shown, pins) {
  return shown.slice(1).flatMap((d) => pins.map((n) => {
    const { x: px, y: py } = partPins(d).find((p) => p.n === n);
    // (a jog of its own row, above the top row or below the bottom one)
    const jog = py === d.y ? py + 1 + (px - d.x) : py - 1 - (px - d.x);
    return [[px, py], [px, jog], [px - 7, jog], [px - 7, py]];
  }));
}

/**
 * The parts and wires around the chip `chip` (a placed chip part at 0, 0) for the top's ports `ports` (core/board-constraints.js
 * ucfPort's), their pins `locs` ({ 'sw<0>': 'P11' }): { parts (the chip's first), wires, unwired: [label] (no pin of
 * the chip's for it) }. `hz`: its clock source's frequency (#11163).
 */
export function chipCircuit(chip, ports, locs, hz = CHIP_HZ) {
  const size = partDefOf(chip)?.size ?? { x0: 0, y0: 0, x1: 0, y1: 0 };
  const pinAt = new Map(partPins(chip).map((q) => [String(q.name).toUpperCase(), [q.x, q.y]]));
  const at = (key) => pinAt.get(String(locs[key] ?? '').toUpperCase()) ?? null;
  const parts = [chip], wires = [], unwired = [], ids = {};
  const id = (pre) => `${pre}${ids[pre] = (ids[pre] ?? 0) + 1}`;
  const wire = (color, ...points) => wires.push({ id: `w${wires.length + 1}`, points: points.filter((q, i) => !i || q[0] !== points[i - 1][0] || q[1] !== points[i - 1][1]), color });
  const ins = ports.filter((p) => p.dir === 'in'), outs = ports.filter((p) => p.dir === 'out');
  const seg = outs.find((p) => SEGMENTS.test(p.name)), digits = outs.find((p) => DIGITS.test(p.name));
  const shown = seg && digits ? [seg, digits, ...outs.filter((p) => DOT.test(p.name))] : [];
  const leds = outs.filter((p) => !shown.includes(p)).flatMap(portBits);
  const inBits = ins.flatMap((p) => portBits(p).map((b) => ({ ...b, kind: CLOCK.test(p.name) && !(p.width > 1) ? 'clock' : BUTTON.test(p.name) ? 'button' : 'switch' })));

  // the inputs, on the left: each its wire's own column between it and the chip
  const xL = size.x0 - inBits.length - 4, supL = [xL - 9, -4];
  // (a supply for the buttons' +5 V, the LEDs' GND: where there are some)
  if (inBits.some((b) => b.kind === 'button')) parts.push({ id: id('P'), type: 'supply', x: supL[0], y: supL[1] });
  inBits.forEach((b, i) => {
    const y = 3 * i, to = at(b.key), col = size.x0 - 2 - i;
    if (b.kind === 'button') {
      parts.push({ id: id('B'), type: 'button', x: xL - 3, y, label: b.label }, { id: id('R'), type: 'pull-down', x: xL, y: y + 1 });
      wire('black', [xL, y + 1], [xL, y]);
      wire('red', [xL - 3, y], [xL - 5, y], [xL - 5, supL[1]], supL);
    } else parts.push({ id: id(b.kind === 'clock' ? 'X' : 'S'), type: b.kind === 'clock' ? 'clock' : 'logic-switch', x: xL, y, label: b.label, ...(b.kind === 'clock' ? { hz } : {}) });
    if (to) wire('blue', [xL, y], [col, y], [col, to[1]], to); else unwired.push(b.label);
  });

  // the outputs, on the right: the LEDs, their cathodes on the right supply's GND
  const segWires = shown.length ? 7 + 1 + portBits(digits).length : 0, right = leds.length + segWires;
  const xR = size.x1 + right + 4, supR = [xR + 6, -right - 8];
  if (leds.length) parts.push({ id: id('P'), type: 'supply', x: supR[0], y: supR[1] });
  let r = 0;
  const toChip = (from, key, label, ry = null) => {
    const to = at(key), col = size.x1 + 2 + r++;
    if (!to) { unwired.push(label); return; }
    wire('blue', from, ...(ry == null ? [[col, from[1]]] : [[from[0], ry], [col, ry]]), [col, to[1]], to);
  };
  leds.forEach((b, i) => {
    const y = 3 * i;
    parts.push({ id: id('D'), type: 'led', x: xR, y, label: b.label });
    wire('black', [xR + 1, y], [xR + 3, y], [xR + 3, supR[1] + 1], [supR[0], supR[1] + 1]);
    toChip([xR, y], b.key, b.label);
  });
  // the displays, beyond the LEDs: the leftmost's (the highest digit's) segments wired to the chip, each next one's to the one before
  if (shown.length) {
    const segBits = portBits(seg), dp = shown.find((p) => DOT.test(p.name)), names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const lines = segBits.slice(0, 7).map((b, k) => ({ ...b, pin: SEG_PIN[names[k]] }));
    if (dp) lines.push({ ...portBits(dp)[0], pin: SEG_PIN.dp }); else if (segBits[7]) lines.push({ ...segBits[7], pin: SEG_PIN.dp });
    const xD = xR + 10, yB = Math.max(14, 3 * leds.length + 8);
    const pinOf = (x, n) => { const q = partPins({ type: 'seg7-ca', x, y: yB }).find((p) => p.n === n); return [q.x, q.y]; };
    // (digit 0 the rightmost, as on a board, #11256; the parts and their ids in the digits' order, digit 0 first)
    const row = portBits(digits).map((b, k, all) => ({ ...b, part: { id: id('DS'), type: 'seg7-ca', x: xD + 7 * (all.length - 1 - k), y: yB, label: `digit${k}` } }));
    parts.push(...row.map((b) => b.part));
    row.reverse().forEach((b, i) => {
      for (const l of lines) {
        if (!i) toChip(pinOf(b.part.x, l.pin), l.key, l.label, -2 - r);
        else for (const points of chainDigits([row[i - 1].part, b.part], [l.pin])) wire('blue', ...points);
      }
      toChip(pinOf(b.part.x, COM), b.key, b.label, -2 - r);
    });
  }
  return { parts, wires, unwired };
}

/** The frequency (Hz) of the clock a design is written for (#11163): its top's CLK_HZ (`params`, elaborated), else its clock's
 *  period in its constraints (`constraints` read), else CHIP_HZ. */
export function designHz(params, ports, constraints) {
  const clk = ports.find((p) => p.dir === 'in' && CLOCK.test(p.name) && !(p.width > 1))?.name;
  const ns = Number((constraints?.clocks ?? []).find((c) => c.net === clk)?.period);
  return writtenHz(params) ?? (ns > 0 ? Math.round(1e9 / ns) : CHIP_HZ);
}

/**
 * The bench of an FPGA example's project with no board (#6898): `pj` its silinx.json (its device's chip on it), `ports`
 * its top's (ucfPort's), `constraints` its constraints read ({ assignments: { 'sw<0>': { loc } } }), `sources` its HDL
 * ([{ path, lang, text }]), `params` its top's generics elaborated: { text (the bench's), top: { path, text } | null (the top with the parts' levels), line (the
 * console's), unwired }, or null (no chip for its device, no ports).
 */
export function chipBench(pj, chip, ports, constraints, sources = [], params = []) {
  if (!chip || !ports?.length) return null;
  const locs = Object.fromEntries(Object.entries(constraints?.assignments ?? {}).filter(([, a]) => a?.loc).map(([k, a]) => [k, a.loc]));
  const { parts, wires, unwired } = chipCircuit(chip, ports, locs, designHz(params, ports, constraints));
  const m = normalizeCircuit({ name: 'bench', lang: hdlLanguageOf(pj), parts, wires });
  const f = topFileOf(sources, pj.top), top = f ? setGenericDefaults(f.text, f.lang, BENCH_LEVELS) : null;
  return { text: `${JSON.stringify(m, null, 2)}\n`, top: top?.changed.length ? { path: f.path, text: top.text } : null, line: chipBenchLine(m), unwired };
}

/** What a bench made around a chip holds, said (the console's line, the MCP's): its chip, its parts on the top's ports,
 *  those not wired to it (their pins not its: why, and what to do, #8049; its pins chosen by Silinx, the pins it knows of
 *  the package all taken, #8120), its pins chosen by Silinx when its constraints' text `constraints` says so (#8049);
 *  null for a bench with no chip. */
export function chipBenchLine(m, constraints = null) {
  const chip = m?.parts?.find((p) => partDefOf(p)?.kind === 'chip');
  if (!chip) return null;
  const { nets, pinNet } = circuitNets(m), title = partDefOf(chip)?.title ?? chip.type;
  const onChip = new Set(nets.map((n, i) => (n.pins.some((q) => q.part === chip.id) ? i : -1)).filter((i) => i >= 0));
  const placed = m.parts.filter((p) => p !== chip && p.label);
  const unwired = placed.filter((p) => ![...pinNet].some(([k, i]) => k.startsWith(`${p.id}.`) && onChip.has(i))).map((p) => p.label);
  const chosen = String(constraints ?? '').includes(CHOSEN), known = chosen && unwired.length ? knownPins(chip) : null;
  return `its bench bench.circ.json: the ${title} and around it ${placed.length} part(s) on its ports, as a board would give them`
    // (why, and what to do, #8049: its constraints' pins another package's, an example's its own board's device's, on a
    // package whose free I/O pins Silinx knows not, core/package-pins.js)
    + (!unwired.length ? ''
      : known ? `; not wired, the ${known.count} pin(s) Silinx knows of the ${title} (${known.from === 'description' ? 'its device description\'s' : known.from === 'package file' ? 'its package file\'s' : `those the ${known.from} wires`}) all taken: ${unwired.join(', ')}; place them in I/O Pin Planning, then wire them to the chip's pins`
        : `; not wired, its constraints placing them on no pin of the ${title} (an example's pins are its own board's device's): ${unwired.join(', ')}; place them in I/O Pin Planning, then wire them to the chip's pins`)
    + (chosen ? `; its pins chosen by Silinx among the ${title}'s free I/O pins (the example's are its own board's device's), written to its constraints: change them in I/O Pin Planning` : '');
}

// the project `pj`'s top elaborated from these files ({ path: text }): { sources, top, ports, P (the constraints' readers) }, or null
async function elaborated(pj, files) {
  const sources = (pj.files || []).filter((f) => f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang) && typeof files[f.path] === 'string')
    .map((f) => ({ path: f.path, lang: f.lang, text: files[f.path] }));
  const [{ compile, elaborate }, { primitiveSources }, { ucfPort }, P] = await Promise.all([import('./compile.js'), import('./unisim.js'),
    import('./board-constraints.js'), import('../packages/silinx-fpga/src/parts.js')]);
  let top;
  try { top = elaborate(compile([...primitiveSources(sources), ...sources]), pj.top)?.top; } catch { return null; }
  return { sources, top, ports: top?.ports.map(ucfPort), P };
}

// the constraints file `text` of `pj` read by its format's reader (UCF, PCF, LPF, CST, CCF, XDC, QSF; its names the top's ports'), or null
function readFor(P, pj, text, ports) {
  const format = P.CONSTRAINTS_FORMATS.find((f) => String(pj.constraints || '').toLowerCase().endsWith(f.ext));
  return text && P[format?.label] ? P.readConstraints(P[format.label], text)?.forPorts(ports) : null;
}

/** designHz of the project `pj` of these files ({ path: text }), null when its top does not elaborate. */
export async function exampleHz(pj, files) {
  const at = await elaborated(pj, files);
  return at?.ports ? designHz(at.top.params, at.ports, readFor(at.P, pj, files[pj.constraints], at.ports)) : null;
}

/**
 * chipBench for a project `pj` (its silinx.json, no board) of these files ({ path: text }: its HDL, its constraints):
 * its top elaborated for its ports, its constraints read (when its package is that of `from`, the example's device; else
 * its pins Silinx's default ones on a package it knows, #8049: `constraints` { path, text } the file to write then);
 * null when there is nothing to place (no chip for its device,
 * a top that does not elaborate).
 */
export async function exampleChipBench(pj, files, { from = null } = {}) {
  const { fpgaBenchPart, benchedProject, benchOfNone } = await import('./project-bench.js');
  // (an FPGA single device project's: not a Circuit's nor a System's, an example's as its description says, #7925)
  const chip = !pj.board && pj.top && benchedProject(pj) && !benchOfNone(pj) ? fpgaBenchPart(null, pj.device) : null;
  if (!chip) return null;
  const at = await elaborated(pj, files);
  if (!at) return null;
  const { sources, top, ports, P } = at;
  // (its pins the example's when its package is the example's device's, `from`: another's are not its)
  const own = !from || String(from.package).toLowerCase() === String(pj.device?.package).toLowerCase();
  const text = pj.constraints && own ? files[pj.constraints] : null;
  const constraints = readFor(P, pj, text, ports);
  // (another package's: its pins Silinx's default ones when it knows the package's, #8049, its constraints written so)
  const chosen = !own && pj.constraints ? await chosenPins(pj, from, ports, files[pj.constraints]) : null;
  const r = chipBench(pj, chip, ports, chosen?.constraints ?? constraints, sources, top?.params);
  return r && chosen ? { ...r, constraints: { path: pj.constraints, text: chosen.text }, line: chipBenchLine(JSON.parse(r.text), chosen.text) } : r;
}


/** The default pins of the top's `ports` on the project's device (core/package-pins.js; `pj` { device, top }), the
 *  example's other attributes kept (its I/O standards, its clocks' periods: `text` its constraints, on its device
 *  `from`): { constraints (as readConstraints gives them), text (the constraints file's, in the device's format), missing
 *  (the bits on no pin) }, or null: its package not known. New Project's on a bare chip (#8049) and Change…'s (#8078). */
export async function chosenPins(pj, from, ports, text) {
  const bits = ports.filter((p) => p.dir === 'in' || p.dir === 'out')
    .flatMap((p) => portBits(p).map((b) => ({ key: b.key, dir: p.dir, clock: p.dir === 'in' && CLOCK.test(p.name) && !(p.width > 1) })));
  const on = new Set(partPins({ type: chipType(pj.device.part, pj.device.package) }).map((q) => String(q.name).toUpperCase()));
  const d = defaultPins(pj.device, bits, { on });
  if (!d) return null;
  const { readPins, writePins } = await import('./constraints-format.js');
  let before = { assignments: {}, clocks: [] };
  try { if (text && from) before = readPins(from, text, { ports }); } catch { /* not read: its pins alone */ }
  // (an I/O standard the chip's family does not have, not kept: a Virtex-6 has no LVCMOS33, Quartus names its own, #10539)
  const has = findFamily(familyOf(pj.device.part))?.ioStandards;
  const assignments = Object.fromEntries(Object.entries(d.locs).map(([k, loc]) => {
    const { loc: _, iostandard, ...rest } = before.assignments?.[k] ?? {};
    return [k, { ...rest, ...(iostandard && (!has || has.includes(iostandard)) ? { iostandard } : {}), loc }];
  }));
  const clocks = (before.clocks ?? []).filter((c) => assignments[c.net]);
  const header = `${CHOSEN} for top '${pj.top}' on the ${String(pj.device.part).toUpperCase()} ${String(pj.device.package).toUpperCase()} with no board: the package's free I/O pins (#8049); change them in I/O Pin Planning`;
  return { constraints: { assignments, clocks }, text: writePins(pj.device, { assignments, clocks, header }), missing: d.missing };
}

// the pins Silinx knows of a placed chip's package, those its part draws (#8120): { count, from (packagePins's) }, or null
function knownPins(chip) {
  const m = /^chip:(.+)-([^-]+)$/.exec(chip.type ?? ''), device = m && { part: m[1], package: m[2] }, p = device && packagePins(device);
  if (!p) return null;
  const on = new Set(partPins({ type: chip.type }).map((q) => String(q.name).toUpperCase()));
  return { count: new Set([...p.io, ...p.input, ...p.clock, boardClockPin(device)].filter((x) => x && on.has(x))).size, from: p.from };
}
