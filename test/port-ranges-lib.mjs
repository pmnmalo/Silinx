// The builds of test/port-ranges-*.test.js (#11628): a design whose output port y has two bits, of a declared range, built on a family with a pin
// for each bit by its own index: the same bitstream as with (1 downto 0), and not that of the two bits swapped; the warnings of each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { routedPortsAs } from '../core/flow-models-nextpnr.js';
import { portBitName } from '../packages/silinx-fpga/src/port-names.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';

const vhdl = (range, i, j, x = 'a', y = 'b') => ({ lang: 'vhdl', bits: [i, j], text: `library ieee; use ieee.std_logic_1164.all;
entity top is port (a, b : in std_logic; y : out std_logic_vector(${range})); end;
architecture r of top is begin y(${i}) <= ${x}; y(${j}) <= ${y}; end;
` });
const verilog = (range, i, j) => ({ lang: 'verilog', bits: [i, j], text: `module top(input a, b, output [${range}] y);\n  assign y[${i}] = a;\n  assign y[${j}] = b;\nendmodule\n` });
export const DOWN = vhdl('1 downto 0', 0, 1), SWAPPED = vhdl('1 downto 0', 0, 1, 'b', 'a');
/** The same design with its port declared of the other ranges. */
export const RANGES = { '(0 to 1)': vhdl('0 to 1', 0, 1), '(3 downto 2)': vhdl('3 downto 2', 2, 3), '(2 to 3)': vhdl('2 to 3', 2, 3), '[0:1]': verilog('0:1', 0, 1), '[3:2]': verilog('3:2', 2, 3) };
/** The ports of a design by their pins: [[port, pin]], y's bits by their own indexes. */
export const pinsOf = ({ bits: [i, j] }, [a, b, y0, y1]) => [['a', a], ['b', b], [`y[${i}]`, y0], [`y[${j}]`, y1]];

// Ports of one bit, a's and b's to y's and z's: scalars, and vectors of one element of another index than 0
const one = (dir, bit) => n => `${n} : ${dir} std_logic${bit == null ? '' : `_vector(${bit === 3 ? '3 to 3' : '5 downto 5'})`}`;
const ones = (i, o) => ({ lang: 'vhdl', pins: [['a', i], ['b', i], ['y', o], ['z', o]].map(([n, k]) => (k == null ? n : `${n}[${k}]`)), text: `library ieee; use ieee.std_logic_1164.all;
entity top is port (${['a', 'b'].map(one('in', i)).join('; ')}; ${['y', 'z'].map(one('out', o)).join('; ')}); end;
architecture r of top is begin ${[['y', 'a'], ['z', 'b']].map(([q, d]) => `${q}${o == null ? '' : `(${o})`} <= ${d}${i == null ? '' : `(${i})`};`).join(' ')} end;
` });
export const SCALARS = ones(null, null);
export const ONE_BIT = { 'inputs (5 downto 5), outputs (3 to 3)': ones(5, 3), 'inputs (3 to 3), outputs (5 downto 5)': ones(3, 5),
  '[5:5], [3:3]': { lang: 'verilog', pins: ['a[5]', 'b[5]', 'y[3]', 'z[3]'], text: 'module top(input [5:5] a, b, output [3:3] y, z);\n  assign y[3] = a[5];\n  assign z[3] = b[5];\nendmodule\n' } };

// The same with an input, an output and an inout of the range, and logic between them. With logic to place the bitstream follows the order of a port's bits,
// so what is compared is each bit's pad. io: false, with no inout (the Cyclone V has no output with an enable)
const vhdlIo = (range, i, j) => ({ lang: 'vhdl', bits: [i, j], text: io => `library ieee; use ieee.std_logic_1164.all;
entity top is port (a : in std_logic_vector(${range}); y : out std_logic_vector(${range})${io ? `; io : inout std_logic_vector(${range})` : ''}); end;
architecture r of top is begin
  y(${i}) <= a(${i}); y(${j}) <= ${io ? `io(${j}) and io(${i}) and ` : ''}not a(${j});
${io ? `  io(${i}) <= a(${j}) when a(${i}) = '1' else 'Z'; io(${j}) <= '0' when a(${j}) = '1' else 'Z';\n` : ''}end;
` });
const verilogIo = (range, i, j) => ({ lang: 'verilog', bits: [i, j], text: io => `module top(input [${range}] a, output [${range}] y${io ? `, inout [${range}] io` : ''});
  assign y[${i}] = a[${i}];
  assign y[${j}] = ${io ? `io[${j}] & io[${i}] & ` : ''}~a[${j}];
${io ? `  assign io[${i}] = a[${i}] ? a[${j}] : 1'bz;\n  assign io[${j}] = a[${j}] ? 1'b0 : 1'bz;\n` : ''}endmodule
` });
export const IO_RANGES = { '(1 downto 0)': vhdlIo('1 downto 0', 0, 1), '(0 to 1)': vhdlIo('0 to 1', 0, 1), '(3 downto 2)': vhdlIo('3 downto 2', 2, 3), '[0:1]': verilogIo('0:1', 0, 1) };

/** Those designs' ports by their pins, two of a's, of y's and (when there are six) of io's, each bit by its own index. */
export const ioPins = (bits, pins) => ['a', 'y', 'io'].slice(0, pins.length / 2).flatMap((p, k) => bits.map((i, n) => [`${p}[${i}]`, pins[2 * k + n]]));

// Where each port's bit is on the chip, in nextpnr's routed design: { 'io[0]': its pad's site }, the bit named by its own index. The cells on the port's own
// net are its pad alone (a 7-series pad has several, of one site).
function padsOf(routed, netlist) {
  const text = typeof routed === 'string' ? routed : new TextDecoder().decode(routed), { modules } = JSON.parse(routedPortsAs(text, netlist, 'top'));
  const m = modules.top ?? Object.values(modules)[0], cells = Object.values(m.cells).filter(c => c.attributes?.NEXTPNR_BEL);
  // (the Spartan-6's has no ports: its pads are named by them, io<2>)
  const own = Object.entries(m.cells).filter(([n, c]) => c.type === 'IOB' && /<\d+>$/.test(n));
  if (own.length) return Object.fromEntries(own.map(([n, c]) => [n.replace(/<(\d+)>/, '[$1]'), c.attributes.NEXTPNR_BEL]));
  return Object.fromEntries(Object.entries(m.ports).flatMap(([n, p]) => p.bits.map((b, k) => [portBitName(n, p, k),
    [...new Set(cells.filter(c => Object.values(c.connections).flat().includes(b)).map(c => c.attributes.NEXTPNR_BEL.replace(/(\/IOB_X\d+Y\d+)\..*$/, '$1')))].join(' ')])));
}

/** The builds of a family: build(d, places, engines) -> the flow's files, d a design ({ lang, text }), places its ports by their pins; no warning in it. */
export function familyBuild({ spec, nextpnr, ext, line, io = {} }) {
  return async (d, places, engines = nextpnr) => {
    const files = {}, log = [];
    const r = await runOpenFlow({ top: 'top', steps: ['synth', 'translate', 'par', 'bitgen'], ...spec }, { log: l => log.push(l), sources: () => [{ path: d.lang === 'vhdl' ? 'top.vhd' : 'top.v', lang: d.lang, text: d.text }],
      ucf: places.map(([p, x]) => line(p, x)).join(''), ucfName: `top.${ext}`, yosys: yosysNode, nextpnr: engines, write: (n, x) => { files[n] = x; return n; }, read: n => files[n] ?? null, save: () => {}, ...io });
    assert.ok(r.ok, r.error);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    return files;
  };
}

/** The bitstream of a build's files, but its header (its comments, the bytes that change from run to run). */
export function bitstreamOf(files, header = 0) {
  const bit = Object.keys(files).filter(n => /\.(bit|bin|fs|rbf)(\.b64)?$/.test(n)).at(-1);
  assert.ok(bit, `no bitstream: ${Object.keys(files).join(' ')}`);
  const x = files[bit];
  return typeof x === 'string' ? x.split('\n').filter(l => !l.startsWith('//')).join('\n') : Buffer.from(x).subarray(header).toString('base64');
}

/** The test of a family: spec (its device), nextpnr (io.nextpnr's), ext (its constraints' extension), pins (two inputs' and y's two bits', then the inout's; four, a family
 *  with no inout), line (a port's
 *  pin as its constraints say it), io (its io's other entries), header (the bitstream's bytes that change from run to run),
 *  byName: its router's ways follow the nets' names (y[3], y), so a bitstream compares only between designs of the same names. */
export function rangesTest(name, { spec, nextpnr, ext, pins, line, io = {}, header = 0, byName = false }) {
  const build = familyBuild({ spec, nextpnr, ext, line, io });
  test(`${name}: a port of any declared range has its own pins, the bitstream that of (1 downto 0), no warning`, { timeout: 600000 }, async () => {
    const bitstream = async d => bitstreamOf(await build(d, pinsOf(d, pins)), header);
    const [down, swapped] = [await bitstream(DOWN), await bitstream(SWAPPED)];
    assert.ok(down !== swapped, 'the two bits swapped: another bitstream');
    for (const [range, d] of Object.entries(RANGES)) assert.ok(await bitstream(d) === down, `y${range}: its bits are not on their own pins`);
  });
  // each port's bit's pad in a build
  const padsIn = async (d, places) => {
    // (nextpnr's own routed design, which some flows do not keep)
    const runs = [], [[family, engine]] = Object.entries(nextpnr);
    const run = async (args, files, ...rest) => {
      const at = args.indexOf('--write'), out = await engine.run(at < 0 ? [...args, '--write', 'routed.json'] : args, files, ...rest);
      const netlist = files[args[args.indexOf('--json') + 1]], routed = (out?.files ?? out)?.[at < 0 ? 'routed.json' : args[at + 1]];
      if (routed) runs.push([routed, typeof netlist === 'string' ? netlist : new TextDecoder().decode(netlist)]);
      return out;
    };
    await build(d, places, { [family]: { ...engine, run } });
    assert.ok(runs.length, 'nextpnr ran');
    return padsOf(...runs.at(-1));
  };
  test(`${name}: ports of one bit of another index have their pins, ${byName ? 'the pads' : 'the bitstream'} of scalars, no warning`, { timeout: 600000 }, async () => {
    const at = d => d.pins.map((p, k) => [p, pins[k]]);
    const bitstream = async d => { if (!byName) return bitstreamOf(await build(d, at(d)), header); const pads = await padsIn(d, at(d)); return d.pins.map(p => pads[p]).join(' '); };
    const scalars = await bitstream(SCALARS);
    assert.equal(byName ? new Set(scalars.split(' ').filter(Boolean)).size : 4, 4, scalars);
    for (const [k, d] of Object.entries(ONE_BIT)) assert.ok(await bitstream(d) === scalars, k);
  });
  test(`${name}: inputs, outputs${pins.length > 4 ? ' and inouts' : ''} of a range, with logic: each bit's pad that of (1 downto 0), no warning`, { timeout: 600000 }, async () => {
    const pads = ({ lang, text, bits }) => padsIn({ lang, text: text(pins.length > 4) }, ioPins(bits, pins));
    const down = await pads(IO_RANGES['(1 downto 0)']);
    assert.equal(new Set(Object.values(down).filter(Boolean)).size, pins.length, JSON.stringify(down));
    for (const [range, d] of Object.entries(IO_RANGES).slice(1)) {
      assert.deepEqual(await pads(d), Object.fromEntries(Object.entries(down).map(([n, x]) => [n.replace(/\d/, k => d.bits[k]), x])), range);
    }
  });
}
