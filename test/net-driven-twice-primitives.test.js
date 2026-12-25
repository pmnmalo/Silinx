// A net driven twice by instances of primitives (#10696): two outputs with an enable (OBUFT, an IOBUF's pad, the other
// families' own), an OBUFT and an OBUF, one beside an assignment, are refused as XST refuses them (ob01 to ob05), at the
// instances' lines of the design's source and never at those of Silinx's models. A pull is no driver, an IOBUF that the design
// reads is one alone, a primitive of a test bench drives nothing in the device, and the bus written in the language stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { primitiveSources } from '../core/unisim.js';
import { hintText } from '../core/hints.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';

const MULTI = (net, lines, unit = 't') => `Multi-source in Unit <${unit}> on signal <${net}>; this signal is connected to multiple drivers (${lines}).`;
const V = (body, ports = 'output y') => [{ path: 't.v', lang: 'verilog', text: `module t(input a, b, en, e2, ${ports});\n${body}\nendmodule` }];
const checks = (src, top = 't') => designChecks(elaborated(src), elaborate(elaborated(src), top), { sources: src }).filter(d => d.check === 'multi-driver').map(d => `${d.severity} ${d.file}:${d.line} ${d.message}`);
const elaborated = src => compile([...primitiveSources(src), ...src]);
const U = 'OBUFT u (.I(a), .T(en), .O(y));', W = 'OBUFT v (.I(b), .T(e2), .O(y));';
// (the checks' answer and the build's, one and the same)
const refused = (src, file, line, message, what) => {
  assert.deepEqual(checks(src), [`error ${file}:${line} ${message}`], `${what}: the checks`);
  assert.deepEqual(flowFrontEnd(src, 't').errors, [`${file}:${line} ${message}`], `${what}: the build`);
};
const taken = (src, what) => { assert.deepEqual(checks(src), [], `${what}: the checks`); assert.deepEqual(flowFrontEnd(src, 't').errors, [], `${what}: the build`); };

test('#10696 what XST refuses (ob01 to ob05), at the lines of the instances, whatever their order', () => {
  for (const [what, body] of [['OBUFT, assign', `${U}\nassign y = b;`], ['assign, OBUFT', `assign y = b;\n${U}`], ['OBUFT, OBUF', `${U}\nOBUF v (.I(b), .O(y));`], ['OBUF, OBUFT', `OBUF v (.I(b), .O(y));\n${U}`],
    ['OBUF, OBUF', 'OBUF u (.I(a), .O(y));\nOBUF v (.I(b), .O(y));'], ['OBUFT, OBUFT', `${U}\n${W}`]]) refused(V(body), 't.v', 3, MULTI('y', 'lines 2 and 3'), what);
});

test('#10696 in VHDL, two IOBUFs on a pad, one bit of a bus, and in a module of the design\'s', () => {
  const vhd = [{ path: 't.vhd', lang: 'vhdl', text: 'library ieee; use ieee.std_logic_1164.all;\nlibrary unisim; use unisim.vcomponents.all;\nentity t is port (a, b, en, e2 : in std_logic; y : out std_logic); end;\narchitecture r of t is begin\n  u : OBUFT port map (I => a, T => en, O => y);\n  v : OBUFT port map (I => b, T => e2, O => y);\nend;' }];
  refused(vhd, 't.vhd', 6, MULTI('y', 'lines 5 and 6'), 'VHDL');
  refused(V('IOBUF u (.I(a), .T(en), .IO(y), .O(q));\nIOBUF v (.I(b), .T(e2), .IO(y), .O(r));', 'inout y, output q, r'), 't.v', 3, MULTI('y', 'lines 2 and 3'), 'IOBUF');
  refused(V(`assign y[0] = a;\n${U.replace('O(y)', 'O(y[1])')}\n${W.replace('O(y)', 'O(y[1])')}`, 'output [1:0] y'), 't.v', 4, MULTI('y', 'lines 3 and 4'), 'a bit');
  const [t] = V('w u (a, en, y[0]);\nw v (b, e2, y[0]);\nassign y[1] = a;', 'output [1:0] y');
  refused([{ path: 'w.v', lang: 'verilog', text: 'module w(input i, t, output o);\nOBUFT x (.I(i), .T(t), .O(o));\nendmodule' }, t], 't.v', 3, MULTI('y', 'lines 2 and 3'), 'in a module');
});

test('#10696 the other families\' primitives with an enable, two on a net', () => {
  for (const [what, one] of [['SB_IO', (n, i, t) => `SB_IO #(.PIN_TYPE(6'b101001)) ${n} (.PACKAGE_PIN(y), .OUTPUT_ENABLE(${t}), .D_OUT_0(${i}));`], ['OBZ', (n, i, t) => `OBZ ${n} (.I(${i}), .T(${t}), .O(y));`],
    ['TBUF', (n, i, t) => `TBUF ${n} (.I(${i}), .OEN(${t}), .O(y));`], ['CC_TOBUF', (n, i, t) => `CC_TOBUF ${n} (.A(${i}), .T(${t}), .O(y));`]]) {
    refused(V(`${one('u', 'a', 'en')}\n${one('v', 'b', 'e2')}`, 'inout y'), 't.v', 3, MULTI('y', 'lines 2 and 3'), what);
    taken(V(one('u', 'a', 'en'), 'inout y'), `one ${what}`);
  }
});

test('#10696 what works is not refused: a bus in the language, bits apart, an IOBUF that the design reads, a pull', () => {
  taken(V("assign y = en ? 1'bz : a;\nassign y = e2 ? 1'bz : b;"), 'the bus in the language');
  taken(V(`${U.replace('O(y)', 'O(y[0])')}\n${W.replace('O(y)', 'O(y[1])')}`, 'output [1:0] y'), 'bits apart');
  taken(V('IOBUF u (.I(a), .T(en), .IO(y), .O(n));\nwire n;\nassign q = n ^ y;', 'inout y, output q'), 'an IOBUF read inside');
  for (const pull of ['PULLUP', 'PULLDOWN']) for (const body of [`${pull} p (.O(y));\n${U}`, `${U}\n${pull} p (.O(y));`, `${pull} p (.O(y));\nassign y = en ? 1'bz : a;`]) taken(V(body, 'inout y'), body);
});

test('#10696 under a test bench: its own primitives and its driver of an IOBUF\'s pad are no error; the design\'s two OBUFs are', () => {
  const tb = (text) => ({ path: 'tb.v', lang: 'verilog', role: 'sim', text: `module tb; reg a = 0, b = 1, en = 0, e2 = 1, d = 0; wire y, q;\n${text}\nendmodule` });
  const io = V('IOBUF u (.I(a), .T(en), .IO(y), .O(q));', 'inout y, output q');
  for (const drive of ["assign y = en ? d : 1'bz;", 'OBUFT x (.I(d), .T(~en), .O(y)); PULLUP p (.O(y));', 'OBUF x (.I(d), .O(y));']) assert.deepEqual(checks([...io, tb(`${drive}\nt t1 (a, b, en, e2, y, q);`)], 'tb'), [], drive);
  assert.deepEqual(checks([...V(`${U}\n${W}`), tb('t t1 (a, b, en, e2, y);')], 'tb'), [], 'simulated, the net resolved');
  assert.deepEqual(checks([...V('OBUF u (.I(a), .O(y));\nOBUF v (.I(b), .O(y));'), tb('t t1 (a, b, en, e2, y);')], 'tb'), [`error t.v:3 ${MULTI('y', 'lines 2 and 3', 'tb')}`]);
});

test('#10696 the help says how a bus of several drivers is written; Translate\'s error names the net', () => {
  const d = { check: 'multi-driver', message: MULTI('y', 'lines 2 and 3') };
  assert.match(hintText(d).fix, /assign y = en \? 1'bz : a;/);
  assert.match(hintText(d, 'pt').fix, /assign y = en \? 1'bz : a;/);
  const cell = (i) => ({ type: 'OBUFT', port_directions: { I: 'input', O: 'output' }, connections: { I: [i], O: [4] } });
  const json = (ports) => ({ modules: { t: { attributes: { top: '1' }, ports: { a: { direction: 'input', bits: [2] }, ...ports }, cells: { u: cell(2), v: cell(2) }, netnames: { n: { hide_name: 0, bits: [4] } } } } });
  assert.throws(() => readYosysJson(json({ y: { direction: 'output', bits: [4] } }), { top: 't' }), { message: 'netlist: net y has two drivers (u, v)' });
  assert.throws(() => readYosysJson(json({}), { top: 't' }), { message: 'netlist: net n has two drivers (u, v)' });
});

test('#10844 a module that holds a primitive, its inout on a bit of a bus: one a bit is taken; two on one bit are refused at the modules\' lines', () => {
  const HOLDS = { IOBUF: 'IOBUF x (.I(i), .T(t), .O(o), .IO(io));', OBUFT: 'OBUFT x (.I(i), .T(t), .O(io));\nassign o = i;' };
  for (const [name, prim] of Object.entries(HOLDS)) {
    const two = (bit) => [{ path: 'w.v', lang: 'verilog', text: `module w(input i, t, output o, inout io);\n${prim}\nendmodule` },
      { path: 't.v', lang: 'verilog', text: `module t(input a, b, en, e2, inout [1:0] y, output [1:0] q);\nw u (a, en, q[0], y[0]);\nw v (b, e2, q[1], y[${bit}]);\nendmodule` }];
    taken(two(1), `${name}, a bit each`);
    refused(two(0), 't.v', 3, MULTI('y', 'lines 2 and 3'), `${name}, one bit`);
  }
  taken(V('IOBUF u (.I(a), .T(en), .O(q), .IO(y[0]));\nPULLUP p (.O(y[0]));', 'inout [1:0] y, output q'), 'a pull on the bit');
});

test('#10838 a primitive with an enable beside a tri-state driver of the language, as XST refuses it (ob06): either order, a process, a bit, VHDL', () => {
  const Z = "assign y = e2 ? 1'bz : b;";
  refused(V(`${U}\n${Z}`), 't.v', 3, MULTI('y', 'lines 2 and 3'), 'ob06');
  refused(V(`${Z}\n${U}`), 't.v', 3, MULTI('y', 'lines 2 and 3'), 'the other order');
  refused(V(`${U}\nalways @* if (e2) y = 1'bz; else y = b;`, 'output reg y'), 't.v', 3, MULTI('y', 'lines 2 and 3'), 'a process');
  refused(V(`IOBUF u (.I(a), .T(en), .O(q), .IO(y[1]));\nassign y[1] = e2 ? 1'bz : b;`, 'inout [1:0] y, output q'), 't.v', 3, MULTI('y', 'lines 2 and 3'), 'a bit');
  const vhd = (first, second) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;\nlibrary unisim; use unisim.vcomponents.all;\nentity t is port (a, b, en, e2 : in std_logic; y : out std_logic); end;\narchitecture r of t is begin\n${first}\n${second}\nend;` }];
  const u = 'u : OBUFT port map (I => a, T => en, O => y);', w = "y <= 'Z' when e2 = '1' else b;";
  for (const pair of [[u, w], [w, u]]) refused(vhd(...pair), 't.vhd', 6, MULTI('y', 'lines 5 and 6'), 'VHDL');
});

test('#10838 not refused: a driver that is always Z, bits apart, a pull beside a tri-state, two of the language, a test bench\'s', () => {
  for (const body of [`${U}\nassign y = 1'bz;`, `assign y = 1'bz;\n${U}`]) taken(V(body, 'inout y'), body);
  taken(V("IOBUF u (.I(a), .T(en), .O(q), .IO(y[1]));\nassign y[0] = e2 ? 1'bz : b;", 'inout [1:0] y, output q'), 'bits apart');
  taken(V("PULLUP p (.O(y));\nassign y = e2 ? 1'bz : b;", 'inout y'), 'a pull');
  taken(V("assign y = en ? 1'bz : a;\nassign y = e2 ? 1'bz : b;"), 'two of the language');
  const tb = { path: 'tb.v', lang: 'verilog', role: 'sim', text: "module tb; reg a = 0, b = 1, en = 0, e2 = 1; wire y;\nassign y = en ? 1'b0 : 1'bz;\nt t1 (a, b, en, e2, y);\nendmodule" };
  assert.deepEqual(checks([...V(U, 'inout y'), tb], 'tb'), [], 'a test bench');
});

test('#10696 a pull on one bit of a bus is no driver, in either order: beside an assignment with its Z, a module\'s inout, an IOBUF, an OBUFT', () => {
  const pad = { path: 'w.v', lang: 'verilog', text: "module w(input i, t, inout io);\nassign io = t ? 1'bz : i;\nendmodule" };
  const vpad = { path: 'w.vhd', lang: 'vhdl', text: "library ieee; use ieee.std_logic_1164.all;\nentity w is port (i, t : in std_logic; io : inout std_logic); end;\narchitecture r of w is begin io <= 'Z' when t = '1' else i; end;" };
  const vhd = (x, y) => ({ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;\nlibrary unisim; use unisim.vcomponents.all;\nentity t is port (a, en : in std_logic; y : inout std_logic_vector(1 downto 0); q : out std_logic); end;\narchitecture r of t is begin\n${x}\n${y}\nend;` });
  for (const pull of ['PULLUP', 'PULLDOWN']) {
    for (const one of ["assign y[0] = en ? 1'bz : a;", 'w u (a, en, y[0]);', 'IOBUF u (.I(a), .T(en), .O(q), .IO(y[0]));', 'OBUFT u (.I(a), .T(en), .O(y[0]));'])
      for (const two of [[one, `${pull} p (.O(y[0]));`], [`${pull} p (.O(y[0]));`, one]]) taken([pad, ...V(two.join('\n'), 'inout [1:0] y, output q')], two.join(' '));
    for (const one of ["y(0) <= 'Z' when en = '1' else a;", 'u : entity work.w port map (a, en, y(0));', 'u : IOBUF port map (I => a, T => en, O => q, IO => y(0));', 'u : OBUFT port map (I => a, T => en, O => y(0));'])
      for (const two of [[one, `p : ${pull} port map (O => y(0));`], [`p : ${pull} port map (O => y(0));`, one]]) taken([vpad, vhd(...two)], two.join(' '));
  }
});
