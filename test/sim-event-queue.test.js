// The simulator's queue of events (packages/silinx-hdl/src/simulator.js, #9492): what is scheduled and then will do
// nothing (a transaction its driver deleted, the timeout of a wait another event ended, the delay of a thread that was
// ended) is no event: the run's end, `pending` and nextEventTime() leave it out, in VHDL and in Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

function simOf(lang, text, top = 'tb') {
  const lib = compile([{ path: { vhdl: 't.vhd', verilog: 't.v', sv: 't.sv' }[lang], text }]);
  const design = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...design.diags].map(d => d.message ?? d.msg), [], 'no errors, no warnings');
  return new Simulator(design);
}
const wave = (sim, name) => sim.design.signals.find(s => s.name === name).wave;
// the end of a run in chunks of `chunk` ps (Run All's), of one run to no end, and the messages' times
function ends(make) {
  const at = [1_000, 3_333, 10_000, 1e9].map(chunk => {
    const sim = make();
    let r;
    do r = sim.run(sim.now + chunk, { stall: true }); while (r.pending);
    assert.deepEqual([r.finished, sim.nextEventTime()], [null, null]);
    return r.now;
  });
  const r = make().run();
  assert.equal(r.pending, false);
  return [...new Set([...at, r.now])];
}
const VHD = (decl, body) => `library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture t of tb is ${decl} begin
${body}
end;`;

const CLOCK = VHD(`signal clk, done : std_logic := '0';`, `clk <= not clk after 5 ns when done = '0' else '0';
process begin wait for 100 ns; done <= '1'; report "end"; wait; end process;`);

test('#9492 a clock stopped by its enable: the edge its driver deleted is no event, the end is the last event\'s time', () => {
  assert.deepEqual(ends(() => simOf('vhdl', CLOCK)), [100_000]);
  const sim = simOf('vhdl', CLOCK);
  sim.run(99_000);
  assert.equal(sim.nextEventTime(), 100_000);
  const r = sim.run(100_000);
  assert.deepEqual([r.now, r.pending, sim.nextEventTime()], [100_000, false, null]);
  assert.deepEqual(sim.log.map(e => [e.kind, e.text, e.time]), [['note', 'end', 100_000]]);
  assert.equal(wave(sim, 'clk').t.at(-1), 95_000 + 5_000);
  assert.equal(sim.run(300_000).now, 300_000, 'a run for a time still goes on to its end');
});

test('#9492 a deleted transaction before events still to come: they keep their times', () => {
  const make = () => simOf('vhdl', VHD(`signal a, b : std_logic := '0';`, `process begin
  a <= transport '1' after 50 ns; wait for 10 ns; a <= transport '1' after 20 ns; wait; end process;
b <= '1' after 70 ns;`));
  const sim = make();
  sim.run(30_000);
  assert.equal(sim.nextEventTime(), 70_000, 'not 50 ns, deleted');
  assert.deepEqual(ends(make), [70_000]);
  sim.run();
  assert.deepEqual([wave(sim, 'a').t, wave(sim, 'b').t], [[0, 30_000], [0, 70_000]]);
});

test('#9492 a pulse an inertial delay rejects', () => {
  // the pulse at 20 ns .. 22 ns, its reject limit 5 ns: b's '1' of 30 ns deleted; the '0' of 32 ns is b's last transaction
  assert.deepEqual(ends(() => simOf('vhdl', VHD(`signal a, b : std_logic := '0';`, `process begin
  wait for 20 ns; a <= '1'; wait for 2 ns; a <= '0'; wait; end process;
b <= reject 5 ns inertial a after 10 ns;`))), [32_000]);
});

test('#9492 a wait with a timeout: ended by its event, its timeout is no event; reached, it is', () => {
  const make = (t) => simOf('vhdl', VHD('signal a, b : bit := \'0\';', `a <= '1' after 30 ns;
process begin wait until a = '1' for ${t}; b <= '1'; wait; end process;`));
  assert.deepEqual(ends(() => make('1 us')), [30_000]);
  const sim = make('20 ns');
  assert.deepEqual([sim.run(25_000).pending, sim.nextEventTime()], [true, 30_000]);
  assert.deepEqual(wave(sim, 'b').t, [0, 20_000], 'the timeout reached first');
  assert.deepEqual(ends(() => make('20 ns')), [30_000]);
});

test('#9492 Verilog: a net\'s delay deletes the change pending on it', () => {
  // a rises at 10 ns (y's change due at 30 ns) and falls at 12 ns (the delay 2 ns then: y at 14 ns)
  const make = () => simOf('verilog', `\`timescale 1ns/1ps
module tb; reg a = 0; wire y; assign #(a ? 20 : 2) y = a; initial begin #10 a = 1; #2 a = 0; end endmodule`);
  assert.deepEqual(ends(make), [14_000]);
  const sim = make();
  sim.run();
  assert.deepEqual(wave(sim, 'y').t, [0, 2_000]);
});

test('#9492 Verilog: a fork\'s timeout branch ended by disable, and SystemVerilog\'s disable fork', () => {
  assert.deepEqual(ends(() => simOf('verilog', `\`timescale 1ns/1ps
module tb; reg a = 0, late = 0; initial #30 a = 1;
initial begin : w fork begin #1000 late = 1; disable w; end begin @(posedge a); disable w; end join end endmodule`)), [30_000]);
  const make = () => simOf('sv', `\`timescale 1ns/1ps
module tb; logic late = 0; initial begin fork #1000 late = 1; join_none #20 disable fork; end endmodule`);
  assert.deepEqual(ends(make), [20_000]);
  const sim = make();
  sim.run(2_000_000);
  assert.deepEqual([sim.now, wave(sim, 'late').t], [2_000_000, [0]]);
});

test('#9492 a run limited in time steps does not count what is no event', () => {
  const sim = simOf('vhdl', CLOCK);
  // (the clock's edges at 5 .. 100 ns: 20 time steps)
  const r = sim.run(1e6, { maxSteps: 20, stall: true });
  assert.deepEqual([r.now, r.pending], [100_000, false]);
});
