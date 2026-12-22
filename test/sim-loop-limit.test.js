// The delta cycle limit on a zero-delay loop of Verilog (#9586): its blocking writes wake its readers in the same delta, so
// no delta is counted; the rounds of processes woken in one delta have a limit of their own (Simulator's maxRounds), with
// the delta limit's error. What it must not stop: a long chain of assignments, and many messages between processes at one time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

function run(text, opts = {}, { lang = 'verilog', drive = (s) => s.run(1e6) } = {}) {
  const lib = compile([{ path: `t.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text }]), d = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...d.diags].filter((x) => x.severity === 'error').map((x) => x.message), []);
  const sim = new Simulator(d, opts);
  drive(sim);
  return sim;
}
const log = (sim) => sim.log.map((e) => [e.kind, e.text]);
const limit = (n, at) => [['error', `delta cycle limit (${n}) exceeded at ${at}: combinational loop?`], ['note', `simulation finished ($error) at ${at}`]];
const LEAF = 'module leaf(input a, output y); assign y = a; endmodule\n';
const LOOP = `${LEAF}module tb; wire [1:0] w; reg r = 0; assign w[1] = r ? ~w[0] : 1'b0; leaf a(.a(w[1]), .y(w[0])); initial #5 r = 1; endmodule`;

test('#9586 a loop of continuous assignments stops with the delta limit\'s error, its connections run directly or not', { timeout: 120000 }, () => {
  for (const direct of [true, false]) {
    const sim = run(LOOP, { direct });   // the limit's own value
    assert.deepEqual(log(sim), limit(1000000, '5 ns'));
    assert.deepEqual([sim.finished, sim.now], ['error', 5000]);
    assert.deepEqual(log(run(LOOP, { direct, maxDeltas: 10 })), limit(1000, '5 ns'), 'a hundred times the delta limit');
  }
});

test('#9586 loops of always blocks, of gates and at time 0; a run after the error goes no further', () => {
  const opts = { maxRounds: 500 };
  assert.deepEqual(log(run('module tb; reg a = 0, b = 0, r = 0; always @(b or r) a = r & ~b; always @(a) b = a; initial #5 r = 1; endmodule', opts)), limit(500, '5 ns'));
  assert.deepEqual(log(run('module tb; reg r = 0; wire a, b; nand (a, r, b); buf (b, a); initial #5 r = 1; endmodule', opts)), limit(500, '5 ns'));
  const sim = run('module tb; reg a = 0, b = 0; always @(b) a = ~b; always @(a) b = a; initial #0 b = 1; endmodule', opts);
  assert.deepEqual(log(sim), limit(500, '0 ns'));
  sim.run(2e6);
  assert.equal(sim.log.length, 2);
  // reset() starts it again
  sim.reset(); sim.run(1e6);
  assert.deepEqual(log(sim).slice(-2), limit(500, '0 ns'));
});

test('#9586 a loop of deltas keeps the delta limit\'s count: Verilog\'s non-blocking, VHDL\'s', () => {
  const opts = { maxDeltas: 200 };
  assert.deepEqual(log(run('module tb; reg a = 0, r = 0; always @(a or r) if (r) a <= ~a; initial #5 r = 1; endmodule', opts)), limit(200, '5 ns'));
  const vhd = `library ieee; use ieee.std_logic_1164.all;
entity tb is end tb;
architecture t of tb is signal a, r : std_logic := '0'; begin a <= (not a) and r; r <= '1' after 5 ns; end t;`;
  assert.deepEqual(log(run(vhd, opts, { lang: 'vhdl' })), limit(200, '5 ns'));
});

test('#9586 no error: a loop that settles, a chain longer than the delta limit, rounds spread over deltas', () => {
  // (a latch of two gates: a loop, stable)
  assert.deepEqual(log(run('module tb; reg s = 0, r = 1; wire q, n; nor (q, r, n); nor (n, s, q); initial begin #5 r = 0; #5 s = 1; #5 $display("%b%b", q, n); end endmodule', { maxRounds: 20 })), [['print', '10']]);
  const n = 300;
  const chain = `${LEAF}module tb; reg d = 0; wire [${n}:0] w; assign w[0] = d; genvar i; generate for (i = 0; i < ${n}; i = i + 1) begin : g leaf l(.a(w[i]), .y(w[i+1])); end endgenerate
  initial begin #5 d = 1; #5 $display("%b", w[${n}]); end endmodule`;
  assert.deepEqual(log(run(chain, { maxDeltas: 50 })), [['print', '1']]);
  // (each delta's rounds counted from its start: 60 deltas of some rounds each, together past the limit)
  const spread = `${LEAF}module tb; reg [6:0] c = 0; wire x, y, z; leaf a(.a(c[0]), .y(x)); leaf b(.a(x), .y(y)); leaf e(.a(y), .y(z)); always @(c) if (c < 60) c <= c + 1; initial begin #5 c = 1; #5 $display("%0d", c); end endmodule`;
  assert.deepEqual(log(run(spread, { maxRounds: 30 })), [['print', '60']]);
});

test('#9586 no error: a test bench\'s processes that pass 50,000 messages at one time', { timeout: 60000 }, () => {
  const sim = run(`module tb; event a, b; integer n = 0;
  initial forever begin @(a); n = n + 1; -> b; end
  initial forever begin @(b); if (n < 50000) -> a; end
  initial begin #5 -> a; #5 $display("%0d", n); end endmodule`);
  assert.deepEqual(log(sim), [['print', '50000']]);
});
