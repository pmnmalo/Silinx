// A pad's settings wherever the design gives them (#10901), as ISE takes them: LOC, IOSTANDARD, DRIVE, SLEW and a pull, given
//   in the source      an I/O buffer's parameters (its generics in VHDL), then its attributes, which win (Xst:2591), or the port's attributes
//   by the UCF's INST  on the buffer, by its name in the design (u/x), or by the name XST gives the one it adds (io_OBUF)
//   by the UCF's NET   on the port, which wins over them all
// They are put before the UCF's NET statements in the constraints' model (constraints.js), whose last statement wins: everything
// that reads the model, the bank check too, reads what the pad gets. A setting that another one replaces is said.
import { paramInt } from './fpga/netlist.js';
import { oneBitBusesOf } from './fpga/pack.js';
import { instanceWithNoLabel } from './constraint-paths.js';
import { byName, parseUcf, portAssignments, setByName, ucfPattern } from './ucf.js';

const PAD_PIN = { __proto__: null, IBUF: 'I', IBUFG: 'I', OBUF: 'O', OBUFT: 'O', IOBUF: 'IO' };
const PULLS = { __proto__: null, PULLUP: 'up', PULLDOWN: 'down', KEEPER: 'keeper' };
const NAMES = { __proto__: null, loc: 'LOC', iostandard: 'IOSTANDARD', drive: 'DRIVE', slew: 'SLEW', pull: 'pull' };
const PULL_NAMES = { __proto__: null, up: 'PULLUP', down: 'PULLDOWN', keeper: 'KEEPER' };

const same = (a, b) => String(a).toUpperCase() === String(b).toUpperCase();
const said = (k, v) => (k === 'pull' ? PULL_NAMES[v] : `${NAMES[k]} ${String(v).toUpperCase()}`);

/** A setting written NAME = value in the source, as the constraints' model names it: { drive: 8 }; {} for one that is none. */
function setting(name, value) {
  const k = name.toUpperCase(), v = String(value).trim().toUpperCase();
  if (k in PULLS) return /^(TRUE|YES|1)$/.test(v) ? { pull: PULLS[k] } : {};
  if (!v || v === 'DEFAULT') return {};
  if (k === 'LOC' || k === 'IOSTANDARD') return { [k.toLowerCase()]: v };
  if (k === 'SLEW') return { slew: v.toLowerCase() };
  const n = /^[01]{32}$/.test(v) ? paramInt(v) : parseInt(v, 10);
  return k === 'DRIVE' && Number.isFinite(n) ? { drive: n } : {};
}
const settings = (pairs) => Object.assign({}, ...pairs.map(([k, v]) => setting(k, v)));

/** The attributes the synthesis kept of a pad's settings ({ pad_drive: '8' }), as [name, value]. */
const kept = (attrs) => Object.entries(attrs ?? {}).filter(([k]) => k.startsWith('pad_') && k !== 'pad_pull').map(([k, v]) => [k.slice(4), v]);

/** The netlist's port bits with their I/O buffer: [{ bit, k (its place, 0 the last written), port, cell }]. */
function padsOf(nl) {
  const at = new Map();
  for (const c of nl.cells) { const pin = PAD_PIN[c.type]; if (pin) at.set(c.pins[pin], c); }
  return nl.ports.flatMap(port => port.bits.map((b, k) => ({ bit: b.name, k, port, cell: at.get(b.net) })));
}

/** The pull that the design instantiates on a port's bit (a PULLUP's cell, #10757). */
const cellPull = (port, k) => { const pull = PULLS[port.pad?.pad_pull?.split(',').reverse()[k]]; return pull ? { pull } : {}; };

/** The settings given in the source, by port bit: [{ net, attrs, by }], the later ones win; a LOC of a bus is a list, its first pin the
 *  leftmost bit's. `quiet`: another's value takes its place with no message, as in ISE. */
function fromSource(pads, warnings) {
  const out = [];
  for (const { bit, k, port, cell } of pads) {
    const own = settings(kept(port.pad)), pins = own.loc?.split(/[\s,]+/).filter(Boolean);
    if (pins) own.loc = port.bits.length > 1 ? pins[port.bits.length - 1 - k] : pins[0];
    if (own.loc === undefined) delete own.loc;
    if (pins && !k && pins.length !== port.bits.length) warnings.push(`Port <${port.name}>: its LOC in the source gives ${pins.length} pin(s) for ${port.bits.length} bit(s): the first of them the leftmost bit's`);
    out.push({ net: bit, attrs: own, by: 'the port, in the source' });
    out.push({ net: bit, attrs: cellPull(port, k), quiet: true });
    if (cell) for (const pairs of [Object.entries(cell.params), kept(cell.attrs)]) out.push({ net: bit, attrs: settings(pairs), by: `${cell.name}, in the source` });
  }
  return out.filter(s => Object.keys(s.attrs).length);
}

// the names a UCF may call an I/O buffer by: the design's (a path's / and . as _, as the synthesis writes it), or XST's of the one added
// for a port, io_OBUF, led_3_OBUF, a clock's clk_BUFGP
const flat = (name) => name.replace(/[/.]/g, '_');
const namesOf = ({ bit, cell }) => (!cell || cell.name.startsWith('$') ? (!cell || cell.type === 'IBUF' ? ['IBUF', 'BUFGP', 'BUFGP_IBUFG'] : [cell.type]).map(t => `${bit.replace(/<(\d+)>$/, '_$1')}_${t}`) : [cell.name, cell.attrs.half_of_pad ?? cell.name].map(flat));
// a pin's name (M11, P38), not a site's (DCM_X0Y1)
const PIN = /^([A-Z]{1,2}|P)\d+$/;

/** The settings that the UCF's INST statements (model.other) give the I/O buffers: [{ net, attrs, by }]; one that names none of them, nor
 *  another one of the source (placed: one with nothing to do, taken out by the synthesis), goes to `missing` (ISE stops at it, ConstraintSystem:59). */
function fromInst(other, pads, { padCells: placed = [], labels }, missing, warnings, file) {
  const out = [], buffers = pads.map(p => ({ net: p.bit, names: namesOf(p) }));
  for (const st of other ?? []) {
    const m = /^INST\s+("[^"]*"|\S+)\s+(.*)$/i.exec(String(st).trim());
    if (!m) continue;
    const name = m[1].replace(/^"(.*)"$/, '$1'), attrs = parseUcf(`NET "x" ${m[2]};`).netStatements[0]?.attrs;
    if (!attrs) continue;
    const re = ucfPattern(flat(name), 'i');
    let on = buffers.filter(b => b.names.some(n => re.test(n)));
    // (one in a VHDL block, with no label: #11603)
    const inside = labels ? buffers.filter(b => b.names.some(n => re.test(instanceWithNoLabel(n, labels) ?? ''))) : [];
    if (/[*?]/.test(name)) on = [...new Set([...on, ...inside])];
    else if (!on.length && inside.length === 1) on = inside;
    else if (!on.length && inside.length) { warnings.push(`${file}: "${String(st).trim()}" is not applied: ${inside.length} I/O buffers of the netlist have that name (${inside.map(b => b.names[0]).join(', ')}).`); continue; }
    for (const b of on) out.push({ net: b.net, attrs, by: `INST "${name}"` });
    const { loc, ...rest } = attrs;
    if (!on.length && !placed.some(n => re.test(flat(n)) || (labels && re.test(instanceWithNoLabel(n, labels) ?? ''))) && (Object.keys(rest).length || PIN.test(loc))) missing.push(`INST "${name}" (${Object.entries(attrs).map(([k, v]) => said(k, v)).join(', ')})`);
  }
  return out;
}

/**
 * The constraints' model (readConstraints's of a UCF, or null) with the settings the netlist's source and the UCF's INST give the pads:
 * { model, warnings, missing }, a warning for each setting that another replaces, the INST statements that name no buffer. The same model when they give none.
 * `ucf` false: another format's model, given the pulls that the design instantiates alone.
 */
export function withPadSettings(model, nl, { ucf = true } = {}) {
  const pads = padsOf(nl), warnings = [], missing = [];
  const given = ucf ? [...fromSource(pads, warnings), ...fromInst(model?.other, pads, nl, missing, warnings, model?.name || 'the constraints')]
    : pads.map(({ bit, k, port }) => ({ net: bit, attrs: cellPull(port, k), quiet: true })).filter(g => g.attrs.pull);
  if (!given.length) return { model, warnings, missing };
  const names = pads.map(p => p.bit);
  const add = (m) => {
    const net = portAssignments(m, names, { oneBitBuses: oneBitBusesOf(nl) }).assignments, assignments = Object.defineProperties({}, Object.getOwnPropertyDescriptors(m.assignments));
    for (const n of new Set(given.map(g => g.net))) setByName(assignments, n, Object.assign({}, ...given.filter(g => g.net === n).map(g => g.attrs), byName(net, n)));
    return { net, model: { ...m, assignments, netStatements: [...given.map(({ net: n, attrs }) => ({ net: n, attrs })), ...(m.netStatements ?? [])] } };
  };
  const base = model ?? { assignments: {}, clocks: [], other: [], netStatements: [], config: {}, format: ucf ? 'ucf' : 'xdc', name: null };
  const made = add(base);
  for (const n of new Set(given.map(g => g.net))) {
    const all = given.filter(g => g.net === n);
    for (const k of Object.keys(NAMES)) {
      const wins = byName(made.net, n)?.[k] !== undefined ? { v: byName(made.net, n)[k], by: 'the UCF\'s NET' } : all.filter(g => g.attrs[k] !== undefined).map(g => ({ v: g.attrs[k], by: g.by })).at(-1);
      const lost = all.filter(g => !g.quiet && g.attrs[k] !== undefined && !same(g.attrs[k], wins.v)).at(-1);
      if (lost) warnings.push(`Port <${n}>: ${said(k, wins.v)} (${wins.by}) is taken, not ${said(k, lost.attrs[k])} (${lost.by})`);
    }
  }
  return { model: { ...made.model, ...(base.forPorts ? { forPorts: ports => add(base.forPorts(ports)).model } : {}) }, warnings, missing };
}
