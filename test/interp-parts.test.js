// The parts of the interpreter (#405: out of core/interp.js): the strings and formatting (interp-format.js),
// std.textio with math_real (interp-textio.js) and the assignments (interp-assign.js, #9110); interp.js still exports what
// moved. Through the simulator: a VHDL
// test bench's lines written with textio, a real from math_real, the images of report; a Verilog one's $display
// formats (%d %h %b %t %f %s) and its real math: the text expected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as interp from '../core/interp.js';
import { toStr, imageOf, formatTime, formatDisplay, strToVal } from '../packages/silinx-hdl/src/interp-format.js';
import { mathReal } from '../packages/silinx-hdl/src/interp-textio.js';
import { applyElem, applyWrite, doAssign, resolveTarget } from '../packages/silinx-hdl/src/interp-assign.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

const VHDL = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; use ieee.math_real.all; use std.textio.all;
entity tb is end;
architecture t of tb is begin
  process
    variable l : line; variable v : std_logic_vector(7 downto 0) := x"a5"; variable r : real;
  begin
    write(l, string'("n=")); write(l, 42); write(l, string'(" v=")); write(l, v); writeline(output, l);
    r := sqrt(2.0); write(l, r, right, 0, 3); writeline(output, l);
    report "time " & time'image(now);
    wait for 10 ns;
    report integer'image(to_integer(unsigned(v)));
    wait;
  end process;
end;`;
const VERILOG = `module tb; reg [7:0] a = 8'hc3; real x = 2.5;
  initial begin $display("a=%d h=%h b=%b", a, a, a); #5 $display("t=%0t x=%f s=%s", $time, $sqrt(x * x), "ok"); end
endmodule`;

function messages(lang, text, path) {
  const d = elaborate(compile([{ path, lang, text }]), 'tb');
  assert.deepEqual(d.diags, [], lang);
  const sim = new Simulator(d);
  sim.start();
  sim.run(100000);
  return sim.log.map(e => e.text);
}

test('#405 interpreter parts: interp.js exports what moved', () => {
  assert.deepEqual([interp.toStr, interp.imageOf, interp.formatTime, interp.formatDisplay, interp.strToVal, interp.mathReal], [toStr, imageOf, formatTime, formatDisplay, strToVal, mathReal]);
  assert.equal(mathReal('$sqrt', 9), 3);
  assert.equal(mathReal('$pow', 2, 10), 1024);
});

test('#405 interpreter parts: textio lines, math_real and report images in a VHDL test bench', () => {
  assert.deepEqual(messages('vhdl', VHDL, 'tb.vhd'), ['n=42 v=10100101', '1.414', 'time 0 ns', '165']);
});

test('#405 interpreter parts: $display\'s formats and real math in a Verilog test bench', () => {
  assert.deepEqual(messages('verilog', VERILOG, 'tb.v'), ['a=195 h=c3 b=11000011', 't=5 x=2.500000 s=ok']);
});

test('#9110 interpreter parts: interp.js exports the assignments that moved', () => {
  assert.deepEqual([interp.resolveTarget, interp.applyElem, interp.applyWrite, interp.doAssign], [resolveTarget, applyElem, applyWrite, doAssign]);
});

// (every kind of target: a signal, a variable, a concatenation, an element and an element's element, an array's slice, a
// bit, a part, an indexed part, a VHDL string's character and a null slice; blocking, non-blocking, delayed and
// intra-assignment)
const TARGETS_V = `module tb;
  reg [7:0] a, b; reg [3:0] c, d; reg [7:0] m [0:3]; reg [7:0] mm [0:1][0:1]; integer i;
  initial begin
    a = 8'h12; {c, d} = 8'h9a; m[1] = 8'h33; mm[1][0] = 8'h44; a[0] = 1'b1; a[7:6] = 2'b11; i = 2; a[i +: 2] = 2'b10;
    b <= a; #1 $display("%h %h %h %h %h %h", a, b, c, d, m[1], mm[1][0]);
    b <= #2 8'h55; a = #3 8'h66; $display("%0t %h %h", $time, a, b);
  end
endmodule`;
const TARGETS_H = `entity tb is end;
architecture t of tb is
  type mem is array (0 to 3) of integer;
  signal s : string(1 to 3) := "abc";
begin
  process
    variable v : mem := (others => 0); variable w : string(1 to 3) := "xyz"; variable n : integer := 0;
  begin
    v(1 to 2) := (7, 8); w(2) := 'Q'; s(3) <= 'Z' after 2 ns; v(3 downto 4) := (others => 9);
    wait for 3 ns;
    report integer'image(v(1) + v(2) + v(3)) & " " & w & " " & s;
    wait;
  end process;
end;`;

test('#9110 interpreter parts: each kind of assignment target, blocking, non-blocking, delayed and intra-assignment', () => {
  assert.deepEqual(messages('verilog', TARGETS_V, 'tb.v'), ['db db 9 a 33 44', '4 66 55']);
  assert.deepEqual(messages('vhdl', TARGETS_H, 'tb.vhd'), ['15 xQz abZ']);
});
