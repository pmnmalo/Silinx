// A process that waits for one bit of a vector wakes at every change of it (#11190): between x and z, and VHDL's weak values and '-'. The counts are
// GHDL 6.1.0's; Verilog's as those of a process that waits for the whole vector, which Icarus Verilog 13.0 counts the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';
import { simulate } from '../core/compile.js';

const vhdl = (values) => {
  const r = simulate([{ path: 't.vhd', text: `library ieee; use ieee.std_logic_1164.all;
entity t is end;
architecture a of t is signal v : std_logic_vector(1 downto 0) := "00"; signal n : integer := 0; begin
  process (v(0)) begin n <= n + 1; end process;
  process begin ${[...values].map((c) => `v(0) <= '${c}'; wait for 1 ns; `).join('')}report integer'image(n); wait; end process;
end;` }], 't', { until: 1e6 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags], []);
  return r.sim.log.map((l) => l.text);
};

test('#11190 VHDL: a bit between Z, X, W and -, and between a strong value and its weak one', () => {
  assert.deepEqual(vhdl('ZXZW-'), ['6']);
  assert.deepEqual(vhdl('1H1'), ['4']);
  assert.deepEqual(vhdl('L0LH'), ['5']);
  assert.deepEqual(vhdl('0011'), ['2']);   // (no change: no event)
});

test('#11190 Verilog: a bit between x and z; posedge and negedge as they were', () => {
  assert.deepEqual(outW(`module t; reg [1:0] a; integer n = 0, m = 0, p = 0, q = 0;
  always @(a[0]) n = n + 1; always @(a) m = m + 1; always @(posedge a[0]) p = p + 1; always @(negedge a[0]) q = q + 1;
  initial begin #1 a[0] = 1'bz; #1 a[0] = 1'bx; #1 a[0] = 1'bz; #1 a[0] = 1; #1 a[0] = 1'bx; #1 a[0] = 0; #1 a[0] = 1'bz; #1 $display("%0d %0d %0d %0d", n, m, p, q); end
endmodule`, [], 't'), ['8 8 2 2']);   // (one more than Icarus: a block with no edge runs once at the start too)
});
