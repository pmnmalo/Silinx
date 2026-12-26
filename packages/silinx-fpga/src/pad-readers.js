// The readers of a pin that a pad cell of the design drives (#10882). Yosys's iopadmap gives a port no buffer when the design has
// instantiated one on it: what reads the pin itself (`OBUFT x (.I(a), .T(t), .O(io)); assign r = io;`) is left on the pin's net, which
// no input buffer drives, and place and route refuses it. Here, in the finished netlist, the readers take the pad's own input
// buffer: an IOBUF's O, or the O of the IOBUF that an OBUFT becomes, by its name, with its parameters and its attributes. An output of the
// design that copies the pin gets its OBUF. A pin with an input buffer of the design (IBUF, IBUFG) that something else
// reads too, or with two of them, is refused at the buffer's line, as XST does (Xst:2035). An OBUFT and an IBUF on one pin are the two
// halves of a bidirectional pad (#10900): one IOBUF, as ISE's Map makes them; an OBUF and an IBUF too, one that is always on (#11002).
// An IBUF beside an IOBUF, which has its own, is refused. A netlist with no such pin is not touched.
import { asText } from './synth-open-yosys.js';
import { RESYNTH_FILE, SRL_CELLS, SRL_CELLS_FILE, cellCounts, resynthCommands, utilization } from './synth-open.js';

const DRIVES = { OBUFT: 'O', IOBUF: 'IO' }, READS = /^IBUFG?$/;

/** The error `text`, at the line of the design that `at` ({ file, line }) says. */
const refuse = (text, at) => { throw Object.assign(new Error(text + (at?.line ? ` (line ${at.line})` : '')), { loc: at, file: at?.file }); };

/** The error of a pin with an input buffer and another reader: what says it. */
const pinReadTwice = (port, cell, type) => `Port <${port}> has illegal connections. This port is connected to an input buffer (${cell}, ${type}) and other components: read the output of the buffer`;

/** The error of an input buffer on an IOBUF's pin (ISE's Map: LIT:118). */
const twoInputs = (port, io, input, type) => `Port <${port}>: the ${type} ${input} is beside an IOBUF, ${io}, which has an input buffer of its own: read the O of ${io}`;

/** What an OBUFT and an input buffer on one pin say when they do not agree: the error of two pins, the warning of two I/O standards. */
const twoPins = (port, out, a, input, b) => `Port <${port}>: its two buffers are one pad, placed on two pins: ${a} (${out}) and ${b} (${input})`;
const twoStandards = (port, out, a, input, b) => `Port <${port}>: its two buffers are one pad, with two I/O standards: ${a} (${out}) is kept, ${b} (${input}) is not, unless the UCF gives one`;

/** The top module's pins, by their net's bit: Map(bit -> { name: the port, or its bit as io[2]; dir }), an output that is another port's
 *  net (`assign r = io;`) in `copies`: [{ port, k, bit, name }]. */
function pinsOf(m) {
  const pins = new Map(), copies = [];
  const all = Object.entries(m.ports).flatMap(([port, p]) => p.bits.map((bit, k) => ({ port, k, bit, dir: p.direction, name: p.bits.length > 1 ? `${port}[${k + (p.offset || 0)}]` : port })))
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
function padsOnPins(m, cells) {
  const portBits = new Set(Object.values(m.ports).flatMap(p => p.bits));
  for (const [name, g] of cells) {
    if (g.type !== 'BUFG' || !name.startsWith('$auto$clkbufmap')) continue;
    const { I: [i], O: [o] } = g.connections;
    if (portBits.has(i)) {   // (an input: its buffers read the BUFG)
      for (const [, c] of cells) if (READS.test(c.type) && c.connections.I[0] === o) c.connections.I = [i];
    } else if (portBits.has(o)) {   // (a pin that a pad drives: the pad drives the BUFG, whose output the pin is)
      const pad = cells.find(([, c]) => DRIVES[c.type] && c.connections[DRIVES[c.type]]?.[0] === i)?.[1];
      if (!pad) continue;
      for (const [, c] of cells) for (const [pin, bits] of Object.entries(c.connections)) if (c.port_directions?.[pin] === 'input' && !READS.test(c.type)) c.connections[pin] = bits.map(b => (b === o ? i : b));
      pad.connections[DRIVES[pad.type]] = [o];
      g.connections = { I: [o], O: [i] };
    }
  }
}

/** An OBUFT or an OBUF (`out`: { name, c }) takes the input buffer `half` of its pin, whose cell goes: the parameters and attributes that the OBUFT does not
 *  give itself, in either way. Two LOCs are an error, at the input buffer's line; of two I/O standards the OBUFT's stays, whichever is written
 *  first, with a warning. Returns the warnings. */
function takeInput(m, out, half, port, lineOf) {
  const at = lineOf(half.name), warnings = [];
  const mine = out.c, its = half.c;
  for (const c of [mine, its]) { c.parameters ??= {}; c.attributes ??= {}; }
  const pad = k => `pad_${k.toLowerCase()}`;   // (an attribute as the synthesis keeps it, #10901)
  const of = (c, k) => c.attributes[pad(k)] ?? c.parameters[k];   // (an attribute over the parameter, as XST: Xst:2591)
  const differ = k => of(mine, k) !== undefined && of(its, k) !== undefined && String(of(mine, k)).trim().toUpperCase() !== String(of(its, k)).trim().toUpperCase();
  const say = (text, k) => text(port, out.name, of(mine, k), half.name, of(its, k));
  if (differ('LOC')) refuse(say(twoPins, 'LOC'), at);
  if (differ('IOSTANDARD')) warnings.push(say(twoStandards, 'IOSTANDARD') + (at?.line ? ` (line ${at.line})` : ''));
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
 * lineOf(cell): where the design places it, { file, line }, for the error.
 */
export function readThroughPads(json, top, lineOf = () => null) {
  const text = asText(json), found = text ? JSON.parse(text) : json, all = Object.values(found.modules ?? {});
  const m = found.modules?.[top] || all.find(x => Number(x.attributes?.top)) || all[0];   // (an escaped name is written without its \)
  if (!m) return null;
  const cells = Object.entries(m.cells ?? {}), drivers = new Map(), always = new Map(), buffers = new Map(), readers = new Map();
  const put = (map, key, v) => { if (map.has(key)) map.get(key).push(v); else map.set(key, [v]); };
  padsOnPins(m, cells);
  for (const [name, c] of cells) {
    const pad = DRIVES[c.type] ?? (c.type === 'OBUF' ? 'O' : ''), bit = c.connections[pad]?.[0];
    if (typeof bit === 'number') put(c.type === 'OBUF' ? always : drivers, bit, { name, c });
  }
  const { pins, copies } = pinsOf(m);
  for (const [name, c] of cells) {
    for (const [pin, bits] of Object.entries(c.connections)) {
      if (c.port_directions?.[pin] !== 'input') continue;
      bits.forEach((bit, k) => { if (pins.has(bit)) put(READS.test(c.type) ? buffers : readers, bit, { name, c, pin, k }); });
    }
  }
  const port = (bit) => copies.filter(x => x.bit === bit);
  for (const [bit, bs] of buffers) {
    if (bs.length < 2 && !readers.has(bit) && !port(bit).length) continue;
    refuse(pinReadTwice(pins.get(bit).name, bs.at(-1).name, bs.at(-1).c.type), lineOf(bs.at(-1).name));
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
    const { name, c } = ds[0], was = c.type;
    if (half && was === 'IOBUF') refuse(twoInputs(pins.get(bit).name, name, half.name, half.c.type), lineOf(half.name));
    if (half) warnings.push(...takeInput(m, ds[0], half, pins.get(bit).name, lineOf));
    if (was !== 'IOBUF') {
      c.type = 'IOBUF';
      const { O: _, ...rest } = c.connections, { O: __, ...dirs } = c.port_directions;
      c.connections = { T: ['0'], ...rest, IO: [bit] };
      c.port_directions = { T: 'input', ...dirs, IO: 'inout' };
    }
    if (half) c.connections.O = half.c.connections.O;
    if (typeof c.connections.O?.[0] !== 'number') c.connections.O = [fresh()];
    c.port_directions.O = 'output';
    const o = c.connections.O[0];
    for (const r of rs) r.c.connections[r.pin][r.k] = o;
    for (const x of outs) {
      const out = fresh();
      m.cells[`$iopadmap$${top}.${x.name}`] = { hide_name: 1, type: 'OBUF', parameters: {}, attributes: { keep: '1'.padStart(32, '0') }, port_directions: { I: 'input', O: 'output' }, connections: { I: [o], O: [out] } };
      m.ports[x.port].bits[x.k] = out;
      if (m.netnames?.[x.port]) m.netnames[x.port].bits[x.k] = out;
      outputs.push(x.name);
    }
    pads.push({ cell: name, port: pins.get(bit).name, was, ...(half && { input: half.name }) });
  }
  return pads.length ? { json: found, pads, outputs, warnings } : null;
}

/** A synthesis's result (r) with its netlist read through its pads, written again by Yosys: its cells, its files; r.pads what was
 *  changed; r itself when no pin asks for it. input.instances: the design's primitives, { name, at: { file, line } }. */
export async function padsResult(r, input, { run } = {}) {
  const top = r.top, j0 = r.files?.[`${top}.json`];
  if (!j0 || !run) return r;
  const made = readThroughPads(j0, top, cell => input.instances?.find(i => i.name === cell)?.at ?? null);
  if (!made) return r;
  const out = await run(['-q', '-p', resynthCommands(top)], { [RESYNTH_FILE]: JSON.stringify(made.json), [SRL_CELLS_FILE]: SRL_CELLS }, () => {});
  const json = out[`${top}.json`], cells = cellCounts(json, top);
  return { ...r, cells, util: utilization(cells), warnings: [...r.warnings, ...made.warnings], pads: made.pads, files: { ...r.files, [`${top}.json`]: json, [`${top}_yosys.v`]: out[`${top}_yosys.v`] || '', [`${top}_stat.txt`]: out[`${top}_stat.txt`] || '' } };
}
