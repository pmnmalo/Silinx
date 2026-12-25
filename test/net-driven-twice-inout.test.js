// A module's inout on a part of a bus (#10844): two copies inside Silinx, one each way (#4360), that the rule on a net driven twice
// (#10415) counted as drivers of their own. Each design here with one driver a net was refused; the real clashes stay errors, at
// the lines that drive the net.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowFrontEnd } from '../core/synth-front.js';

const errors = (text) => flowFrontEnd([{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }], 't').errors;
const twice = (line, unit, sig, lines) => [`t:${line} Multi-source in Unit <${unit}> on signal <${sig}>; this signal is connected to multiple drivers (lines ${lines}).`];
const TOP = 'module t(input a, b, en, e2, inout [3:0] y, output [1:0] q);';
const PAD = 'module pad(input i, t, output o, inout io);\nassign io = t ? 1\'bz : i;\nassign o = io;\nendmodule\n';   // (4 lines, the top's from the 5th)
const DRIVES = 'module d(input i, inout io);\nassign io = i;\nendmodule\n';

test('#10844 an inout on a bit or a slice, each net with one driver: taken, in Verilog and in VHDL', () => {
  const READS = 'module r(output o, inout io);\nassign o = io;\nendmodule\n';
  for (const [name, text] of Object.entries({
    bit: `${PAD}${TOP}\npad u (a, en, q[0], y[0]);\npad v (b, e2, q[1], y[1]);\nendmodule`,
    slice: `module p2(input i, t, inout [1:0] io);\nassign io = t ? 2'bz : {i, i};\nendmodule\n${TOP}\np2 u (a, en, y[1:0]);\np2 v (b, e2, y[3:2]);\nendmodule`,
    nested: `${PAD}module m(input i, t, output o, inout [1:0] p);\npad x (i, t, o, p[1]);\nendmodule\n${TOP}\nm u (a, en, q[0], y[3:2]);\nendmodule`,
    'two tri-states on one bit': `${PAD}${TOP}\npad u (a, en, q[0], y[0]);\npad v (b, e2, q[1], y[0]);\nendmodule`,
    'one that only reads it': `${READS}${TOP}\nassign y[0] = en ? 1'bz : a;\nr u (q[0], y[0]);\nendmodule`,
    'an IOBUF inside': `module w(input i, t, output o, inout io);\nIOBUF x (.I(i), .T(t), .O(o), .IO(io));\nendmodule\n${TOP}\nw u (a, en, q[0], y[0]);\nw v (b, e2, q[1], y[1]);\nendmodule`,
  })) assert.deepEqual(errors(text), [], name);
  assert.deepEqual(errors(VHDL('  v : entity work.pad port map (b, e2, q(1), y(1));')), []);
});

const VHDL = (last) => `library ieee; use ieee.std_logic_1164.all;
entity pad is port (i, t : in std_logic; o : out std_logic; io : inout std_logic); end;
architecture r of pad is begin
  io <= 'Z' when t = '1' else i;
  o <= io;
end;
library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b, en, e2 : in std_logic; y : inout std_logic_vector(1 downto 0); q : out std_logic_vector(1 downto 0)); end;
architecture r of t is begin
  u : entity work.pad port map (a, en, q(0), y(0));
${last}
end;`;

test('#10844 a bit driven twice through an inout stays an error, said once, on the net and at the lines that drive it', () => {
  assert.deepEqual(errors(`${PAD}${TOP}\npad u (a, en, q[0], y[0]);\nassign y[0] = b;\nendmodule`), twice(7, 't', 'y', '6 and 7'), 'beside an assignment');
  assert.deepEqual(errors(`${DRIVES}${TOP}\nd u (a, y[0]);\nd v (b, y[0]);\nendmodule`), twice(6, 't', 'y', '5 and 6'), 'two modules that always drive it');
  assert.deepEqual(errors(`${DRIVES}module m(input i, inout [1:0] p);\nd x (i, p[1]);\nendmodule\n${TOP}\nm u (a, y[3:2]);\nassign y[3] = b;\nendmodule`), twice(9, 't', 'y', '8 and 9'), 'two levels down');
  assert.deepEqual(errors(`module d(input i, inout io);\nassign io = i;\nassign io = ~i;\nendmodule\n${TOP}\nd u (a, y[0]);\nendmodule`), twice(3, 'd', 'io', '2 and 3'), 'two drivers inside');
  assert.deepEqual(errors(`module w(input i, t, inout io);\nOBUFT x (.I(i), .T(t), .O(io));\nendmodule\n${TOP}\nw u (a, en, y[0]);\nassign y[0] = b;\nendmodule`), twice(6, 't', 'y', '5 and 6'), 'an OBUFT inside');
  assert.deepEqual(errors(`${TOP}\nIOBUF u (.I(a), .T(en), .O(q[0]), .IO(y[0]));\nIOBUF v (.I(b), .T(e2), .O(q[1]), .IO(y[0]));\nendmodule`), twice(3, 't', 'y', '2 and 3'), 'two IOBUFs');
  assert.deepEqual(errors(VHDL('  y(0) <= b;')), twice(11, 't', 'y', '10 and 11'), 'in VHDL');
});

test('#10863 a module that always drives a bit, beside one with its Z: refused in either order and two levels down; two with their Z are a bus', () => {
  const [D0, P1] = ['d u (a, y[0]);', 'pad v (b, e2, q[1], y[0]);'], MID = 'module m(input i, inout [1:0] p);\nd x (i, p[1]);\nendmodule\n';
  for (const [name, body] of [['d, pad', `${D0}\n${P1}`], ['pad, d', `${P1}\n${D0}`]]) assert.deepEqual(errors(`${PAD}${DRIVES}${TOP}\n${body}\nendmodule`), twice(10, 't', 'y', '9 and 10'), name);
  assert.deepEqual(errors(`${PAD}${DRIVES}${MID}${TOP}\nm u (a, y[1:0]);\npad v (b, e2, q[1], y[1]);\nendmodule`), twice(13, 't', 'y', '12 and 13'), 'two levels down');
  assert.deepEqual(errors(`${PAD}${DRIVES}${TOP}\nd u (a, y[0]);\nassign y[0] = e2 ? 1'bz : b;\nendmodule`), twice(10, 't', 'y', '9 and 10'), 'beside a tri-state assignment');
  const vhdl = VHDL('  y(0) <= \'Z\' when e2 = \'1\' else b;');
  assert.deepEqual(errors(vhdl), [], 'in VHDL, a bus');
  assert.deepEqual(errors(vhdl.replace("io <= 'Z' when t = '1' else i;", 'io <= i;')), twice(11, 't', 'y', '10 and 11'), 'in VHDL, one with no Z');
  assert.deepEqual(errors(`${PAD}${TOP}\npad u (a, en, q[0], y[0]);\npad v (b, e2, q[1], y[0]);\nassign y[0] = 1'bz;\nendmodule`), [], 'a bus');
});

test('#10881 an inout on a concatenation: each net judged by what drives its own bit of the port', () => {
  const MIX = "module x(input i, t, inout [1:0] io);\nassign io[1] = i;\nassign io[0] = t ? 1'bz : i;\nendmodule\n";   // (the top's module from the 5th line)
  assert.deepEqual(errors(`${MIX}${TOP}\nx u (a, en, {y[3], y[0]});\nassign y[0] = e2 ? 1'bz : b;\nendmodule`), [], 'the tri-state bit is a bus, the other always driven');
  assert.deepEqual(errors(`${MIX}${TOP}\nx u (a, en, {y[3], y[0]});\nassign y[3] = e2 ? 1'bz : b;\nendmodule`), twice(7, 't', 'y', '6 and 7'), 'the bit always driven, beside another driver');
  assert.deepEqual(errors(`module r(output o, inout [1:0] io);\nassign o = ^io;\nendmodule\n${TOP}\nassign y = {4{a}};\nr u (q[0], {y[3], y[0]});\nendmodule`), [], 'one that only reads');
  assert.deepEqual(errors(`module d(input i, inout [1:0] io);\nassign io[0] = i;\nendmodule\n${TOP}\nassign y[3] = b;\nd u (a, {y[3], y[0]});\nendmodule`), [], 'one that drives the other bit only');
});
