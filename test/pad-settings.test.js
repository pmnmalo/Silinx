// A pad's settings given in the source or by the UCF's INST (#10901): LOC, IOSTANDARD, DRIVE, SLEW and a pull, as an I/O buffer's
// parameters or attributes, as the port's attributes, in Verilog and in VHDL. Each form's settings against what ISE 14.7 gives the pad
// (its pad report on the Spartan-3E), the UCF's NET over INST over the source; then in the routed design and its bitstream, on the
// Spartan-3E and the Spartan-6, the bank check reading them too; the exact warnings, or none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { flowFrontEnd, synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { padAttrs, padAttrText } from '../packages/silinx-hdl/src/pad-attrs.js';
import { runFlow, loadDeviceCache, loadBitDbS6, yosysNode, nextpnrS6Node } from '../packages/silinx-fpga/src/node.js';
import { nextpnrNode } from '../packages/silinx-fpga/src/nextpnr-node.js';
import { loadDb } from '../packages/silinx-fpga/src/fpga/bitdb-node.js';
import { UCF, readConstraints } from '../packages/silinx-fpga/src/constraints.js';
import { portAssignments } from '../packages/silinx-fpga/src/ucf.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { withPadSettings } from '../packages/silinx-fpga/src/pad-settings.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';

const sources = text => { const s = [{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }]; return [...primitiveSources(s), ...s]; };
const design = text => { const d = elaborate(compile(sources(text)), 't'); assert.deepEqual(d.diags, []); return d; };
const written = text => synthesisInput(design(text)).text.split('\n').filter(l => /pad_/.test(l) && !/pad_cells/.test(l)).map(l => l.trim());
const LIB = 'library ieee; use ieee.std_logic_1164.all; library unisim; use unisim.vcomponents.all;\n';
const ATTRS = '(* DRIVE = "8", SLEW = "FAST", IOSTANDARD = "LVCMOS33" *)', PARAMS = '#(.DRIVE(8), .SLEW("FAST"), .IOSTANDARD("LVCMOS33"))';
const ALL = { drive: 8, slew: 'fast', iostandard: 'LVCMOS33' }, TEXT = '(* pad_drive = "8" *) (* pad_slew = "FAST" *) (* pad_iostandard = "LVCMOS33" *) ';
const OBUF = (more = '') => `module t(input a, output io); OBUF ${more} x (.I(a), .O(io)); endmodule`;

test('#10901 the attributes of a pad kept to the synthesis: a port\'s, an I/O buffer\'s, in both languages', () => {
  for (const [text, want] of [
    [`module t(input a, ${ATTRS} output io); assign io = a; endmodule`, [`${TEXT}output logic io`]],
    [`module t(a, io); input a; ${ATTRS} output io; assign io = a; endmodule`, [`${TEXT}output logic io`]],
    [`module t(a, io); input a; output io; ${ATTRS} wire io; assign io = a; endmodule`, [`${TEXT}output logic io`]],
    // (its attributes to the ports of one direction, up to the next that has its own)
    ['module t(input a, (* LOC = "M5" *) output io, (* LOC = "M11" *) p, output q); assign io = a, p = a, q = a; endmodule',
      ['(* pad_loc = "M5" *) output logic io,', '(* pad_loc = "M11" *) output logic p,']],
    [`module t(input a, output io); ${ATTRS} OBUF x (.I(a), .O(io)); endmodule`, [`${TEXT}OBUF x (`]],
    // (no I/O buffer's, and no setting of a pad: not kept)
    ['module t(input a, b, output io); (* LOC = "SLICE_X0Y0" *) LUT2 #(.INIT(4\'h8)) x (.I0(a), .I1(b), .O(io)); endmodule', []],
    ['module t(input a, (* KEEP = "TRUE", BUFG = "CLK" *) output io); assign io = a; endmodule', []],
    // (a port inside the design is no pad: XST gives the top's nothing)
    [`module p(input a, ${ATTRS} output io); assign io = a; endmodule\nmodule t(input a, output io); p u (a, io); endmodule`, []],
    [`${LIB}entity t is port (a : in std_logic; io : out std_logic);\n  attribute drive : string; attribute loc : string;
  attribute drive of io : signal is "8"; attribute LOC of io : signal is "M11";\nend;\narchitecture r of t is begin io <= a; end;`, ['(* pad_drive = "8" *) (* pad_loc = "M11" *) output logic io']],
    [`${LIB}entity t is port (a : in std_logic; io, p : out std_logic); end;\narchitecture r of t is
  attribute drive : integer; attribute iostandard : string;\n  attribute drive of X, y : label is 4 * 2; attribute iostandard of y : label is "LVTTL";
begin\n  x : OBUF port map (I => a, O => io);\n  y : OBUF port map (I => a, O => p);\nend;`,
    ['(* pad_drive = "8" *) OBUF x (', '(* pad_drive = "8" *) (* pad_iostandard = "LVTTL" *) OBUF y (']],
  ]) assert.deepEqual(written(text), want, text);
  assert.equal(padAttrs({ keep: 'TRUE', drive: '' }), null);
  assert.equal(padAttrText(padAttrs({ Loc: ' m5 "x" ' })), '(* pad_loc = "M5 X" *) ');
});

/** The settings of the port bits of a design with a UCF, through a whole synthesis: { bit: settings }, and what is said. */
async function pads(text, ucf = null) {
  const lines = [], r = await synthesizeOpen(design(text), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /^Warning/.test(l)), []);
  const nl = readYosysJson(r.files['t.json']), names = nl.ports.flatMap(p => p.bits.map(b => b.name)), { model, warnings } = withPadSettings(readConstraints(UCF, ucf), nl);
  const at = model ? portAssignments(model, names).assignments : {};
  // (the model's other readers: by name alone, and knowing the ports)
  if (model) for (const n of Object.keys(at)) { assert.deepEqual({ ...model.assignments[n] }, { ...at[n] }); if (model.forPorts) assert.deepEqual(portAssignments(model.forPorts(nl.ports.map(p => ({ name: p.name }))), names).assignments[n], at[n]); }
  return [Object.fromEntries(Object.entries(at)), [...r.warnings, ...warnings]];
}
const over = (k, a, by, b, was) => `Port <io>: ${k} ${a} (${by}) is taken, not ${k} ${b} (${was})`;
const NET = "the UCF's NET", X = 'x, in the source', PORT = 'the port, in the source';
const lost = (by) => [over('IOSTANDARD', 'LVCMOS25', NET, 'LVCMOS33', by), over('DRIVE', '4', NET, '8', by), over('SLEW', 'SLOW', NET, 'FAST', by)];

test('#10901 each form gives the pad what ISE gives it, with no message', { timeout: 300000 }, async () => {
  for (const [text, ucf, want] of [
    [`module t(input a, en, inout io, output r); IOBUF ${PARAMS} x (.I(a), .T(en), .IO(io), .O(r)); endmodule`, null, { io: ALL }],
    [OBUF(PARAMS), null, { io: ALL }],
    [`module t(input a, en, output io); OBUFT ${PARAMS} x (.I(a), .T(en), .O(io)); endmodule`, null, { io: ALL }],
    ['module t(input io, output r); IBUF #(.IOSTANDARD("LVCMOS33")) x (.I(io), .O(r)); endmodule', null, { io: { iostandard: 'LVCMOS33' } }],
    [`module t(input a, en, inout io, output r); ${ATTRS} IOBUF x (.I(a), .T(en), .IO(io), .O(r)); endmodule`, null, { io: ALL }],
    [`module t(input a, ${ATTRS} output io); assign io = a; endmodule`, null, { io: ALL }],
    [OBUF(), 'INST "x" DRIVE = 8 | SLEW = FAST | IOSTANDARD = LVCMOS33;', { io: ALL }],
    [OBUF(), 'INST "x" LOC = "M11";', { io: { loc: 'M11' } }],
    ['module t(input a, en, (* PULLUP = "TRUE" *) inout io, output r); assign io = en ? 1\'bz : a; assign r = io; endmodule', null, { io: { pull: 'up' } }],
    [`${LIB}entity t is port (a : in std_logic; io : out std_logic); end;\narchitecture r of t is begin
  x : OBUF generic map (DRIVE => 8, SLEW => "FAST", IOSTANDARD => "LVCMOS33") port map (I => a, O => io);\nend;`, null, { io: ALL }],
    // (a list on a bus: the leftmost bit's first)
    [`${LIB}entity t is port (a : in std_logic_vector(1 downto 0); io : out std_logic_vector(1 downto 0));\n  attribute loc : string; attribute drive : string;
  attribute loc of io : signal is "M11,M5"; attribute drive of io : signal is "8";\nend;\narchitecture r of t is begin io <= a; end;`, null, { 'io<1>': { loc: 'M11', drive: 8 }, 'io<0>': { loc: 'M5', drive: 8 } }],
    // (the buffer the synthesis adds, by XST's name for it; one in a module; a pattern)
    ['module t(input a, output io); assign io = a; endmodule', 'INST "io_OBUF" DRIVE = 8;', { io: { drive: 8 } }],
    ['module t(input [1:0] a, output [1:0] io); assign io = a; endmodule', 'INST "io_1_OBUF" DRIVE = 8;', { 'io<1>': { drive: 8 } }],
    ['module p(input a, output io); OBUF x (.I(a), .O(io)); endmodule\nmodule t(input a, output io); p u (a, io); endmodule', 'INST "u/x" DRIVE = 8;', { io: { drive: 8 } }],
    ['module p(input a, output io); OBUF x (.I(a), .O(io)); endmodule\nmodule t(input a, output io); p u (a, io); endmodule', 'INST "u/*" DRIVE = 8;', { io: { drive: 8 } }],
    // (nothing given, a default, a pull that is off, the same twice: nothing said)
    [OBUF('#(.IOSTANDARD("DEFAULT"))'), null, {}],
    ['module t(input a, (* PULLUP = "FALSE" *) output io); assign io = a; endmodule', null, {}],
    [OBUF('#(.DRIVE(8), .IOSTANDARD("LVCMOS33"))'), 'NET "io" DRIVE = 8 | IOSTANDARD = lvcmos33;', { io: { drive: 8, iostandard: 'LVCMOS33' } }],
    // (statements of other cells: as they were)
    [OBUF(), 'INST "u_dcm" LOC = "DCM_X0Y1"; INST "x" IOB = FALSE;', {}],
  ]) assert.deepEqual(await pads(text, ucf), [want, []], `${text}\n${ucf}`);
});

test('#10901 a setting given twice: NET over INST over the source, an instance over its port, each one replaced said', { timeout: 300000 }, async () => {
  const net = 'NET "io" DRIVE = 4 | SLEW = SLOW | IOSTANDARD = LVCMOS25;', NETS = { iostandard: 'LVCMOS25', drive: 4, slew: 'slow' }, port = '(* DRIVE = "4", IOSTANDARD = "LVCMOS25" *) output io';
  for (const [text, ucf, want, said] of [
    [OBUF(), `INST "x" DRIVE = 8 | SLEW = FAST | IOSTANDARD = LVCMOS33; ${net}`, NETS, lost('INST "x"')],
    [OBUF(PARAMS), net, NETS, lost(X)],
    [`module t(input a, ${ATTRS} output io); assign io = a; endmodule`, net, NETS, lost(PORT)],
    [`module t(input a, ${ATTRS} output io); assign io = a; endmodule`, 'NET "i*" DRIVE = 4;', { ...ALL, drive: 4 }, [over('DRIVE', '4', NET, '8', PORT)]],
    [`module t(input a, ${port}); OBUF #(.DRIVE(8), .IOSTANDARD("LVCMOS33")) x (.I(a), .O(io)); endmodule`, null, { drive: 8, iostandard: 'LVCMOS33' },
      [over('IOSTANDARD', 'LVCMOS33', X, 'LVCMOS25', PORT), over('DRIVE', '8', X, '4', PORT)]],
    [`module t(input a, ${port}); OBUF x (.I(a), .O(io)); endmodule`, 'INST "x" DRIVE = 8 | IOSTANDARD = LVCMOS33;', { drive: 8, iostandard: 'LVCMOS33' },
      [over('IOSTANDARD', 'LVCMOS33', 'INST "x"', 'LVCMOS25', PORT), over('DRIVE', '8', 'INST "x"', '4', PORT)]],
    ['module t(input a, output io); (* DRIVE = "8" *) OBUF #(.DRIVE(4)) x (.I(a), .O(io)); endmodule', null, { drive: 8 }, [over('DRIVE', '8', X, '4', X)]],
    ['module t(input a, en, (* PULLUP = "TRUE" *) inout io, output r); assign io = en ? 1\'bz : a; assign r = io; endmodule', 'NET "io" KEEPER;', { pull: 'keeper' },
      [`Port <io>: KEEPER (${NET}) is taken, not PULLUP (${PORT})`]],
  ]) assert.deepEqual(await pads(text, ucf), [{ io: want }, said], `${text}\n${ucf}`);
});

test('#10901 an INST that names no buffer of the design is refused, as in ISE; one that the synthesis took out, or a clock\'s, is not', { timeout: 300000 }, async () => {
  const missing = async (text, ucf) => withPadSettings(readConstraints(UCF, ucf), readYosysJson((await synthesizeOpen(design(text), { run: yosysNode, onLine: () => {} })).files['t.json'])).missing;
  assert.deepEqual(await missing(OBUF(), 'INST "y" DRIVE = 8 | PULLUP; INST "z" LOC = "M11"; INST "io_OBUF" DRIVE = 4; INST "x" SLEW = FAST;'), ['INST "y" (DRIVE 8, PULLUP)', 'INST "z" (LOC M11)', 'INST "io_OBUF" (DRIVE 4)']);
  // (y drives nothing: no cell of the netlist)
  const text = 'module t(input clk, a, c, output reg q);\nwire n;\nIBUF y (.I(c), .O(n));\nalways @(posedge clk) q <= a;\nendmodule';
  assert.deepEqual(await missing(text, 'INST "y" PULLUP; INST "clk_BUFGP" IOSTANDARD = LVCMOS33; INST "clk_BUFGP/IBUFG" LOC = "B8"; INST "a_IBUF" PULLUP; INST "q_OBUF" DRIVE = 8;'), []);
  const r = await flow(S3E, OBUF(), 'INST "y" DRIVE = 8;');
  assert.equal(r.ok, false);
  assert.deepEqual(r.said, ['ERROR:Silinx - 1 INST statement(s) of the UCF name no I/O buffer of the design (ConstraintSystem:59)']);
  assert.ok(r.lines.includes('  INST "y" (DRIVE 8)'));
  assert.ok(r.lines.includes('Give the setting to the port instead, NET "<port>", or correct the name of the instance.'));
});

test('#10901 what reaches no pad is said: a setting on a port of an inner module, once for a module; a LOC with fewer pins than bits', { timeout: 300000 }, async () => {
  const inner = (more = '') => `module p(input a,\n${ATTRS} output io); assign io = a; endmodule\nmodule t(input a, b, output io, q); p u (a, io); p v (b, q); ${more}endmodule`;
  assert.deepEqual(await pads(inner()), [{}, ['port io of p: its DRIVE, SLEW, IOSTANDARD is not used: only the ports of the top are pads (line 2)']]);
  assert.deepEqual(await pads('module t(input [1:0] a, (* LOC = "M11" *) output [1:0] io); assign io = a; endmodule'),
    [{ 'io<1>': { loc: 'M11' } }, ["Port <io>: its LOC in the source gives 1 pin(s) for 2 bit(s): the first of them the leftmost bit's"]]);
});

test('#10901 an OBUFT and an IBUF on one pin: the attributes of both, INST by either name, the UCF over both', { timeout: 300000 }, async () => {
  const pair = (x, y) => `module t(input a, en, inout io, output r);\n${x} x (.I(a), .T(en), .O(io));\n${y} y (.I(io), .O(r));\nendmodule`;
  const two = 'Port <io>: its two buffers are one pad, with two I/O standards: LVCMOS33 (x) is kept, LVTTL (y) is not, unless the UCF gives one (line 3)';
  const A = std => `(* IOSTANDARD = "${std}" *)`;
  assert.deepEqual(await pads(pair('(* DRIVE = "8" *) OBUFT', `${A('LVTTL')} IBUF`)), [{ io: { drive: 8, iostandard: 'LVTTL' } }, []]);
  assert.deepEqual(await pads(pair(`${A('LVCMOS33')} OBUFT`, `${A('LVTTL')} IBUF`)), [{ io: { iostandard: 'LVCMOS33' } }, [two]]);
  assert.deepEqual(await pads(pair(`${A('LVCMOS33')} OBUFT`, 'IBUF #(.IOSTANDARD("LVTTL"))')), [{ io: { iostandard: 'LVCMOS33' } }, [two]]);
  assert.deepEqual(await pads(pair('OBUFT', 'IBUF'), 'INST "y" IOSTANDARD = LVTTL; INST "x" DRIVE = 8;'), [{ io: { iostandard: 'LVTTL', drive: 8 } }, []]);
  assert.deepEqual(await pads(pair('OBUFT #(.IOSTANDARD("LVCMOS33"))', 'IBUF #(.IOSTANDARD("LVTTL"))'), 'NET "io" IOSTANDARD = LVCMOS25;'),
    [{ io: { iostandard: 'LVCMOS25' } }, [two, over('IOSTANDARD', 'LVCMOS25', NET, 'LVCMOS33', X)]]);
  await assert.rejects(pads(pair('(* LOC = "M5" *) OBUFT', '(* LOC = "N5" *) IBUF')), { message: 'Port <io>: its two buffers are one pad, placed on two pins: M5 (x) and N5 (y) (line 3)' });
});

const S3E = { family: 'spartan3e', part: 'xc3s250ecp132-4', device: 'xc3s250e', pkg: 'cp132' }, S6 = { family: 'spartan6', part: 'xc6slx16csg324-3', device: 'xc6slx16', pkg: 'csg324' };
/** The whole flow: { ok, said: its warnings and errors, files, pad(name): the IOB's settings in the routed design }. */
async function flow(spec, text, ucf) {
  const lines = [], files = {}, device = loadDeviceCache(spec.part), db = spec === S6 ? loadBitDbS6(spec.part) : loadDb(spec.part, { graph: device });
  const r = await runFlow({ top: 't', ...spec, steps: ['synth', 'translate', 'map', 'par', 'bitgen'], seed: 1, effort: 1, startupClk: 'JtagClk', engine: 'nextpnr' }, {
    log: l => lines.push(String(l)), frontEnd: flowFrontEnd, sources: () => [{ path: 't.v', lang: 'verilog', text }], ucf, ucfName: 't.ucf', device: () => device, bitDb: () => db,
    yosys: yosysNode, nextpnr: spec === S6 ? { spartan6: nextpnrS6Node() } : { spartan3e: nextpnrNode() }, write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save: () => {} });
  const xdl = Object.keys(files).find(n => /routed\.xdl$/.test(n)), insts = xdl ? parseXdl(files[xdl]).insts : [];
  const SHOWN = ['DRIVEATTRBOX', 'SLEW', 'IOATTRBOX', 'ISTANDARD', 'OSTANDARD', 'PULL', 'PULLTYPE'];
  const pad = name => { const i = insts.find(x => x.name === name), set = parseCfg(i.cfg); return [i.site, ...SHOWN.map(k => set[k]).filter(v => v && v !== '#OFF')]; };
  return { ok: r.ok, said: lines.filter(l => /WARNING|ERROR/.test(l)), lines, files, pad };
}
const parseCfg = cfg => Object.fromEntries((typeof cfg === 'string' ? cfg.trim().split(/\s+/).map(x => x.split(':')) : cfg.map(c => (Array.isArray(c) ? c : [c.attr, c.name, c.value]))).map(([k, , v]) => [k, v]));
const MANY = `module t(input a, i, output p, (* DRIVE = "6", SLEW = "FAST", IOSTANDARD = "LVCMOS33" *) output q, output s, output w, output r);
  wire n;
  OBUF #(.DRIVE(8), .SLEW("FAST"), .IOSTANDARD("LVCMOS33")) x (.I(a), .O(p));
  assign q = ~a;
  OBUF y (.I(n), .O(s));
  IBUF #(.IOSTANDARD("LVCMOS33")) z (.I(i), .O(n));
  assign w = n ^ a, r = n;
endmodule\n`;

test('#10901 the Spartan-3E\'s routed design has them, to the bitstream; the bank check reads them', { timeout: 600000 }, async () => {
  const locs = 'NET "a" LOC = "P11"; NET "i" LOC = "L3" | PULLUP; NET "p" LOC = "M5"; NET "q" LOC = "M11"; INST "y" LOC = "P7"; NET "w" LOC = "P6"; NET "r" LOC = "N5";';
  const rest = 'INST "y" DRIVE = 4 | IOSTANDARD = LVCMOS33; NET "a" IOSTANDARD = LVCMOS33; NET "w" IOSTANDARD = LVCMOS33;';
  const r = await flow(S3E, MANY, `${locs}\n${rest}\nNET "r" IOSTANDARD = LVCMOS33 | DRIVE = 2;\n`);
  assert.ok(r.ok, r.lines.join('\n'));
  assert.deepEqual(r.said, []);
  assert.deepEqual(['p', 'q', 's', 'w', 'r', 'i'].map(r.pad), [['M5', '8', 'FAST', 'LVCMOS33'], ['M11', '6', 'FAST', 'LVCMOS33'], ['P7', '4', 'SLOW', 'LVCMOS33'], ['P6', '12', 'SLOW', 'LVCMOS33'],
    ['N5', '2', 'SLOW', 'LVCMOS33'], ['L3', 'LVCMOS33', 'PULLUP']]);
  assert.ok(Object.keys(r.files).some(n => /\.bit$/.test(n)));
  // (r left at LVCMOS25, in a bank with the source's LVCMOS33)
  const bad = await flow(S3E, MANY, `${locs}\n${rest}\n`);
  assert.equal(bad.ok, false);
  assert.equal(bad.said.length, 1);
  assert.match(bad.said[0], /^ERROR:Silinx - \d+ I\/O\(s\) in a bank of another VCCO \(PhysDesignRules:755\)$/);
});

test('#10901 the Spartan-6\'s too', { timeout: 600000 }, async () => {
  const r = await flow(S6, MANY, 'NET "a" LOC = "U16"; NET "i" LOC = "V16"; NET "p" LOC = "U15"; NET "q" LOC = "V15"; INST "y" LOC = "U13"; NET "w" LOC = "V13"; NET "r" LOC = "V9";\n'
    + 'INST "y" DRIVE = 4 | IOSTANDARD = LVCMOS33; NET "a" IOSTANDARD = LVCMOS33; NET "w" IOSTANDARD = LVCMOS33; NET "r" IOSTANDARD = LVCMOS33; NET "p" DRIVE = 12;\n');
  assert.ok(r.ok, r.lines.join('\n'));
  assert.deepEqual(r.said, [`WARNING:Translate - Port <p>: DRIVE 12 (${NET}) is taken, not DRIVE 8 (${X})`]);
  assert.deepEqual(['p', 'q', 's', 'w', 'i'].map(r.pad), [['U15', '12', 'FAST', 'LVCMOS33'], ['V15', '6', 'FAST', 'LVCMOS33'], ['U13', '4', 'SLOW', 'LVCMOS33'], ['V13', '12', 'SLOW', 'LVCMOS33'], ['V16', 'LVCMOS33']]);
});
