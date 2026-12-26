// A digital circuit (#3897, docs/CIRCUITS.md): the document <name>.circ.json, real ICs, switches, buttons and LEDs on
// breadboards or beside them, wired on a 0.1 inch grid. Its model here (normalized, a new one, its ports); its parts:
// core/circuit-parts.js; its nets: core/circuit-net.js; its checks: core/circuit-check.js; its simulation:
// core/circuit-sim.js; its HDL: core/circuit-hdl.js. Isomorphic module (browser + Node).
import { modelStandard } from './preferred-language.js';
import { partDef, onStep, LED_COLORS, WIRE_COLORS, CLOCK_HZ, clockMax, BB_COLS, BB_RAILS, partDefOf, mirrorable, partPins, onboardPoints, movedOnboard, movedPins, withPinout, hundredth } from './circuit-parts.js';
import { portName, partInputs, partLamps } from './circuit-io.js';
import { isName } from './ident.js';
import { LM75_TEMP } from './circuit-lm75.js';
import { PIR_HOLD, PIR_RETRIGGER } from './circuit-pir.js';
import { wireStyleOf } from './wire-style.js';
import { linkEnd, partNodeProps } from './bench-doc.js';
import { ownBench } from './project-devices.js';
import { parseSi, sig3 } from './circuit-analog-parts.js';
import { scopeSettings } from './circuit-scope.js';

export { portName };

const CIRCUIT_FORMAT = 'silinx-circuit';
const CIRCUIT_RE = /\.circ\.json$/i;
export const isCircuit = (path) => CIRCUIT_RE.test(String(path || ''));

const int = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
const ident = (s, d) => (isName(String(s ?? '')) ? String(s) : d);

/** The circuit normalized: every field there, its numbers whole grid steps (but a wire's end on a board's own I/O pin,
 *  #9079), the unknown fields dropped. */
export function normalizeCircuit(m = {}) {
  const given = (Array.isArray(m.parts) ? m.parts : []).filter((p) => p && typeof p === 'object');
  // (a board's Pmods' pins moved since it was saved, #9710: its wires' ends follow them, its connections kept)
  const ends = (Array.isArray(m.wires) ? m.wires : []).filter((w) => Array.isArray(w?.points)).map((w) => ({ points: w.points.filter((q) => Array.isArray(q) && q.length >= 2).map(([x, y]) => [int(x), int(y)]) }));
  const moved = movedPins({ parts: given.map((p) => ({ ...p, type: String(p.type ?? ''), x: int(p.x), y: int(p.y), rot: ((int(p.rot) % 4) + 4) % 4 })), wires: ends.filter((w) => w.points.length) });
  const fastest = clockMax(given);   // (a clock source's, #11163)
  const parts = given.map((p) => {
    const out = { id: String(p.id ?? ''), type: String(p.type ?? ''), x: int(p.x), y: int(p.y) };
    const r = ((int(p.rot) % 4) + 4) % 4;
    if (r) out.rot = r;
    // (a module's instance's parameters, #7194: its generics' integer values, its definition then its own)
    const gen = /^module:/i.test(out.type) && p.generics && typeof p.generics === 'object' && !Array.isArray(p.generics)
      ? Object.fromEntries(Object.entries(p.generics).filter(([k, v]) => /^[A-Za-z]\w*$/.test(k) && Number.isInteger(Number(v)) && v !== '' && v !== null).map(([k, v]) => [k, Number(v)])) : null;
    if (gen && Object.keys(gen).length) out.generics = gen;
    const d = partDefOf(out);
    // (mirrored, #8554: flipped along its own x axis, then turned; a board's, a shield's, a breadboard's dropped)
    if (p.mirror === true && (!d || mirrorable(d))) out.mirror = true;
    if (p.label != null && p.label !== '') out.label = String(p.label);
    const levels = (d?.inputs || []).filter((x) => x.kind === 'level').length;
    if (levels === 1) out.on = !!p.on;
    else if (levels > 1) out.on = Array.from({ length: levels }, (_, i) => !!(Array.isArray(p.on) && p.on[i]));
    // (a KiCad LED, #4349: its own colour, its part's)
    if (d?.kind === 'output') out.color = d.kicad ? d.color : LED_COLORS.includes(p.color) ? p.color : 'red';
    // (a temperature sensor's temperature, #5342: its saved one, in 0.5 °C)
    // (a part's sensed values, #5456: each its saved one in its range, a step's multiple, else its default)
    for (const s of d?.sense || []) { const v = Number(p[s.prop]); out[s.prop] = Number.isFinite(v) ? Math.min(s.max, Math.max(s.min, onStep(v, s.step))) : s.default; }
    // (an analog part's values, #5382: each its saved one in its range, three digits, else its default)
    for (const s of d?.values || []) { const v = parseSi(p[s.prop]); out[s.prop] = Number.isFinite(v) && v >= s.min && v <= s.max ? sig3(v) : s.default; }
    // (a part's choices, #5384: a generator's wave)
    for (const c of d?.choices || []) out[c.prop] = c.options.includes(p[c.prop]) ? p[c.prop] : c.default;
    // (an oscilloscope's settings, #5383: its time base, its scale, its trigger)
    if (d?.type === 'oscilloscope') Object.assign(out, scopeSettings(p));
    // (a motion sensor's hold time, s, in its range, and its jumper, #5463)
    if (d?.kind === 'pir') { const h = Number(p.hold); out.hold = Number.isFinite(h) ? Math.min(PIR_HOLD.max, Math.max(PIR_HOLD.min, Math.round(h))) : PIR_HOLD.default; out.retrigger = p.retrigger == null ? PIR_RETRIGGER : !!p.retrigger; }
    if (d?.kind === 'sensor') { const t = Number(p.temp); out.temp = Number.isFinite(t) ? Math.min(LM75_TEMP.max, Math.max(LM75_TEMP.min, Math.round(t * 2) / 2)) : LM75_TEMP.default; }
    if (d?.type === 'clock') {
      const hz = Number(p.hz);
      out.hz = Number.isFinite(hz) ? Math.min(fastest, Math.max(CLOCK_HZ.min, Math.round(hz * 10) / 10)) : CLOCK_HZ.default;
      if (p.hzSet === true && out.hz === CLOCK_HZ.max) out.hzSet = true;   // (50 Hz chosen, not a bare chip's bench's of before, core/chip-bench-clock.js)
    }
    // (a board's or an instrument's node settings, #6431: the System made from the bench, core/bench-doc.js)
    Object.assign(out, partNodeProps(p, d));
    return withPinout(out);
  });
  // (a wire's end on a board's own I/O pin, #9079, off the grid: kept there; one on the grid point that pin had before,
  // a saved wire's, moved onto it, unless another pin is there; one where that pin was before its board's drawing was
  // corrected, #10498, follows it)
  const io = onboardPoints({ parts }), was = new Map([...io].map(([at, g]) => [g, at])), ioMoved = movedOnboard({ parts: parts.map((p, i) => ({ ...p, pinout: given[i].pinout })) });
  const pinAt = was.size ? new Set(parts.flatMap((p) => partPins(p).filter((q) => !q.onboard).map((q) => `${q.x},${q.y}`))) : null;
  const point = ([x, y], end) => {
    const h = [hundredth(Number(x)), hundredth(Number(y))], k = `${h[0]},${h[1]}`;
    if (end && ioMoved.has(k) && !pinAt.has(k)) return [...ioMoved.get(k)];   // (first: it may be another's place now, #10727)
    if (end && io.has(k)) return h;
    const to = end && moved.get(`${int(x)},${int(y)}`);
    if (to) return [...to];
    const g = [int(x), int(y)], at = end && was.get(`${g[0]},${g[1]}`);
    return at && !io.has(`${g[0]},${g[1]}`) && !pinAt.has(`${g[0]},${g[1]}`) ? at.split(',').map(Number) : g;
  };
  const wires = (Array.isArray(m.wires) ? m.wires : []).filter((w) => w && Array.isArray(w.points)).map((w) => ({
    id: String(w.id ?? ''),
    points: w.points.filter((q) => Array.isArray(q) && q.length >= 2).map((q, i, a) => point(q, i === 0 || i === a.length - 1)),
    color: WIRE_COLORS.includes(w.color) ? w.color : 'blue',
  })).filter((w) => w.points.length >= 2);
  const out = { format: CIRCUIT_FORMAT, version: 1, name: ident(m.name, 'circuit'), lang: m.lang === 'verilog' ? 'verilog' : 'vhdl', ...modelStandard(m) };
  // (how its wires are drawn, #4064, #4080: core/circuit-wires.js; direct, the default, not written)
  if (wireStyleOf(m, 'direct') !== 'direct') out.wireStyle = m.wireStyle;
  if (m.description) out.description = String(m.description);
  // (a bench's SPI parts' clock, #6431: its circuit node's, core/bench-circuit.js; none, its default)
  if (Number(m.spiHz) > 0) out.spiHz = Number(m.spiHz);
  // (a bench's System's name, a System document's migrated onto it, #6477: core/bench-doc.js readBenchModel)
  if (m.system && isName(String(m.system))) out.system = String(m.system);
  // (a bench with no device, a circuit project's: its top module, the project's top since format 6, #7925:
  // core/device-settings.js; none, not written)
  if (m.module && typeof m.module === 'string') out.module = m.module;
  out.parts = parts;
  out.wires = wires;
  // (a bench's communication cables, #6328: core/circuit-cables.js; none, not written)
  const cables = normalCables(m.cables);
  if (cables.length) out.cables = cables;
  if (m.generatedFile) out.generatedFile = String(m.generatedFile);
  return out;
}

/** A new circuit: empty, or (`breadboard`) a half breadboard with its supply on the top rails' left, its bottom rails
 *  powered too. */
export function newCircuit(name = 'circuit', lang = 'vhdl', { breadboard = true } = {}) {
  const parts = breadboard ? [{ id: 'BB1', type: 'breadboard-half', x: 0, y: 0 }, { id: 'P1', type: 'supply', x: -4, y: -4 }] : [];
  // the supply's terminals joined to the top rails (+ to tp, − to tn) by two wires; the top rails to the bottom ones on
  // the right (+ to +, − to −, #4929), as the Breadboards template does (core/circuit-templates.js)
  const c = BB_COLS, r = BB_RAILS;
  const wires = breadboard ? [{ id: 'w1', points: [[-4, -4], [0, -4]], color: 'red' }, { id: 'w2', points: [[-4, -3], [0, -3]], color: 'black' },
    { id: 'w3', points: [[c - 1, r.tp], [c + 1, r.tp], [c + 1, r.bp], [c - 1, r.bp]], color: 'red' },
    { id: 'w4', points: [[c - 1, r.tn], [c, r.tn], [c, r.bn], [c - 1, r.bn]], color: 'black' }] : [];
  return normalizeCircuit({ name, lang, parts, wires });
}

/** A new id for a part of this type (U for an IC, S a switch, B a button, D an LED, BB a breadboard, P a supply, A an
 *  Arduino, F an FPGA board), or a wire. */
export function newId(m, typeOrWire) {
  const d = partDef(typeOrWire);
  const pfx = typeOrWire === 'wire' ? 'w' : d?.prefix || { button: 'B', clock: 'CK', 'seg7-cc': 'DS', 'seg7-ca': 'DS', probe: 'LP' }[d?.kicad ? d.behaves : d?.type]
    || { ic: 'U', drawn: 'U', model: 'U', input: 'S', output: 'D', breadboard: 'BB', supply: 'P', pull: 'R' }[d?.kind] || 'X';
  const used = new Set([...m.parts.map((p) => p.id.toLowerCase()), ...m.wires.map((w) => w.id.toLowerCase())]);
  let k = 1;
  while (used.has(`${pfx}${k}`.toLowerCase())) k++;
  return `${pfx}${k}`;
}

/** The circuit's ports: its inputs (switches, buttons, DIP switches' levers, clocks) and outputs (LEDs, segments, an
 *  LED bar's lights), in the parts' order: [{ name, part, type, index, kind }]. */
export function circuitPorts(m) {
  const ins = [], outs = [];
  for (const p of m.parts) {
    for (const x of partInputs(p)) ins.push({ name: x.port, part: p.id, type: p.type, index: x.index, kind: x.kind });
    for (const x of partLamps(p)) outs.push({ name: x.port, part: p.id, type: p.type, index: x.index });
  }
  return { inputs: ins, outputs: outs };
}

/** Whether the circuit `m` (its text or its model) holds a circuit: an input (a switch, a button, a clock), an output (an
 *  LED, a segment) or an IC; false when it cannot be read. A bench that holds one is a design module of the simulation
 *  (#9135, the maintainer's decision of 2026-12-20: simBench). */
export function holdsCircuit(m) {
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch { return false; } }
  if (!m || typeof m !== 'object') return false;
  try {
    const n = normalizeCircuit(m), ports = circuitPorts(n);
    return ports.inputs.length > 0 || ports.outputs.length > 0 || n.parts.some(p => ['ic', 'drawn', 'model'].includes(partDefOf(p)?.kind));
  } catch { return false; }
}

/** Whether `path` (its text `text`) is the bench of the project `pj` simulated as a design module (#9135): its own bench
 *  (ownBench: not a bench of several devices', a module as its drawings are) that holds a circuit. Its HDL is made in
 *  memory as its drawings' are (#8219: no HDL file, no row of its own: the project's row is the bench's, #6834): the
 *  Simulation tab's list, Simulate, the Test Bench Wizard and the MCP's simulate and test_bench_wizard read it. */
export const simBench = (pj, path, text) => ownBench(pj, path) && holdsCircuit(text);

/** The files of `texts` ({ path: text }) the page makes a circuit's HDL of as it compiles the project `pj` (#9987,
 *  web/js/app.js compileProject): its circuits, but its own bench while it holds none (every project has one: a board alone
 *  loads no generator) and has no HDL file. A part not known counts: a chip of a module of the project, or a KiCad part,
 *  is known only once the project's modules are compiled. */
export const circuitsMade = (pj, texts) => Object.keys(texts || {}).filter((f) => /\.circ\.json$/i.test(f)
  && (!ownBench(pj, f) || /"generatedFile"/.test(texts[f]) || holdsCircuit(texts[f]) || unknownParts(texts[f])));
const unknownParts = (text) => { try { return JSON.parse(text).parts.some((p) => !partDefOf(p)); } catch { return false; } };

/** The circuit's counts, as its status line says them: "2 ICs · 3 switches · 2 LEDs · 9 wires". */
export function circuitCounts(m) {
  const n = (f) => m.parts.filter(f).length;
  const ics = n((p) => ['ic', 'drawn', 'model'].includes(partDefOf(p)?.kind)), sw = n((p) => partDefOf(p)?.kind === 'input'), leds = n((p) => ['output', 'lcd', 'oled'].includes(partDefOf(p)?.kind));
  return `${ics} IC(s) · ${sw} input(s) · ${leds} display(s) · ${m.wires.length} wire(s)`;
}

/** A circuit's cables as they are written (a bench's communication cables, #6328: core/circuit-cables.js; here, the
 *  page's start-up loading no more of them, #6344): [{ id, a, b, bend? }], an entry with no id or ends left out, each id once;
 *  its route's bend (#7818: its middle moved by [dx, dy] grid steps from its own, core/circuit-cables.js setCableBend) kept
 *  when it is one (two whole numbers, not both 0). */
export function normalCables(list) {
  const seen = new Set(), out = [];
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c !== 'object' || !isName(String(c.id ?? '')) || !linkEnd(c.a) || !linkEnd(c.b) || seen.has(String(c.id).toLowerCase())) continue;
    seen.add(String(c.id).toLowerCase());
    const bend = cableBend(c.bend);
    out.push({ id: String(c.id), a: String(c.a), b: String(c.b), ...(bend && (bend[0] || bend[1]) ? { bend } : {}), ...(c.shifter === true ? { shifter: true } : {}) });
  }
  return out;
}

/** A cable's bend as it is written (#7818): [dx, dy], two whole numbers of grid steps within ±MAX_BEND, or null. */
export const MAX_BEND = 400;
export function cableBend(b) {
  return Array.isArray(b) && b.length === 2 && b.every((v) => Number.isInteger(v) && Math.abs(v) <= MAX_BEND) ? [b[0], b[1]] : null;
}
