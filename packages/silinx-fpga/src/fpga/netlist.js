// Silinx - the netlist of open synthesis, as the packer and placer read it (browser + Node).
//
// Yosys's JSON netlist (write_json after synth_xilinx -family xc3se) names every wire bit with a
// number; a cell's connection is a list of those numbers (or the constants "0" / "1" / "x" / "z").
// readYosysJson turns the top module into plain objects that the packer can walk both ways
// (cell -> nets on its pins, net -> its driver and its loads):
//
//   const nl = readYosysJson(json, { top })
//   nl = { name,
//          ports: [{ name, dir: 'in' | 'out' | 'inout', bits: [{ net, name }], oneBitBus: true (a [0:0] / (0 downto 0) port, #2229) }]
//                   bit names as in UCF: led<3>
//          cells: [{ name, type, params: { INIT: '0110…' (msb first) … }, attrs, pins: { I0: net … }, dirs: { I0: 'input' … },
//                   undriven: [pins Yosys left undriven (x / z), tied to 0] (when there are any) }]
//          nets:  [{ id, name, const: 0 | 1 | undefined, driver: { cell, pin } | null, port: 'name<3>' | null,
//                    loads: [{ cell, pin }] }] }
//   (cells and nets refer to each other by index; nets[0] is the constant 0, nets[1] the constant 1)
//
// Parameters are kept as Yosys writes them: binary strings, most significant bit first (a
// string parameter that looks binary gets a trailing space in Yosys's JSON; it is trimmed).
// paramBits / paramInt read them.

import { bitName } from '../ucf.js';

/** The highest net number of a Yosys JSON module (its ports', cells' and net names' bits; 0: none), from which new nets are
 *  numbered. With a loop: a list as long as the design is too many arguments for one call (Math.max(...bits), #10352). */
export function highestBit({ ports, cells, netnames }) {
  let top = 0;
  const see = bits => { for (const b of bits) if (typeof b === 'number' && b > top) top = b; };
  for (const p of Object.values(ports || {})) see(p.bits);
  for (const c of Object.values(cells || {})) for (const bits of Object.values(c.connections || {})) see(bits);
  for (const n of Object.values(netnames || {})) see(n.bits);
  return top;
}

/** The bits of a parameter value, least significant first (x / z read as 0). */
export function paramBits(v) {
  const s = String(v ?? '').trim();
  if (!/^[01xz]+$/i.test(s)) return null;
  return [...s].reverse().map(c => (c === '1' ? 1 : 0));
}

/** A parameter as a number (binary string or number); `dflt` when it is missing. */
export function paramInt(v, dflt = 0) {
  if (v === undefined || v === null || v === '') return dflt;
  if (typeof v === 'number') return v;
  const b = paramBits(v);
  if (!b) return Number.isNaN(+v) ? dflt : +v;
  let n = 0;
  for (let i = b.length - 1; i >= 0; i--) n = n * 2 + b[i];
  return n;
}

/**
 * Pick the top module: the one named, else the one Yosys marked top, else the only module that is not a black box.
 * A named one is found with or without its backslash (#5605): a public name that starts with `$` or a digit
 * (`\$__SHREG_DFF_P_`, `\1dff`) is "\\$__SHREG_DFF_P_" in Yosys 0.70's JSON, "$__SHREG_DFF_P_" in 0.71's.
 */
export function topModule(json, top) {
  const mods = json.modules || {};
  if (top) {
    const name = [top, top.replace(/^\\/, ''), `\\${top}`].find(n => Object.hasOwn(mods, n));
    if (!name) throw new Error(`netlist: no module '${top}'`);
    return [name, mods[name]];
  }
  const real = Object.entries(mods).filter(([, m]) => !paramInt(m.attributes?.blackbox));
  const marked = real.find(([, m]) => paramInt(m.attributes?.top));
  if (marked) return marked;
  if (real.length === 1) return real[0];
  throw new Error(`netlist: which top module? (${real.map(([n]) => n).join(', ') || 'none'})`);
}

/** The netlist's text for nextpnr, without its scope_labels: nextpnr numbers a routed design's nets after the names it has read, and
 *  one more of them would change the file with nothing in the design changed (#11325). */
export function withoutLabels(text) {
  if (!text.includes('"scope_labels"')) return text;
  const j = JSON.parse(text);
  for (const m of Object.values(j.modules ?? {})) delete m.attributes?.scope_labels;
  return JSON.stringify(j);
}

/** Read Yosys's JSON netlist (object or text). */
export function readYosysJson(json, { top } = {}) {
  if (typeof json === 'string') json = JSON.parse(json);
  const [name, mod] = topModule(json, top);
  const nets = [
    { id: 0, name: '<const0>', const: 0, driver: null, port: null, loads: [] },
    { id: 1, name: '<const1>', const: 1, driver: null, port: null, loads: [] },
  ];
  const byBit = new Map();
  const netOf = b => {
    // undriven ('x', 'z') inputs are tied to 0, as the FPGA's unused inputs read
    if (typeof b === 'string') return b === '1' ? 1 : 0;
    let k = byBit.get(b);
    if (k === undefined) { k = nets.length; byBit.set(b, k); nets.push({ id: k, name: null, driver: null, port: null, loads: [] }); }
    return k;
  };

  // ports: bit names as UCF writes them (bus bits name<i>, i counted as the HDL declares them;
  // escaped names as XST's: \opcode[0]  -> _opcode[0]_)
  const ports = [];
  for (const [yname, p] of Object.entries(mod.ports || {})) {
    // Yosys leaves the escape of a name whose text starts with '\', '$' or a digit (a VHDL extended
    // identifier \Mixed\ is \\Mixed\ in its JSON, the Verilog \1abc  is \1abc): the name is the text
    const pname = /^\\[\\$0-9]/.test(yname) ? yname.slice(1) : yname;
    const dir = p.direction === 'input' ? 'in' : p.direction === 'output' ? 'out' : 'inout';
    const w = p.bits.length, off = p.offset ?? 0, bus = w > 1 || p.offset !== undefined || p.upto !== undefined;
    const bits = p.bits.map((b, i) => {
      const idx = p.upto ? off + (w - 1 - i) : off + i;
      return { net: netOf(b), name: bus ? bitName(pname, idx) : bitName(pname) };
    });
    // a one-bit bus with no offset ([0:0], std_logic_vector(0 downto 0)) is x, as a scalar, but its UCF name x<0>: Yosys marks it
    const oneBit = !bus && mod.netnames?.[yname]?.attributes?.single_bit_vector !== undefined;
    // (its pad's settings given in the source: pad_drive…, #10901)
    const attrs = mod.netnames?.[yname]?.attributes, pad = attrs && Object.keys(attrs).some(k => k.startsWith('pad_')) ? attrs : null;
    ports.push({ name: pname, dir, bits, ...(oneBit ? { oneBitBus: true } : {}), ...(pad ? { pad } : {}) });
    for (const b of bits) if (nets[b.net].const === undefined) nets[b.net].port = b.name;
  }

  // net names: a port bit's name first, then the shortest visible name Yosys kept for that bit
  const named = new Map();
  for (const [nname, n] of Object.entries(mod.netnames || {})) {
    const hidden = n.hide_name ? 1 : 0;
    n.bits.forEach((b, i) => {
      if (typeof b === 'string') return;
      const full = n.bits.length > 1 ? `${nname}<${(n.offset ?? 0) + (n.upto ? n.bits.length - 1 - i : i)}>` : nname;
      const prev = named.get(b);
      if (!prev || hidden < prev.hidden || (hidden === prev.hidden && full.length < prev.name.length)) named.set(b, { name: full, hidden });
    });
  }

  const nameOf = (b, k) => nets[k].port || named.get(b)?.name || `n${b}`;
  const cells = [];
  for (const [cname, c] of Object.entries(mod.cells || {})) {
    const cell = { name: cname.replace(/^\\/, ''), type: c.type, params: {}, attrs: c.attributes || {}, pins: {}, dirs: c.port_directions || {} };
    for (const [k, v] of Object.entries(c.parameters || {})) cell.params[k] = typeof v === 'string' ? v.replace(/ $/, '') : v;
    const ci = cells.length;
    for (const [pin, bits] of Object.entries(c.connections || {})) {
      // multi-bit pins (block RAMs, multipliers) are named PIN<i>, like the UNISIM ports' bits
      bits.forEach((b, i) => {
        const pn = bits.length > 1 ? `${pin}<${i}>` : pin;
        const k = netOf(b);
        cell.pins[pn] = k;
        // inputs Yosys leaves undriven (x / z) are tied to 0 above; which ones they were is kept
        if (b === 'x' || b === 'z') (cell.undriven ||= []).push(pn);
        if (cell.dirs[pin] === 'output') {
          if (k > 1) {
            if (nets[k].driver) throw new Error(`netlist: net ${nameOf(b, k)} has two drivers (${cells[nets[k].driver.cell].name}, ${cell.name})`);
            nets[k].driver = { cell: ci, pin: pn };
          }
        } else nets[k].loads.push({ cell: ci, pin: pn });
      });
    }
    cells.push(cell);
  }
  // names last: the cells add nets too
  for (const [b, k] of byBit) nets[k].name = nameOf(b, k);
  // nets that only exist as names (not connected to anything) are not needed; their ids stay
  const padCells = mod.attributes?.pad_cells;   // (the I/O buffers the design places, those with nothing to do too: #10901)
  const labels = mod.attributes?.scope_labels;   // (the VHDL blocks' and if-generates' paths: #11603)
  return { name, ports, cells, nets, ...(padCells ? { padCells: padCells.split(' ') } : {}), ...(labels ? { labels: labels.split(' ') } : {}) };
}

/** The value a flip-flop or a latch starts at: its INIT, else (none, or the synthesis's x: the source writes none) its library's
 *  own, 1 with a set or a preset (high) and 0 otherwise (#11726). */
export function startValue(params, high) {
  const known = /([01])\s*$/.exec(String(params?.INIT ?? ''));
  return known ? Number(known[1]) : high ? 1 : 0;
}

/** The set and preset flip-flops and latches of a Yosys JSON module that start at 1, with that 1 written in their INIT: nextpnr
 *  takes one with none as 0, and its routed design does not say what the cell was (#11726). In place. */
export function writeHighStarts(mod) {
  for (const c of Object.values(mod.cells || {})) if (/^(FD[PS]E?|LDPE?)(_1)?$/.test(c.type) && startValue(c.parameters, true)) c.parameters = { ...c.parameters, INIT: '1' };
}
