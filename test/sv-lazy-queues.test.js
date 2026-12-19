// Silinx - SystemVerilog's queues, dynamic and associative arrays and a string's methods out of the start-up's bundle
// (#9074, #5093): sv-queue.js and sv-string.js load with the classes (verilog/sv-interfaces-lazy.js). Plain Verilog and
// VHDL never need them: compiled and simulated with that module not loaded, as before; a SystemVerilog design using a
// queue before it is loaded is an error at its line (never a crash), and simulates once it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

const KEY = Symbol.for('silinx.svInterfaces');
// a run with the lazy module not loaded (the page's start before its background load ends)
async function unloaded(f) {
  const mod = await loadInterfaces();
  delete globalThis[KEY];
  try { return f(); } finally { globalThis[KEY] = mod; }
}
const run = (path, text, top = 'tb') => simulate([{ path, text }], top, { until: 1e6 });
const prints = r => r.sim.log.filter(l => l.kind === 'print').map(l => l.text);

const VLOG = `module tb;
  reg [7:0] mem [0:3]; reg [7:0] s; integer i;
  function [7:0] twice(input [7:0] a); twice = a * 2; endfunction
  initial begin
    for (i = 0; i < 4; i = i + 1) mem[i] = twice(i);
    s = mem[1] + mem[3]; mem[2] <= s; #1 $display("%0d %0d", s, mem[2]);
  end
endmodule
`;
const VHDL = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture a of tb is
  type mem_t is array (0 to 3) of unsigned(7 downto 0);
begin
  process
    variable m : mem_t;
  begin
    for i in 0 to 3 loop m(i) := to_unsigned(i * 2, 8); end loop;
    report integer'image(to_integer(m(1) + m(3)));
    wait;
  end process;
end;
`;
const QUEUES = `module tb;
  int q[$]; int d[]; int m[string]; string s = "abc";
  initial begin
    q.push_back(3); q.push_front(1); d = new[2]; d[1] = 5; m["x"] = 7;
    foreach (m[k]) $display("%s %0d %0d %0d %0d %0d", k, m[k], q.size(), q[$], d[1], s.len());
  end
endmodule
`;

test('#9074 plain Verilog and VHDL: compiled and simulated with SystemVerilog\'s lazy module not loaded, as before', async () => {
  const [v, h] = await unloaded(() => [run('t.v', VLOG), run('t.vhd', VHDL)]);
  assert.deepEqual(v.errors, []);
  assert.deepEqual(prints(v), ['8 8']);
  assert.deepEqual(h.errors, []);
  assert.deepEqual(h.sim.log.filter(l => l.kind === 'note' && !/^simulation/.test(l.text)).map(l => l.text), ['8']);
});

test('#9074 a SystemVerilog design using queues, a dynamic and an associative array and a string\'s method: simulated once its module is loaded', async () => {
  await loadInterfaces();
  const r = run('t.sv', QUEUES);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(prints(r), ['x 7 2 3 5 3']);
});

test('#9074 a queue before the lazy module is loaded: an error at its line, never a crash', async () => {
  const r = await unloaded(() => run('t.sv', QUEUES));
  assert.deepEqual(r.errors.map(e => `${e.line}: ${e.message}`).slice(0, 1), ['2: SystemVerilog\'s classes are not loaded yet: check the design again']);
});
