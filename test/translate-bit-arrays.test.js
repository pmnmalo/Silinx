// A VHDL array of one-bit elements with a value of its own, in its Verilog (#11722): one vector with the value in its declaration, since XST for the
// Spartan-3E loses the first values of a memory of single bits. The Verilog's values beside the VHDL's, and Yosys, which reads a .v as Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const BITS = 'type t is array (0 to 3) of std_logic;', M = "signal m : t := ('0', '1', '1', '0');";
const unit = (decls, body) => `library ieee; use ieee.std_logic_1164.all;
entity e is port (c : in std_logic; a : in integer range 0 to 3; d : in std_logic_vector(3 downto 0); y : out std_logic_vector(1 downto 0)); end;
architecture r of e is ${decls} begin ${body} end;`;
const STEPS = [[0, 1], [1, 9], [2, 8], [3, 11], [1, 2], [0, 0]];   // [a, d], a clock edge at each
function valuesOf(path, text) {
  const d = designOf([{ path, text }], 'e'), sim = new Simulator(d, {}), port = Object.fromEntries(d.top.ports.map((p) => [p.name, p.sig]));
  assert.deepEqual(d.diags.map((x) => x.message), []);
  let time = 0;
  return STEPS.map(([a, x]) => {
    sim.force(port.a, V.fromInt(BigInt(a), port.a.val.w, !!port.a.val.s));
    sim.force(port.d, V.fromInt(BigInt(x), 4, false));
    for (const c of [0n, 1n]) { sim.force(port.c, V.fromInt(c, 1, false)); sim.run(time += 1000); }
    return V.toBin(port.y.val);
  }).join(' ');
}
const clocked = (s) => `process (c) begin if rising_edge(c) then ${s} end if; end process;`;
// [the form, its declarations, its statements, what its Verilog has, y after each edge, worked out by hand]
const CASES = [
  ['read by a signal', BITS + M, "y <= '0' & m(a);", "reg [0:3] m = 4'b0110;", '00 01 01 00 01 00'],
  ['written by the clock', BITS + M, `${clocked("if d(3) = '1' then m(a) <= d(0); end if;")} y <= '0' & m(a);`, "reg [0:3] m = 4'b0110;", '00 01 00 01 01 00'],
  ['of another range', "type t is array (6 downto 3) of std_logic; signal m : t := (6 => '1', 4 => '1', others => '0');", "y <= '0' & m(a + 3);", "reg [6:3] m = 4'b1010;", '00 01 00 01 01 00'],
  ['a constant, and a signal of its value', `${BITS} constant K : t := ('0', '1', '1', '1'); signal m : t := K;`, 'y <= K(a) & m(a);', "reg [0:3] m = 4'b0111;", '00 11 11 11 11 00'],
  ['of booleans', 'type t is array (0 to 3) of boolean; constant m : t := (true, false, false, true);', 'y <= "01" when m(a) else "10";', "reg [0:3] m = 4'b1001;", '01 10 10 01 10 01'],
  ['of an enumeration of two values', 'type s is (off, lit); type t is array (0 to 3) of s; signal m : t := (lit, off, lit, off);', 'y <= "01" when m(a) = lit else "10";', 'reg [0:3] m = {lit, off, lit, off};', '01 10 01 10 10 01'],
  ['of many', "type t is array (0 to 99) of std_logic; signal m : t := (7 => '1', others => '0');", "y <= '0' & m(a + 6);", "reg [0:99] m = {{7{1'b0}}, 1'b1, {92{1'b0}}};", '00 01 00 00 01 00'],
  ['copied whole', `${BITS + M} signal n : t := (others => '1');`, `${clocked('n <= m; m <= (others => d(1));')} y <= n(a) & m(a);`, "reg [0:3] n = 4'b1111;", '00 00 00 01 11 10'],
  ['compared whole', `${BITS + M} signal n : t := ('0', '1', '1', '0');`, 'y <= "01" when m = n else "10";', "reg [0:3] n = 4'b0110;", '01 01 01 01 01 01'],
  ['a variable', BITS, "process (c) variable v : t := ('0', '1', '1', '0'); begin if rising_edge(c) then y <= v(a) & v(0); v(a) := d(0); end if; end process;", "reg [0:3] v = 4'b0110;", '00 11 11 01 11 11'],
  ['in a generate', '', "g : for j in 0 to 1 generate type t is array (0 to 1) of std_logic; signal m : t := ('0', '1'); begin y(j) <= m(j); end generate;", "reg [0:1] m = 2'b01;", '10 10 10 10 10 10'],
  // (what drives a wire gives its value)
  ['driven by assignments', BITS + M, "m(0) <= d(0); m(1) <= d(1); m(2) <= d(2); m(3) <= d(3); y <= '0' & m(a);", 'wire m [0:3];', '01 00 00 01 01 00'],
  // (an array of vectors stays a memory)
  ['of vectors', 'type t is array (0 to 3) of std_logic_vector(1 downto 0); signal m : t := ("00", "01", "10", "11");', 'y <= m(a);', "m[3] = 2'b11;", '00 01 10 11 01 00'],
];

test('#11722 an array of one-bit elements with a value of its own is one vector, with the VHDL\'s values', async () => {
  for (const [name, decls, body, form, want] of CASES) {
    const vhdl = unit(decls, body), { text, errors } = translateSource(vhdl, { path: 'e.vhd', to: 'verilog' });
    assert.deepEqual(errors, [], name);
    assert.ok(text.includes(form), `${name}: ${text}`);
    assert.equal(/initial/.test(text), name === 'of vectors', name);
    assert.deepEqual([name, valuesOf('e.vhd', vhdl), valuesOf('e.v', text)], [name, want, want]);
    await yosysNode(['-q', '-p', 'read_verilog e.v; prep -top e'], { 'e.v': text });
  }
});
