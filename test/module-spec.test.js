// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module's specification (#8707, core/module-spec.js): its header (the comments above it, rules dropped), its ports
// and generics as declared with their comments, in VHDL and in Verilog, its clock and reset, the benches that test it,
// the project's texts (cut to their room), the steps; a test bench or no module: none. The MCP's: test/mcp-mutation.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleSpec, specLines } from '../core/module-spec.js';
import { example } from './examples-lib.mjs';

const V = `--==========
-- Counter : counts the enabled cycles, 0 to 9 then 0 again.
--   top is 1 while the count is 9 and en is 1.
--==========
library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;

entity cnt is
  generic (MAX : natural := 9);   -- the last count
  port (
    clk : in std_logic;            -- rising edge
    rst_n : in std_logic;          -- active low, synchronous
    en : in std_logic;
    q : out unsigned(3 downto 0);  -- the count
    top : out std_logic
  );
end cnt;
architecture rtl of cnt is begin end rtl;
`;
const L = `\`timescale 1ns/1ps
// A 2-to-1 multiplexer: y is a when s is 0, b when s is 1.
module mux (
  input  wire a,   // the first input
  input  wire b,
  input  wire s,   // the select
  output wire y
);
  assign y = s ? b : a;
endmodule
`;
const TB = `module tb;
  reg a = 0, b = 1, s = 0; wire y;
  mux uut (.a(a), .b(b), .s(s), .y(y));
  initial begin #1 if (y !== a) $error("y"); $finish; end
endmodule
`;
const SRCS = [{ path: 'src/cnt.vhd', lang: 'vhdl', role: 'design', text: V }, { path: 'src/mux.v', lang: 'verilog', role: 'design', text: L }, { path: 'sim/tb.v', lang: 'verilog', role: 'sim', text: TB }];

test('#8707 a VHDL module\'s specification: its header, its generics and ports as declared with their comments, its clock and reset (an active-low one), no bench', () => {
  const s = moduleSpec(SRCS, 'cnt');
  assert.deepEqual(s.header, ['Counter : counts the enabled cycles, 0 to 9 then 0 again.', '  top is 1 while the count is 9 and en is 1.']);
  assert.deepEqual(s.generics, [{ name: 'MAX', decl: 'MAX : natural := 9', comment: 'the last count' }]);
  assert.deepEqual(s.ports.map(p => [p.name, p.dir, p.decl, p.comment]), [['clk', 'in', 'clk : in std_logic', 'rising edge'], ['rst_n', 'in', 'rst_n : in std_logic', 'active low, synchronous'],
    ['en', 'in', 'en : in std_logic', ''], ['q', 'out', 'q : out unsigned(3 downto 0)', 'the count'], ['top', 'out', 'top : out std_logic', '']]);
  assert.deepEqual([s.module, s.file, s.lang, s.clock, s.reset, s.benches], ['cnt', 'src/cnt.vhd', 'vhdl', 'clk', 'rst_n', []]);
  const lines = specLines(s);
  assert.deepEqual(lines.slice(0, 14), ['Specification of cnt (src/cnt.vhd, VHDL):', 'Its header:', '  Counter : counts the enabled cycles, 0 to 9 then 0 again.', '    top is 1 while the count is 9 and en is 1.',
    'Its generics:', '  MAX : natural := 9   -- the last count', 'Its ports:', '  clk : in std_logic   -- rising edge', '  rst_n : in std_logic   -- active low, synchronous', '  en : in std_logic',
    '  q : out unsigned(3 downto 0)   -- the count', '  top : out std_logic', 'Its clock: clk; its reset: rst_n.', 'Its test benches: none.']);
  assert.equal(lines[14], 'To verify it from this specification:');
  assert.match(lines[15], /^  1\. write a self-checking test bench in VHDL /);
  assert.match(lines[17], /^  3\. mutation \(bench, module cnt\): /);
  assert.equal(lines.length, 19);
});

test('#8707 a Verilog module\'s specification: its header over a `timescale, its ports with their // comments, no clock (combinational), the bench that tests it', () => {
  const s = moduleSpec(SRCS, 'mux');
  assert.deepEqual(s.header, ['A 2-to-1 multiplexer: y is a when s is 0, b when s is 1.']);
  assert.deepEqual(specLines(s).slice(3, 11), ['Its ports:', '  input  wire a   // the first input', '  input  wire b', '  input  wire s   // the select', '  output wire y',
    'Its clock: none found (a combinational module, or a clock of another name); its reset: none found.', 'Its test benches: tb.', 'To verify it from this specification:']);
  assert.match(specLines(s)[11], / test bench in Verilog /);
});

test('#8707 the project\'s texts: in their paths\' order, cut to 6000 characters in all; no header said; a test bench or no module: none', () => {
  const texts = [{ path: 'b.txt', text: 'y'.repeat(5000) }, { path: 'README.md', text: '# Lab 3\nVerify the counter.' }, { path: 'a.md', text: 'x'.repeat(2000) }];
  const s = moduleSpec(SRCS, 'cnt', { texts });
  assert.deepEqual(s.texts.map(t => [t.path, t.text.length]), [['README.md', 27], ['a.md', 2000], ['b.txt', 3974]]);
  assert.ok(s.texts[2].text.endsWith('y…'));
  assert.deepEqual(specLines(s).slice(14, 17), ['The project\'s README.md:', '  # Lab 3', '  Verify the counter.']);
  const bare = [{ path: 'src/w.v', lang: 'verilog', role: 'design', text: 'module w (input a, output y);\n  assign y = a;\nendmodule\n' }];
  assert.equal(specLines(moduleSpec(bare, 'w'))[1], 'Its header: none (no comment above it: ask for its specification, or read its code).');
  assert.equal(moduleSpec(SRCS, 'tb'), null);
  assert.equal(moduleSpec(SRCS, 'nope'), null);
});

test('#8707 the examples\' modules: their headers, generics, the benches that test them (gates-fpga\'s, clock-fpga\'s top)', () => {
  const g = moduleSpec(example('gates-fpga').sources, 'gates');
  assert.match(g.header.join('\n'), /F = m\(2, 3, 5, 7, 11, 13\)/);
  assert.deepEqual([g.ports.map(p => p.decl), g.clock, g.benches], [['sw : in std_logic_vector(3 downto 0)', 'led : out std_logic_vector(1 downto 0)'], null, ['tb_gates']]);
  const c = moduleSpec(example('clock-fpga').sources, 'digital_clock');
  assert.deepEqual([c.lang, c.clock, c.reset, c.benches, c.generics[0]], ['verilog', 'clk', null, ['tb_clock'], { name: 'CLK_HZ', decl: 'CLK_HZ  = 50000000', comment: 'the board\'s clock, in Hz (50 MHz on the Basys2 / Nexys2)' }]);
});
