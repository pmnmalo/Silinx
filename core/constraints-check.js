// Silinx - the checks of the constraints of the families nextpnr implements (#2296): a PCF (iCE40), an LPF (ECP5), a CST
// (Gowin), a CCF (GateMate, #2431), a PDC (the Lattice Nexus, #9212), an XDC (7-series, #3142) and a QSF (the Intel families, #5376), as Check Constraints, the editor's live check and I/O Pin Planning (core/pin-planning.js) make them,
// in the interface (web/js/constraints-format.js) and in the MCP server (server/mcp-constraints.js); a UCF's are ucf.js
// checkUcf's. What each format writes of a pin (PIN_ATTRS: its I/O standards, drive, slew, pull) and the checks:
//   error    the line the back end would stop at; a pin that is no pin of the device's package; a pin given to two ports;
//            an I/O standard of another voltage than its bank's on the board; a drive or a slew the family has not
//   warning  a name that is no port of the top; a pin on no resource of the board; an I/O standard Silinx does not know
//            of the family; the ports with no pin (when the top is known), as checkUcf's
// The names are the interface's model's (x<1>), nextpnr's in the messages (x[1]).
import { PCF, LPF, CST, CCF, PDC, XDC, QSF, ucfPattern, CONSTRAINTS_FORMATS, constraintsFormatOf, deviceFamily, familyName } from '../packages/silinx-fpga/src/parts.js';
import { bothPartsSaid } from './spare-parts.js';

const FORMATS = { pcf: PCF, lpf: LPF, cst: CST, ccf: CCF, pdc: PDC, xdc: XDC, qsf: QSF };
// a format's command that places a port, and the keyword of an I/O standard, a drive and a slew: the messages' (the
// formats' registry's, #6070)
const PIN_COMMAND = Object.fromEntries(CONSTRAINTS_FORMATS.filter(f => f.pinCommand).map(f => [f.id, f.pinCommand]));
const KEYS = Object.fromEntries(CONSTRAINTS_FORMATS.filter(f => f.keys).map(f => [f.id, f.keys]));

// the I/O standards nextpnr-ecp5 (ecp5/iotypes.inc) and Apicula (the Gowin's IO_TYPE) take: an unknown one warned
const ECP5_IO = ['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVCMOS15', 'LVCMOS12', 'LVCMOS10', 'LVTTL33', 'LVCMOS33D', 'LVCMOS25D', 'LVDS', 'BLVDS25', 'MLVDS25',
  'LVPECL33', 'SLVS', 'SUBLVDS', 'HSUL12', 'HSUL12D', 'SSTL18_I', 'SSTL18_II', 'SSTL18D_I', 'SSTL18D_II', 'SSTL15_I', 'SSTL15_II', 'SSTL15D_I',
  'SSTL15D_II', 'SSTL135_I', 'SSTL135_II', 'SSTL135D_I', 'SSTL135D_II'];
const GOWIN_IO = ['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVCMOS15', 'LVCMOS12', 'LVCMOS10', 'LVTTL33', 'PCI33', 'SSTL15', 'SSTL18_I', 'SSTL18_II', 'SSTL25_I',
  'SSTL25_II', 'SSTL33_I', 'SSTL33_II', 'HSTL15_I', 'HSTL18_I', 'HSTL18_II', 'LVDS25', 'LVDS25E', 'BLVDS25', 'BLVDS25E', 'MLVDS25', 'MLVDS25E', 'RSDS',
  'RSDS25E', 'LVPECL33', 'LVPECL33E', 'LVCMOS33D', 'LVCMOS25D', 'LVCMOS18D', 'LVCMOS15D', 'LVCMOS12D'];

// (the Lattice Nexus's I/O types, nextpnr-nexus's (nexus/io.cc io_types): an unknown one warned, #9212)
const NEXUS_IO = ['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVCMOS15', 'LVCMOS12', 'LVCMOS10', 'LVCMOS33D', 'LVCMOS25D', 'LVCMOS18H', 'LVCMOS15H', 'LVCMOS12H',
  'LVCMOS10R', 'LVCMOS10H', 'HSTL15_I', 'SSTL15_I', 'SSTL15_II', 'SSTL135_I', 'SSTL135_II', 'HSUL12', 'LVDS', 'SLVS', 'MIPI_DPHY', 'HSUL12D', 'HSTL15D_I',
  'SSTL15D_I', 'SSTL15D_II', 'SSTL135D_I', 'SSTL135D_II'];

/** What a format writes of a pin, I/O Pin Planning's columns and the wizard's: null, the format has none; the pulls
 *  ('' none); the clock's frequency (clock: the format writes it). The UCF's and the XDC's are the family's (ioStandards). */
export const PIN_ATTRS = {
  ucf: { iostandard: 'family', drive: ['2', '4', '6', '8', '12', '16', '24'], slew: ['slow', 'fast', 'quietio'], pull: ['up', 'down', 'keeper'], clock: true },
  xdc: { iostandard: 'family', drive: ['2', '4', '6', '8', '12', '16', '24'], slew: ['slow', 'fast', 'quietio'], pull: ['up', 'down', 'keeper'], clock: true },
  // (the iCE40's I/O standard is SB_LVCMOS, its bank's voltage: a PCF has none; a pull-up only, set_io -pullup yes)
  pcf: { iostandard: null, drive: null, slew: null, pull: ['up'], clock: true },
  lpf: { iostandard: ECP5_IO, drive: ['4', '8', '12', '16'], slew: ['slow', 'fast'], pull: ['up', 'down', 'keeper'], clock: true },
  // (a CST's clock: Silinx's create_clock in a comment, given to nextpnr, cst.js)
  cst: { iostandard: GOWIN_IO, drive: ['4', '8', '12', '16', '24'], slew: null, pull: ['up', 'down', 'keeper'], clock: true },
  // (the GateMate's, #2431: no I/O standard, its bank's voltage; nextpnr-himbaechel-gatemate's DRIVE and SLEW; a CCF's clock, Silinx's
  // create_clock in a comment, ccf.js)
  ccf: { iostandard: null, drive: ['3', '6', '9', '12'], slew: ['slow', 'fast'], pull: ['up', 'down', 'keeper'], clock: true },
  // (the Intel families', #5376: Quartus's I/O standards, the family's; its weak pull-up; a QSF's clock, Silinx's create_clock in
  // a comment, written into the SDC, qsf.js)
  qsf: { iostandard: 'family', drive: null, slew: null, pull: ['up'], clock: true },
  // (the Lattice Nexus's, #9212: nextpnr-nexus's I/O types (its IO_TYPE) and SLEWRATE; its PULLMODE; no DRIVE, which it does not write, #9401)
  pdc: { iostandard: NEXUS_IO, drive: null, slew: ['slow', 'med', 'fast'], pull: ['up', 'down', 'keeper'], clock: true },
};
/** A device's: its format's attributes. */
export const pinAttrsOf = device => PIN_ATTRS[constraintsFormatOf(device)];

/** The voltage of an I/O standard (LVCMOS18, LVCMOS18H: 1.8, SSTL135_I: 1.35; Quartus's 3.3-V LVTTL, 2.5 V: 3.3, 2.5), null for one with no
 *  single voltage (LVDS, SB_LVCMOS). */
export function standardVolts(std) {
  const s = String(std || '').toUpperCase();
  let m = /^(\d\.\d+)[- ]V(?: |$)/.exec(s);
  if (m) return +m[1];
  m = /^(?:LVCMOS|LVTTL)(\d)(\d)[DH]?$/.exec(s);
  if (m) return +`${m[1]}.${m[2]}`;
  if (s === 'LVTTL') return 3.3;
  m = /^(?:SSTL|HSTL|HSUL)(\d)(\d+)D?(?:_|$)/.exec(s);
  return m ? +`${m[1]}.${m[2]}` : null;
}

/** The error of a pin that is no pin of the package, or null: a QFN's and a QFP's are numbered (SG48: 1..48), a BGA's balls a
 *  row and a column (A1, B12, AA3). A package of another form: no check. */
export function packagePinError(pin, pkg) {
  const p = String(pin), k = String(pkg || '').toLowerCase();
  // (the GateMate's FBGA324, #2431: its GPIOs by their bank and pair, IO_SB_A8: a bank NA…WC, a pin A0…B8)
  // (an Intel package, #5376: F484, U23…; its balls PIN_A8, PIN_AA12 as Quartus names them)
  if (/^[fmue]\d+$/.test(k)) return /^PIN_[A-Z]{1,2}\d{1,2}$/i.test(p) ? null : `${p} is not a pin of the ${k.toUpperCase()} package (its balls look like PIN_A8, PIN_AA12)`;
  if (k === 'fbga324') return /^IO_[NESW][A-C]_[AB][0-8]$/i.test(p) ? null : `${p} is not a GPIO of the ${k} package (its GPIOs look like IO_SB_A8, IO_EB_B1)`;
  const balls = /^(qn84|cm|cb|bg|ct|uwg|swg|cabga|csfbga|mg|pg|ug|ub)/.test(k);
  const numbered = !balls && /^(sg|qn|tq|tg|vq|lq|eq|pq|tqfp)(\d+)/.exec(k);   // (tg: the MachXO2's TQFPs, #6184)
  // (a Xilinx package, an XDC's: its pins as a UCF's, #10807)
  if (/^(cpg|csg|ftg|fgg|fbg|ffg|sbg|clg|rf|flg)\d/.test(k)) return /^[A-Z]{1,2}\d{1,2}$/i.test(p) ? null : `${p} is not a pin of the ${k} package (its balls look like A1, B12, AA3)`;
  if (numbered) return /^\d+$/.test(p) && +p >= 1 && +p <= +numbered[2] ? null : `${p} is not a pin of the ${k} package (1…${numbered[2]})`;
  if (balls) return /^[A-Z]{1,2}\d{1,2}$/i.test(p) ? null : `${p} is not a pin of the ${k} package (its balls look like A1, B12, AA3)`;
  return null;
}

const toModel = net => net.replace(/\[(\d+)\]$/, '<$1>');
const toNextpnr = net => net.replace(/<(\d+)>$/, '[$1]');
// a line's words, an XDC's get_ports objects among them: {led[0]}, { SW[0] }, clk]
const namesIn = line => [...line.split(/\s+/), ...[...line.matchAll(/"([^"]*)"/g)].map(m => m[1]), ...line.split(/[\s;]+/).map(w => w.replace(/\]$/, '')),
  ...[...line.matchAll(/\{([^{}]*)\}/g)].flatMap(m => m[1].trim().split(/\s+/))];
// the bits of the ports, the model's names: x, x<0>…
const bitsOf = ports => ports.flatMap(p => (p.width > 1 || (p.msb !== null && p.msb !== undefined)
  ? Array.from({ length: p.width || 1 }, (_, i) => `${p.name}<${Math.min(p.msb ?? 0, p.lsb ?? 0) + i}>`) : [p.name]));
// a board's pins: { PIN: { label, standard } }
function boardPins(board) {
  const m = new Map();
  for (const r of board?.resources || []) r.pins.forEach((pin, i) => m.set(String(pin).toUpperCase(), { label: r.pins.length > 1 ? `${r.name}<${i}>` : r.name, standard: r.pinIostandards?.[pin] || r.iostandard }));
  return m;
}

/** The diagnostics of a constraints text of format `id` (pcf, lpf, cst, ccf, xdc, qsf): [{ severity, line, message }].
 *  ports: the top's (ucfPort's: name, width, msb, lsb), its names checked; top: its name, the ports with no pin warned;
 *  device: its package's pins checked; board: its resources' pins and their banks' voltages; iostandards: the family's (a QSF's
 *  and an XDC's checked against them, #5376, #10807); pinNames: the package's pins (core/package-pin-names.js), null: their names' form alone;
 *  joined: the names of the ports a Zynq's top joins to its processor, which need no pin (core/zynq-joined-ports.js, #11742). */
export function constraintsDiagnostics(id, text, { ports = [], top = null, device = null, board = null, iostandards = null, pinNames = null, joined = [] } = {}) {
  const format = FORMATS[id];
  let model;
  try { model = format.read(text); } catch (e) {
    return [{ severity: 'error', line: +(/^line (\d+)/.exec(e.message)?.[1] || 1), message: e.message.replace(/^line \d+: /, '') }];
  }
  const lines = String(text).split(/\r?\n/), command = PIN_COMMAND[id];
  // (each name's first line, looked up in the text once for them all, #11417: read again for every net, a file of 5000 lines took 11 s)
  let firstLines = null;
  const lineOf = net => {
    if (!firstLines) { firstLines = new Map(); lines.forEach((l, i) => { for (const w of namesIn(l)) if (!firstLines.has(w)) firstLines.set(w, i + 1); }); }
    return firstLines.get(net) ?? 0;
  };
  const out = pinDiagnostics(id, model, { device, board, lineOf, iostandards, pinNames });
  if (ports.length) {
    const known = new Set(bitsOf(ports));
    const nets = id === 'xdc' ? [...model.netStatements.map(n => n.net), ...model.clocks.map(c => c.net)] : Object.keys(model.assignments);
    // (#9384: a whole bus, led, or a pattern, led[*], names its bits; a pattern that matches none, no port; a PCF's names no bit: nextpnr-ice40
    // takes each port's own name, #9469)
    const ofPorts = n => known.has(toModel(n)) || (id === 'pcf' ? false : /[*?]/.test(n) ? [...known].some(k => ucfPattern(toNextpnr(n)).test(toNextpnr(k))) : [...known].some(k => k.startsWith(`${n}<`)));
    // (a pin goes to a bit: a whole bus given one is no port, #10807)
    const bits = [...known], busOnPin = n => id !== 'pcf' && model.assignments[n]?.loc && !known.has(toModel(n)) && bits.find(k => k.startsWith(`${n}<`));
    for (const n of [...new Set(nets)].filter(busOnPin)) out.push({ severity: 'warning', message: `${command} ${n}: the top has no such port of one bit: a pin goes to a bit of ${n}, as ${toNextpnr(busOnPin(n))}`, line: lineOf(n) });
    for (const n of [...new Set(nets)].filter(x => !ofPorts(x))) out.push({ severity: 'warning', message: `${command} ${toNextpnr(n)}: the top has no such port`, line: lineOf(toNextpnr(n)) });
    // (as checkUcf: only when the file places pins at all)
    const placed = new Set(Object.entries(model.assignments || {}).filter(([, a]) => a?.loc).map(([n]) => toModel(n)));
    const inside = new Set(bitsOf(ports.filter(p => joined.includes(p.name))));
    const missing = [...known].filter(n => !placed.has(n) && !inside.has(n));
    // (an XDC's pin a loop, a condition or a filter sets is not read: none said missing)
    const unread = id === 'xdc' && model.other.some(o => /\bget_ports\b/.test(o) && /\b(PACKAGE_PIN|LOC)\b/i.test(o));
    if (top && !unread && placed.size && missing.length) {
      out.push({ severity: 'warning', line: Math.max(1, lines.length - (String(text).endsWith('\n') ? 1 : 0)),
        message: `${missing.length} port bit(s) of '${top}' have no pin (${command}): ${missing.slice(0, 10).map(toNextpnr).join(', ')}${missing.length > 10 ? ', …' : ''}` });
    }
  }
  return out.sort((a, b) => a.line - b.line);
}

// an I/O standard as the format writes it: IO_TYPE=LVCMOS33; a QSF's IO_STANDARD "3.3-V LVTTL"
const stdText = (id, v) => (id === 'qsf' ? `${KEYS.qsf.iostandard} "${v}"` : id === 'xdc' ? `${KEYS.xdc.iostandard} ${v}` : `${KEYS[id].iostandard}=${v}`);

// the pins of a PCF's, an LPF's or a CST's model: of the package, once each, on the board, at its bank's voltage; the
// attributes the family has
function pinDiagnostics(id, model, { device, board, lineOf, iostandards, pinNames }) {
  const out = [], attrs = PIN_ATTRS[id], keys = KEYS[id] || {}, onBoard = board ? boardPins(board) : null;
  const taken = new Map();
  for (const st of model.netStatements) {
    const net = toNextpnr(st.net), a = st.attrs || {}, line = st.line || lineOf(net);   // (a QSF's model x<1>, its text x[1])
    const err = message => out.push({ severity: 'error', line, message }), warn = message => out.push({ severity: 'warning', line, message });
    // (an XDC's commands run in order: a pin set again is on the last)
    if (a.loc && (id !== 'xdc' || model.assignments[st.net]?.loc === a.loc)) {
      const pin = String(a.loc).toUpperCase(), form = device && packagePinError(a.loc, device.package);
      const bad = form ? { severity: 'error', message: form } : pinNames?.problem(a.loc);
      if (bad) out.push({ severity: bad.severity, line, message: `${PIN_COMMAND[id]} ${net}: ${bad.message}` });
      const prev = taken.get(pin);
      if (prev && prev.net !== net) err(`${PIN_COMMAND[id]} ${net}: the pin ${a.loc} is given to ${prev.net} too (line ${prev.line})${bothPartsSaid(board, pin, [prev.net, net])}`);
      else taken.set(pin, { net, line });
      if (!bad && onBoard && !onBoard.has(pin)) warn(`${PIN_COMMAND[id]} ${net}: the pin ${a.loc} is on no resource of the ${board.name}`);
    }
    if (a.iostandard && keys.iostandard) {
      const std = String(a.iostandard).toUpperCase();
      if ((id === 'qsf' || id === 'xdc') && iostandards && !iostandards.some(s => s.toUpperCase() === std)) warn(`${stdText(id, a.iostandard)} of ${net}: not an I/O standard Silinx knows of the ${familyName(deviceFamily(device))} (${iostandards.slice(0, 4).map(s => (id === 'qsf' ? `"${s}"` : s)).join(', ')}…)`);
      if (Array.isArray(attrs.iostandard) && !attrs.iostandard.includes(std)) warn(`${keys.iostandard}=${a.iostandard} of ${net}: not an I/O standard Silinx knows of the ${device ? familyName(deviceFamily(device)) : id === 'lpf' ? 'ECP5' : 'Gowin'} (${attrs.iostandard.slice(0, 6).join(', ')}…)`);
    }
    if (a.drive !== undefined && keys.drive && attrs.drive && !attrs.drive.includes(String(a.drive))) err(`${keys.drive}${id === 'xdc' ? ' ' : '='}${a.drive} of ${net}: ${attrs.drive.slice(0, -1).join(', ')} or ${attrs.drive.at(-1)} mA`);
    if (a.slew && keys.slew && !attrs.slew.includes(String(a.slew).toLowerCase())) err(`${keys.slew}${id === 'xdc' ? ' ' : '='}${a.slew} of ${net}: ${attrs.slew.map(s => s.toUpperCase()).join(' or ')}`);
  }
  // an I/O standard at its bank's voltage: the board's for its pin (the last statements', as the back end reads them)
  if (onBoard && keys.iostandard) {
    for (const [name, a] of Object.entries(model.assignments)) {
      const net = toNextpnr(name), on = a?.loc && onBoard.get(String(a.loc).toUpperCase());
      const want = standardVolts(on?.standard), got = standardVolts(a?.iostandard);
      if (want === null || got === null || want === got) continue;
      const st = model.netStatements.findLast(s => s.net === name && s.attrs?.iostandard);
      out.push({ severity: 'error', line: st?.line || lineOf(net),
        message: `${stdText(id, a.iostandard)} of ${net}: the pin ${a.loc} (${on.label}) is in a bank at ${want} V on the ${board.name} (${on.standard}), not ${got} V` });
    }
  }
  return out;
}
