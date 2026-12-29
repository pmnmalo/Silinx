// A loop's own cycles measured (#10752), not read from the report: the generated module's state is recorded at each clock of a call, and the
// loop's cycles are those from the first to the last in a state the call is in more than once. The streams are never empty nor full (the
// co-simulation's bench makes them wait on purpose, #1590). For a function of one loop, of two turns or more, called once by its main.
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { simulateC } from '../core/c-interp.js';
import { cosimBench } from '../core/c-cosim.js';
import { simulate } from '../core/compile.js';

/** The clocks of the loop, and of the call. */
export function loopCycles(src, opts = {}) {
  const g = cToHdl(src, { ...opts, lang: 'verilog' }), c = simulateC(src, { file: opts.file, top: opts.top });
  assert.ok(g.ok && c.ok && c.calls.length === 1, 'compiled, and called once');
  const hdl = g.hdl.replace(/endmodule\s*$/, '  always @(posedge ap_clk) if (ap_CS_fsm != 0) $display("state %0d", ap_CS_fsm);\nendmodule\n');
  const bench = cosimBench(g, c.calls).text.replace(/ && ap_tick % 3 != 1/g, '').replace(/ap_tick % 4 != 2/g, "1'b1");
  assert.ok(!/ap_tick %/.test(bench), 'no stream waits');
  const r = simulate([{ path: `${g.top}.v`, text: hdl }, { path: 'tb.v', text: bench.replace(/ {4}\$finish;|\$finish;/, '$display("call %0d", cyc); $finish;') }], 'silinx_cosim_tb', { until: 1e15 });
  assert.deepEqual(r.errors.map((d) => d.message), []);
  const log = r.sim.log.map((e) => String(e.text).trim()), states = log.filter((s) => s.startsWith('state ')).map((s) => s.slice(6));
  const again = (s) => states.indexOf(s) !== states.lastIndexOf(s);
  const first = states.findIndex(again), last = states.findLastIndex(again);
  return { loop: first < 0 ? 0 : last - first + 1, call: Number(log.find((s) => s.startsWith('call ')).slice(5)) };
}
