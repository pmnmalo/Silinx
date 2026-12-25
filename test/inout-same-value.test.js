// A bit of a bus connected to a module's inout is two copies in the simulation, one each way (#4360): they run when a driver of the bus
// changes, its resolved value the same or not (#10880); the whole net beside it, one signal, the reference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

const Z = "module pad(input i, t, output o, inout io);\nassign io = t ? 1'bz : i;\nassign o = io;\nendmodule\n";

test('#10880 a bit of a bus on a module\'s inout keeps its value when the bus passes from one driver to another at the same value', () => {
  for (const [decl, bit] of [['wire [1:0] y', 'y[0]'], ['wire y', 'y']]) {
    const text = `${Z}module tb;\nreg a, en, x, xz; ${decl}; wire q;\nassign ${bit} = xz ? 1'bz : x;\npad u (a, en, q, ${bit});\ninitial begin
  a = 1; x = 1; en = 1; xz = 0; #10 $display("%b%b", ${bit}, q); en = 0; xz = 1; #10 $display("%b%b", ${bit}, q); en = 1; xz = 0; #10 $display("%b%b", ${bit}, q);
  a = 0; x = 0; #10 en = 0; xz = 1; #10 $display("%b%b", ${bit}, q); en = 1; #10 $display("%b%b", ${bit}, q); $finish; end\nendmodule`;
    const sim = new Simulator(elaborate(compile([{ path: 't.v', lang: 'verilog', text }]), 'tb'), {});
    sim.run(1e9);
    assert.deepEqual(sim.log.map(l => l.text).filter(l => /^[01xz]{2}$/.test(l)), ['11', '11', '11', '00', 'zz'], bit);
    assert.deepEqual(sim.log.filter(l => l.kind === 'warning' || l.kind === 'error'), []);
  }
});

const said = (files, top) => {
  const sim = new Simulator(elaborate(compile(files), top), {});
  sim.run(1e9);
  assert.deepEqual(sim.log.filter(l => l.kind === 'warning' || l.kind === 'error'), []);
  return sim.log.map(l => l.text);
};

test('#10880 the same in VHDL: a port map on an element of a vector', () => {
  const pad = `library ieee; use ieee.std_logic_1164.all;
entity pad is port (i, t : in std_logic; o : out std_logic; io : inout std_logic); end;
architecture r of pad is begin io <= 'Z' when t = '1' else i; o <= io; end;\n`;
  const text = `${pad}module tb;\nreg a, en, x, xz; wire q;\nh u (a, en, x, xz, q);\ninitial begin
  a = 1; x = 1; en = 1; xz = 0; #10 $display("%b", q); en = 0; xz = 1; #10 $display("%b", q); en = 1; xz = 0; #10 $display("%b", q); en = 1; xz = 1; #10 $display("%b", q); $finish; end\nendmodule`;
  const [vhdl, tb] = [text.slice(0, text.indexOf('module tb')), text.slice(text.indexOf('module tb'))];
  const holder = `library ieee; use ieee.std_logic_1164.all;
entity h is port (a, en, x, xz : in std_logic; q : out std_logic); end;
architecture r of h is signal y : std_logic_vector(1 downto 0); begin
  y(0) <= 'Z' when xz = '1' else x;
  u : entity work.pad port map (a, en, q, y(0));
end;\n`;
  assert.deepEqual(said([{ path: 't.vhd', lang: 'vhdl', text: vhdl + holder }, { path: 'tb.v', lang: 'verilog', text: tb }], 'tb').filter(l => /^[01xz]$/.test(l)), ['1', '1', '1', 'z']);
});

test('#10881 an inout on a concatenation sees what drives its nets outside, and drives them', () => {
  const run = (conn, w = 2) => said([{ path: 't.v', lang: 'verilog', text: `module pad(input t, input [${w - 1}:0] i, output [${w - 1}:0] o, inout [${w - 1}:0] io);
assign io = t ? {${w}{1'bz}} : i;\nassign o = io;\nendmodule\nmodule tb;\nreg [3:0] d = 4'b0001; reg xz = 0, t = 1; reg [${w - 1}:0] i = 0; wire [3:0] y = xz ? 4'bz : d; wire [${w - 1}:0] q;\npad u (t, i, q, ${conn});
initial begin #10 $display("%b %b", y, q); d = 4'b1000; #10 $display("%b %b", y, q); xz = 1; t = 0; i = 1; #10 $display("%b %b", y, q); $finish; end\nendmodule` }], 'tb').filter(l => / /.test(l) && /^[01xz ]+$/.test(l));
  assert.deepEqual(run('{y[3], y[0]}'), ['0001 01', '1000 10', '0zz1 01']);
  assert.deepEqual(run('{y[0], y[3]}'), ['0001 10', '1000 01', '1zz0 01']);
  assert.deepEqual(run('{y[1:0], y[3:2]}', 4), ['0001 0100', '1000 0010', '0100 0001']);
  assert.deepEqual(run('{y[2], {y[3], y[0]}}', 3), ['0001 001', '1000 010', '00z1 001']);
  assert.deepEqual(run('{y[3], y[2], y[0]}'), ['0001 01', '1000 00', 'z0z1 01'], 'a port narrower than it: its last bits');
});
