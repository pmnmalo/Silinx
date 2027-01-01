// A process that repeats from its end to its start and reaches a wait some turns later (#12089): legal (IEEE 1076-1993, 9.2;
// IEEE 1800-2017, 9.2.2), and stopped before as an endless one. One with no wait to reach is still stopped at its first turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';

const run = (lang, text, opts = {}) => {
  const r = simulate([{ path: lang === 'vhdl' ? 't.vhd' : 't.v', lang, text }], 't', { until: 1e6, ...opts });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  return r.sim.log.map(l => `${l.kind}: ${l.text.trim().replace(/ \(in .*/, '')}`);
};
const vhdl = (s, { v = 'variable i : integer := 0;', d = '', ...o } = {}) => run('vhdl', `entity t is end;\narchitecture a of t is ${d}\nbegin\np: process ${v}\nbegin\n${s}\nend process;\nend;`, o);
const ENDLESS = /^error: process 'p' loops forever without waiting/;

test('#12089 VHDL: a wait reached at the second turn, at the thousandth, and again after it', () => {
  assert.deepEqual(vhdl("i := i + 1; if i > 1 then report integer'image(i); wait; end if;"), ['note: 2']);
  assert.deepEqual(vhdl("i := i + 1; if i = 1000 then report integer'image(i); wait; end if;"), ['note: 1000']);
  assert.deepEqual(vhdl("i := i + 1; if i mod 3 = 0 then report integer'image(i) & time'image(now); if i = 9 then wait; end if; wait for 10 ns; end if;"), ['note: 30 ns', 'note: 610 ns', 'note: 920 ns']);
});

test('#12089 VHDL: the wait in a procedure', () => {
  assert.deepEqual(vhdl("i := i + 1; if i > 2 then hold; end if;", { d: 'procedure hold is begin report "held"; wait; end;' }), ['note: held']);
});

test('#12089 Verilog: an always whose delay, event or $finish is reached later', () => {
  assert.deepEqual(run('verilog', 'module t; integer i = 0; always begin i = i + 1; if (i % 4 == 0) begin $display("%0d %0t", i, $time); if (i == 8) $finish; #5; end end endmodule').slice(0, 2), ['print: 4 0', 'print: 8 5']);
});

test('#12089 no wait to reach: stopped at the first turn; one never reached: stopped too, and quickly', () => {
  const none = vhdl('report "turn"; i := i + 1;');
  assert.equal(none[0], 'note: turn');
  assert.match(none[1], ENDLESS);
  const t0 = Date.now(), never = vhdl('if i < 0 then wait; end if;');
  assert.match(never[0], ENDLESS);
  assert.ok(Date.now() - t0 < 5000);
  assert.match(vhdl('i := i + 1; if i = 200 then wait; end if;', { maxDeltas: 10 })[0], ENDLESS);
});
