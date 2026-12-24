// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit part's datasheet (#8289), as the Circuit editor's Part Info shows it (web/js/part-info.js) and the MCP server's
// part_info gives it, as Symbol Info is a symbol's (core/symdocs.js): what the part is, its package and its pins (each
// pin's direction and function), its function (a gate IC's logic and its gate's truth table, computed from its gates),
// its supply and electrical notes (its supply pins, its typical delay, its outputs, an open input, its family's levels),
// a board's chip with Show inside's wiring (core/board-chip-wiring.js, core/board-chip-mcu.js), what the simulation of a device models and leaves out (#5499) and the datasheets its data
// names (a KiCad part's link, an FPGA family's document). Built on the Properties' Part info (core/circuit-part-info.js).
// Isomorphic module.
import { partDef } from './circuit-parts.js';
import { partInfo } from './circuit-part-info.js';
import { chipWiring } from './board-chip-wiring.js';
import { mcuWiring } from './board-chip-mcu.js';
import { BOARDS } from './boards.js';
import { findFamily, familyOf } from './devices.js';
import { IC_TABLES } from './ic-tables.js';
import { FIDELITY_HEADS } from './bench-fidelity.js';

// what kind of part it is, by its kind
const KINDS = { ic: 'Integrated circuit', breadboard: 'Breadboard', supply: 'Power supply', input: 'Input', pull: 'Pull resistor', output: 'Output',
  probe: 'Instrument', meter: 'Instrument', node: 'Instrument', board: 'Board', shield: 'Shield', chip: 'Chip', analog: 'Analog part',
  lcd: 'Display', oled: 'Display', sensor: 'Sensor', dht: 'Sensor', sonar: 'Sensor', pir: 'Sensor', servo: 'Actuator', stepper: 'Actuator',
  buzzer: 'Actuator', sd: 'Memory card' };
// a logic family's typical levels (its datasheets': 74LS, 4000B)
const LEVELS = {
  ttl: ['Supply VCC 5 V ± 5 %', 'Input levels: VIH ≥ 2.0 V (a 1), VIL ≤ 0.8 V (a 0)', 'Output levels: VOH ≥ 2.7 V, VOL ≤ 0.5 V'],
  cmos: ['Supply VDD 3 V to 15 V (5 V on this bench)', 'Input levels: VIH ≥ 70 % of VDD (a 1), VIL ≤ 30 % of VDD (a 0)', 'Outputs swing from rail to rail'],
};
/** The least voltage an input of an IC of the family `family` reads high at the supply `volts` (V), as LEVELS says it; null: not known. */
export const icVih = (family, volts) => (family === 'ttl' && volts === 5 ? 2 : family === 'cmos' && volts >= 3 && volts <= 15 ? +(0.7 * volts).toFixed(2) : null);
const FN = {
  and: (v) => v.every(Boolean), or: (v) => v.some(Boolean), nand: (v) => !v.every(Boolean), nor: (v) => !v.some(Boolean),
  xor: (v) => v.filter(Boolean).length % 2 === 1, xnor: (v) => v.filter(Boolean).length % 2 === 0, not: (v) => !v[0], buf: (v) => !!v[0],
};

// a gate's output for its inputs' values (an AND-OR-INVERT: the NOR of its terms' ANDs)
function gateOut(g, v) {
  if (g.fn !== 'aoi') return FN[g.fn] ? FN[g.fn](v) : null;
  let k = 0;
  return !g.terms.some((n) => v.slice(k, (k += n)).every(Boolean));
}

/** The truth table of the gate IC `d`'s first gate: { gate (its number), cols (its inputs' names), out (its output's), rows:
 *  [{ in: [0|1…], out: 0|1 }] }, or null (no gates, or a gate of more than 8 inputs). */
export function gateTable(d) {
  const g = d?.gates?.[0];
  if (!g || g.ins.length > 8) return null;
  const name = (n) => d.pins.find((p) => p.n === n)?.name ?? String(n);
  const rows = [];
  for (let i = 0; i < 1 << g.ins.length; i++) {
    const v = g.ins.map((_, k) => (i >> (g.ins.length - 1 - k)) & 1);
    const o = gateOut(g, v.map(Boolean));
    rows.push({ in: v, out: o == null ? 'X' : o ? 1 : 0 });
  }
  return { gate: 1, cols: g.ins.map(name), out: name(g.out), rows, ...(g.en ? { enable: g.en.map(([n, a]) => `${name(n)} = ${a}`) } : {}) };
}

// each pin's function: a gate IC's, which gate's input, output or enable
function pinFunctions(d) {
  const fn = new Map();
  (d.gates ?? []).forEach((g, k) => {
    g.ins.forEach((n) => fn.set(n, `Input of gate ${k + 1}`));
    fn.set(g.out, `Output of gate ${k + 1}`);
    (g.en ?? []).forEach(([n, a]) => fn.set(n, `Enable of gate ${k + 1} (active ${a ? 'high' : 'low'})`));
  });
  // (another IC's, by its pin's name: a clock, a clear, a preset, its active level)
  if (d.kind === 'ic') for (const p of d.pins) {
    if (fn.has(p.n) || !['in', 'out', 'oc'].includes(p.dir)) continue;
    const base = String(p.name).replace(/^\d/, ''), low = /\u0305|_N$|^N[A-Z]/.test(base) ? ' (active low)' : '';
    const k = Object.entries(PIN_NAMES).find(([re]) => new RegExp(re).test(base));
    if (k) fn.set(p.n, `${k[1]}${low}`);
  }
  return fn;
}
// what a pin of that name does
const PIN_NAMES = { '^CLK|^CP': 'Clock', '^CLR|^MR|^RST|^RESET': 'Clear input', '^PRE|^PR\\b': 'Preset input', '^D\\d*$': 'Data input', '^Q': 'Output',
  '^(OE|G|E|EN)': 'Enable input', '^LOAD|^LD|^PL': 'Load input', '^(J|K)$': 'Input', '^S$': 'Set input', '^R$': 'Reset input' };

// a board's chip: Show inside's (an FPGA board's: its package pins to the board's I/O; a microcontroller board's: its fixed
// wiring), its family's datasheet
function boardChip(d) {
  const fpga = chipWiring(d);
  if (fpga) {
    const dev = BOARDS.find((b) => b.id === d.board)?.device, f = dev && findFamily(familyOf(dev.part));
    return { device: fpga.chip.device, package: fpga.chip.package, type: fpga.chip.type, ...(f ? { family: f.name ?? f.id, datasheet: f.datasheet ?? null } : {}),
      wiring: fpga.io.map((x) => ({ pin: x.loc, to: x.name, dir: x.dir, ...(x.header ? { header: true } : {}) })) };
  }
  const mcu = mcuWiring(d);
  if (mcu) return { device: mcu.chip.device, package: mcu.chip.package, wiring: mcu.wires.map((w) => ({ pin: w.pin, to: w.name, dir: w.dir, ...(w.header ? { header: true } : {}) })) };
  return null;
}

/**
 * The datasheet of the part `type`, or null: { type, title, kind, about?, note?, chip?, family?, package?, pins: [{ n, name, role,
 * function? }], logic?, table? (gateTable's), functionTable? (a sequential IC's: { section?, cols, outs, rows, notes },
 * core/ic-tables.js), electrical: [lines], board? ({ device, package, family?, datasheet?, wiring:
 * [{ pin, to, dir, header? }] }), simulation? (`fidelity`: the engines that simulate it, core/bench-kinds.js partFidelity's:
 * [{ name, notes: [{ kind, text }] }], #5499), links: [{ text, url? }] }.
 */
export function partDatasheet(type, { fidelity = null } = {}) {
  const d = partDef(type), info = d && partInfo(type);
  if (!info) return null;
  const fn = pinFunctions(d);
  const out = { type: info.type, title: info.title, kind: KINDS[d.kind] ?? d.kind, ...(info.about ? { about: info.about } : {}), ...(info.note ? { note: info.note } : {}) };
  if (info.chip) Object.assign(out, { chip: info.chip, family: info.family });
  out.package = info.package ?? (d.kind === 'chip' ? d.package : null);
  out.pins = info.pins.map((p, k) => ({ ...p, ...(fn.has(d.pins[k]?.n) ? { function: fn.get(d.pins[k].n) } : {}) }));
  if (info.logic) out.logic = info.logic;
  else if (d.kind === 'ic') out.logic = [`${d.title}: simulated by its model, in Try it and in the circuit's HDL.`];
  const table = gateTable(d);
  if (table) out.table = table;
  // (a sequential IC's function table, its datasheet's: core/ic-tables.js)
  const ft = IC_TABLES[d.type];
  if (ft) out.functionTable = { ...(ft.section ? { section: ft.section } : {}), cols: ft.cols, outs: ft.outs, rows: ft.rows, notes: ft.notes ?? [] };
  const el = [];
  if (info.power) el.push(`Supply pins: ${info.power}`);
  if (d.kind === 'ic' && LEVELS[d.family]) el.push(...LEVELS[d.family]);
  if (info.delay) el.push(`Typical propagation delay: ${info.delay} ns`);
  if (info.openCollector) el.push('Outputs: open collector (a pull-up resistor gives their 1)');
  if (d.threeState) el.push('Outputs: three-state (high impedance while disabled)');
  if (d.schmitt) el.push('Inputs: Schmitt trigger (hysteresis)');
  if (info.openInput) el.push(`An input left open reads ${info.openInput}`);
  out.electrical = el;
  const chip = d.kind === 'board' ? boardChip(d) : null;
  if (chip) out.board = chip;
  if (fidelity?.length) out.simulation = fidelity;
  const links = [];
  if (info.kicad?.datasheet && /^https?:\/\//i.test(info.kicad.datasheet)) links.push({ text: `${info.kicad.value ?? info.title} datasheet`, url: info.kicad.datasheet });
  if (chip?.datasheet) links.push({ text: `${chip.family} datasheet ${chip.datasheet}` });
  out.links = links;
  return out;
}

/** partDatasheet's, as lines of text (the MCP's part_info). */
export function datasheetLines(s) {
  const pad = (rows) => {
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i] ?? '').length)));
    return rows.map((r) => `  ${r.map((c, i) => String(c ?? '').padEnd(w[i])).join('  ').trimEnd()}`);
  };
  const lines = [`Part Info: ${s.title} (${s.type})   Kind: ${s.kind}`];
  if (s.about) lines.push('', s.about);
  if (s.note) lines.push(...(s.about ? [] : ['']), s.note);
  if (s.chip) lines.push(`Chip ${s.chip}, ${s.family}`);
  if (s.package) lines.push(`Package: ${s.package}`);
  if (s.pins.length) lines.push('', 'Pins:', ...pad([['Pin', 'Name', 'Direction', 'Function'], ...s.pins.map((p) => [p.n, p.name, p.role, p.function ?? (p.loc ? `package pin ${p.loc}` : '')])]));
  if (s.logic) lines.push('', 'Function:', ...s.logic.map((l) => `  ${l}`));
  if (s.table) lines.push('', `Truth table (gate ${s.table.gate}${s.table.enable ? `, while ${s.table.enable.join(', ')}` : ''}):`, ...pad([[...s.table.cols, '|', s.table.out], ...s.table.rows.map((r) => [...r.in, '|', r.out])]));
  if (s.functionTable) {
    const f = s.functionTable;
    lines.push('', `Function table${f.section ? ` (${f.section})` : ''}:`, ...pad([[...f.cols, '|', ...f.outs], ...f.rows.map((r) => [...r.slice(0, f.cols.length), '|', ...r.slice(f.cols.length)])]),
      ...f.notes.map((n) => `  ${n}`));
  }
  if (s.electrical.length) lines.push('', 'Supply and electrical:', ...s.electrical.map((l) => `  ${l}`));
  if (s.board) {
    lines.push('', `Its chip: ${s.board.device} ${s.board.package}${s.board.family ? ` (${s.board.family})` : ''}, its pins wired to the board (Show inside):`);
    lines.push(...pad([['Pin', 'To', 'Direction'], ...s.board.wiring.map((w) => [w.pin, w.to, w.dir])]));
  }
  if (s.simulation) {
    lines.push('', 'Simulation (what Silinx models of it, and what it does not):');
    for (const f of s.simulation) lines.push(...(f.name ? [`  ${f.name}:`] : []), ...f.notes.map((n) => `  ${f.name ? '  ' : ''}${FIDELITY_HEADS[n.kind]}: ${n.text}`));
  }
  if (s.links.length) lines.push('', 'Datasheets:', ...s.links.map((l) => `  ${l.text}${l.url ? `: ${l.url}` : ''}`));
  return lines;
}
