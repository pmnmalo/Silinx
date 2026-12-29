// The readers of a pin that a pad cell of the design drives (#10882). Yosys's iopadmap gives a port no buffer when the design has
// instantiated one on it: what reads the pin itself (`OBUFT x (.I(a), .T(t), .O(io)); assign r = io;`) is left on the pin's net, which
// no input buffer drives, and place and route refuses it. Here, in the finished netlist, the readers take the pad's own input
// buffer: an IOBUF's O, or the O of the IOBUF that an OBUFT becomes, by its name, with its parameters and its attributes. An output of the
// design that copies the pin gets its OBUF. A pin with an input buffer of the design (IBUF, IBUFG) that something else
// reads too, or with two of them, is refused at the buffer's line, as XST does (Xst:2035). An OBUFT and an IBUF on one pin are the two
// halves of a bidirectional pad (#10900): one IOBUF, as ISE's Map makes them; an OBUF and an IBUF too, one that is always on (#11002).
// An IBUF beside an IOBUF, which has its own, is refused. A netlist with no such pin is not touched.
// The other families' the same (#10899, #10787), each with its own pad cells (pad-cells.js): nextpnr refuses such a pin with a message of its
// own, or, on the ECP5 and the MachXO2, builds the pad cell on another pin and drives the design's all the time.
import { asText } from './synth-open-yosys.js';
import { RESYNTH_FILE, SRL_CELLS, SRL_CELLS_FILE, cellCounts, outputs, resynthCommands, utilization } from './synth-open.js';
import { PAD_CELLS } from './pad-cells.js';
import { padPort } from './pad-port.js';
import { portBitName } from './nextpnr-ports.js';

/** The error `text`, at the line of the design that `at` ({ file, line }) says. */
const refuse = (text, at) => { throw Object.assign(new Error(text + (at?.line ? ` (line ${at.line})` : '')), { loc: at, file: at?.file }); };

/** The error of a pin with an input buffer and another reader: what says it. */
const pinReadTwice = (port, cell, type) => `Port <${port}> has illegal connections. This port is connected to an input buffer (${cell}, ${type}) and other components: read the output of the buffer`;

/** The error of an input buffer on an IOBUF's pin (ISE's Map: LIT:118), or on that of the family's own (ioType, its output o). */
const twoInputs = (port, io, input, type, ioType, o) => `Port <${port}>: the ${type} ${input} is beside ${/^[AEIOS]/.test(ioType) ? 'an' : 'a'} ${ioType}, ${io}, which has an input buffer of its own: read the ${o} of ${io}`;

/** The error of a pad cell whose net is several ports of the design, its own not known. */
const whichPort = (ports, cell, type) => `Ports <${ports.join('>, <')}> are one net, that of ${cell} (${type}): connect ${cell} to the port that is its pin, by name`;

/** The error of a pin read beside a pad cell (an iCE40's SB_IO) whose own input is a register's. */
const heldInput = (port, cell, type) => `Port <${port}> is read directly beside ${cell} (${type}), whose own input has a register or a latch (PIN_TYPE): read the pin through ${cell} alone`;

/** What an OBUFT and an input buffer on one pin say when they do not agree: the error of two pins, the warning of two I/O standards. */
const twoPins = (port, out, a, input, b) => `Port <${port}>: its two buffers are one pad, placed on two pins: ${a} (${out}) and ${b} (${input})`;
const twoStandards = file => (port, out, a, input, b) => `Port <${port}>: its two buffers are one pad, with two I/O standards: ${a} (${out}) is kept, ${b} (${input}) is not, unless ${file} ${/s$/.test(file) ? 'give' : 'gives'} one`;

/** The top module's pins, by their net's bit: Map(bit -> { name: the port, or its bit as io[2]; dir }), an output that is another port's
 *  net (`assign r = io;`) in `copies`: [{ port, k, bit, name }]. */
function pinsOf(m) {
  const pins = new Map(), copies = [];
  const all = Object.entries(m.ports).flatMap(([port, p]) => p.bits.map((bit, k) => ({ port, k, bit, dir: p.direction, name: portBitName(port, p, k) })))
    .filter(x => typeof x.bit === 'number');
  // (the pad's own port first: an inout, then an output)
  for (const x of all.sort((a, b) => (a.dir === 'output') - (b.dir === 'output'))) {
    if (!pins.has(x.bit)) pins.set(x.bit, x);
    else if (x.dir === 'output') copies.push(x);
  }
  return { pins, copies };
}

/** The clock buffers that Yosys's clkbufmap puts between a pin and the design's own pad cell on it (a pin that is a clock too):
 *  the pad cell on the pin again, the buffer reading the pin as the design's flip-flops did. */
function padsOnPins(m, cells, { role, clock }) {
  if (!clock) return;
  const reads = c => role(c)?.kind === 'in', padOf = c => (['tri', 'io'].includes(role(c)?.kind) ? role(c).pad : null);
  const portBits = new Set(Object.values(m.ports).flatMap(p => p.bits));
  for (const [name, g] of cells) {
    if (g.type !== clock.type || !name.startsWith('$auto$clkbufmap')) continue;
    const { [clock.i]: [i], [clock.o]: [o] } = g.connections;
    if (portBits.has(i)) {   // (an input: its buffers read the BUFG)
      for (const [, c] of cells) if (reads(c) && c.connections[role(c).pad][0] === o) c.connections[role(c).pad] = [i];
    } else if (portBits.has(o)) {   // (a pin that a pad drives: the pad drives the BUFG, whose output the pin is)
      const pad = cells.find(([, c]) => padOf(c) && c.connections[padOf(c)]?.[0] === i)?.[1];
      if (!pad) continue;
      for (const [, c] of cells) for (const [pin, bits] of Object.entries(c.connections)) if (c.port_directions?.[pin] === 'input' && !reads(c)) c.connections[pin] = bits.map(b => (b === o ? i : b));
      pad.connections[padOf(pad)] = [o];
      g.connections = { [clock.i]: [o], [clock.o]: [i] };
    }
  }
}

/** An OBUFT or an OBUF (`out`: { name, c }) takes the input buffer `half` of its pin, whose cell goes: the parameters and attributes that the OBUFT does not
 *  give itself, in either way. Two LOCs are an error, at the input buffer's line; of two I/O standards the OBUFT's stays, whichever is written
 *  first, with a warning. Returns the warnings. */
function takeInput(m, out, half, port, lineOf, { place, standard, file }) {
  const at = lineOf(half.name), warnings = [];
  const mine = out.c, its = half.c;
  for (const c of [mine, its]) { c.parameters ??= {}; c.attributes ??= {}; }
  const pad = k => `pad_${k.toLowerCase()}`;   // (an attribute as the synthesis keeps it, #10901)
  const of = (c, k) => c.attributes[pad(k)] ?? c.parameters[k];   // (an attribute over the parameter, as XST: Xst:2591)
  const differ = k => of(mine, k) !== undefined && of(its, k) !== undefined && String(of(mine, k)).trim().toUpperCase() !== String(of(its, k)).trim().toUpperCase();
  const say = (text, k) => text(port, out.name, of(mine, k), half.name, of(its, k));
  if (differ(place)) refuse(say(twoPins, place), at);
  if (differ(standard)) warnings.push(say(twoStandards(file), standard) + (at?.line ? ` (line ${at.line})` : ''));
  const given = new Set([...Object.keys(mine.parameters).flatMap(k => [k, pad(k)]), ...Object.keys(mine.attributes).flatMap(k => [k, k.replace(/^pad_/, '').toUpperCase()])]);
  for (const kind of ['parameters', 'attributes']) for (const [k, v] of Object.entries(its[kind])) if (!given.has(k)) mine[kind][k] = v;
  mine.attributes.half_of_pad = half.name;   // (the UCF's INST may name it: pad-settings.js)
  delete m.cells[half.name];
  return warnings;
}

/**
 * The netlist (`json`: Yosys's, a text or its object) with each reader of a pin on the pad cell's input buffer: { json: the new object,
 * pads: [{ cell, port, was: the cell's type before, input: the input buffer it took }], outputs: the ports given an OBUF,
 * warnings }, or null: no such pin.
 * lineOf(cell): where the design places it, { file, line }, for the error; kit: the family's pad cells (pad-cells.js); nameOf(cell, type):
 * the type the design gives it (an ECP5's IB is a TRELLIS_IO in the netlist); portOf(cell, pin, ports): which of the ports on its net is the pin
 * of a pad cell (pad-port.js), null when it is not known.
 */
export function readThroughPads(json, top, lineOf = () => null, kit = PAD_CELLS.xilinx, nameOf = (_, type) => type, portOf = (cell, pin, ports) => ports[0]) {
  const text = asText(json), found = text ? JSON.parse(text) : json, all = Object.values(found.modules ?? {});
  const m = found.modules?.[top] || all.find(x => Number(x.attributes?.top)) || all[0];   // (an escaped name is written without its \)
  if (!m) return null;
  const cells = Object.entries(m.cells ?? {}), drivers = new Map(), always = new Map(), buffers = new Map(), readers = new Map();
  const put = (map, key, v) => { if (map.has(key)) map.get(key).push(v); else map.set(key, [v]); };
  const { role } = kit;
  padsOnPins(m, cells, kit);
  for (const [name, c] of cells) {
    const is = role(c), bit = is && is.kind !== 'in' && c.connections[is.pad]?.[0];
    if (typeof bit === 'number') put(is.kind === 'out' ? always : drivers, bit, { name, c, is });
  }
  const { pins, copies } = pinsOf(m);
  for (const [name, c] of cells) {
    const is = role(c);
    for (const [pin, bits] of Object.entries(c.connections)) {
      const half = is?.kind === 'in' && pin === is.pad;   // (an ECP5's is an inout)
      if (!half && c.port_directions?.[pin] !== 'input') continue;
      bits.forEach((bit, k) => { if (pins.has(bit)) put(half ? buffers : readers, bit, { name, c, pin, k, o: is?.o }); });
    }
  }
  // (a pad cell on a net of several ports: the one it is on is its pin, the others copies)
  for (const [bit, ds] of [...drivers, ...always]) {
    const same = copies.filter(x => x.bit === bit);
    if (!same.length || ds.length !== 1) continue;
    const { name, c, is } = ds[0], ports = [pins.get(bit), ...same], type = nameOf(name, c.type), own = portOf(name, kit.padPin?.(type) ?? is.pad, ports);
    if (!own) refuse(whichPort(ports.map(x => x.name), name, type), lineOf(name));
    if (own === ports[0]) continue;
    copies.splice(copies.indexOf(own), 1, ports[0]);
    pins.set(bit, own);
  }
  const port = (bit) => copies.filter(x => x.bit === bit);
  for (const [bit, bs] of buffers) {
    if (bs.length < 2 && !readers.has(bit) && !port(bit).length && !(kit.whole && (drivers.has(bit) || always.has(bit)))) continue;
    refuse(pinReadTwice(pins.get(bit).name, bs.at(-1).name, nameOf(bs.at(-1).name, bs.at(-1).c.type)), lineOf(bs.at(-1).name));
  }
  const pads = [], outputs = [], warnings = [];
  let next = 0;
  const fresh = () => {
    if (!next) for (const x of [...Object.values(m.ports), ...Object.values(m.netnames ?? {})].flatMap(o => o.bits).concat(cells.flatMap(([, c]) => Object.values(c.connections).flat()))) if (typeof x === 'number' && x >= next) next = x + 1;
    return next++;
  };
  // (an OBUF matters beside an input buffer only: the two are a pad that is always on)
  for (const [bit, ds] of always) if (buffers.has(bit) && !drivers.has(bit)) drivers.set(bit, ds);
  for (const [bit, ds] of drivers) {
    const rs = readers.get(bit) ?? [], outs = port(bit), half = buffers.get(bit)?.[0];
    if (ds.length !== 1 || !pins.has(bit) || !(rs.length || outs.length || half)) continue;
    const { name, c, is } = ds[0], was = c.type, port1 = pins.get(bit).name, own = kit.io.o ?? is.o;
    if (half && is.kind === 'io') refuse(twoInputs(port1, name, half.name, nameOf(half.name, half.c.type), nameOf(name, was), own), lineOf(half.name));
    if (is.held) refuse(heldInput(port1, name, was), lineOf(name));
    if (half) warnings.push(...takeInput(m, ds[0], half, port1, lineOf, kit));
    if (is.kind !== 'io') { c.parameters ??= {}; kit.io.make(c, is.pad); }
    if (half) c.connections[own] = half.c.connections[half.o];
    if (typeof c.connections[own]?.[0] !== 'number') c.connections[own] = [fresh()];
    c.port_directions[own] = 'output';
    const o = c.connections[own][0];
    for (const r of rs) r.c.connections[r.pin][r.k] = o;
    for (const x of outs) {
      const buf = kit.out, out = buf ? fresh() : o;   // (none: nextpnr gives the port its own)
      if (buf) m.cells[`$iopadmap$${top}.${x.name}`] = { hide_name: 1, type: buf.type, parameters: {}, attributes: { keep: '1'.padStart(32, '0') }, port_directions: { [buf.i]: 'input', [buf.o]: 'output' }, connections: { [buf.i]: [o], [buf.o]: [out] } };
      m.ports[x.port].bits[x.k] = out;
      if (m.netnames?.[x.port]) m.netnames[x.port].bits[x.k] = out;
      outputs.push(x.name);
    }
    // (Yosys makes an output of an inout that the design only drives through its pads)
    if (kit.inout) m.ports[pins.get(bit).port].direction = 'inout';
    pads.push({ cell: name, port: pins.get(bit).name, was, ...(half && { input: half.name }) });
  }
  return pads.length ? { json: found, pads, outputs, warnings } : null;
}

const padsMade = (r, input, kit) => {
  const json = r.files?.[`${r.top}.json`], of = cell => input.instances?.find(i => i.name === cell);
  return json ? readThroughPads(json, r.top, cell => of(cell)?.at ?? null, kit, (cell, type) => of(cell)?.cell ?? type, (cell, pin, ports) => padPort(input.text ?? '', cell, pin, ports)) : null;
};

/** A synthesis's result (r) with its netlist read through its pads, written again by Yosys: its cells, its files; r.pads what was
 *  changed; r itself when no pin asks for it. input.instances: the design's primitives, { name, at: { file, line } }. */
export async function padsResult(r, input, { run } = {}) {
  const top = r.top, made = padsMade(r, input);
  if (!made || !run) return r;
  const out = await run(['-q', '-p', resynthCommands(top)], { [RESYNTH_FILE]: JSON.stringify(made.json), [SRL_CELLS_FILE]: SRL_CELLS }, () => {});
  const json = out[`${top}.json`], cells = cellCounts(json, top);
  return { ...r, cells, util: utilization(cells), warnings: [...r.warnings, ...made.warnings], pads: made.pads, files: { ...r.files, [`${top}.json`]: json, [`${top}_yosys.v`]: out[`${top}_yosys.v`] || '', [`${top}_stat.txt`]: out[`${top}_stat.txt`] || '' } };
}

/** The same of a synthesis by a script of the family's own (synth-script.js), kit its pad cells: the netlist as made here, its Verilog and its
 *  statistics written again by Yosys; counted(counts): its resources. */
export async function padsScripted(r, input, { run }, kit, counted) {
  const made = padsMade(r, input, kit);
  if (!made) return r;
  const { top } = r, json = JSON.stringify(made.json, null, 2), cells = cellCounts(json, top);
  const out = await run(['-q', '-p', `read_json ${RESYNTH_FILE}; ${outputs(top)}`], { [RESYNTH_FILE]: json }, () => {});
  return { ...r, cells, util: counted(cells), warnings: [...r.warnings, ...made.warnings], pads: made.pads,
    files: { ...r.files, [`${top}.json`]: json, [`${top}_yosys.v`]: asText(out[`${top}_yosys.v`]), [`${top}_stat.txt`]: asText(out[`${top}_stat.txt`]) } };
}
