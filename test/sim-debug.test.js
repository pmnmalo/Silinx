// The HDL simulator's debugger (#6650, packages/silinx-hdl/src/sim-debug.js): breakpoints on the lines of the processes' and
// always blocks' statements, in VHDL and in Verilog, the run stopped there at its time and delta with the process's
// variables and its calls; Step Into, Step Over, Step Out, Run to Cursor, Pause, Continue; the breakpoints' warnings; and
// a run with stops the same as one with none (blinky-fpga's test bench, VHDL and Verilog together).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { simDebugger, stopText, stackText, varsText, valueText } from '../packages/silinx-hdl/src/sim-debug.js';

function simOf(files, top) {
  const lib = compile(Object.entries(files).map(([p, text]) => ({ path: p, text })));
  const design = elaborate(lib, top);
  assert.deepEqual([...lib.errors, ...design.diags].filter(d => d.severity === 'error'), []);
  return new Simulator(design, {});
}
// where the run stopped, as the console says it, with its variables and its calls
const where = (sim) => (sim.stopped ? [stopText(sim.stopped), varsText(sim.stopped.vars), stackText(sim.stopped.stack)] : null);
// the run on after a stop (`mode`, …), to `until`
const go = (sim, opts, until = 1e6) => { assert.equal(simDebugger(sim).resume(opts), null); sim.run(until); return where(sim); };

const VERILOG = `module tb;
  reg clk = 0; reg [3:0] n = 0;
  always #5 clk = ~clk;
  task bump; input [3:0] by;
    reg [3:0] old;
    begin
      old = n;
      n = old + by;
    end
  endtask
  always @(posedge clk) begin
    bump(2);
    $display("n=%0d", n);
  end
  initial #40 $finish;
endmodule
`;

test('#6650 Verilog: a breakpoint stops the run at its statement, Step Into goes into a task, Step Over and Step Out, Continue', () => {
  const sim = simOf({ 'tb.v': VERILOG }, 'tb');
  const dbg = simDebugger(sim);
  assert.deepEqual(dbg.setBreakpoints([{ file: 'tb.v', line: 12 }]), { breaks: [{ file: 'tb.v', line: 12 }], warnings: [] });
  const st = sim.run(1e6);
  assert.equal(st.now, 5000);
  assert.equal(st.pending, true);
  assert.equal(st.stopped.reason, 'breakpoint');
  assert.deepEqual(where(sim), ['tb/always_11 stopped at tb.v:12 (breakpoint), at 5 ns, delta 0', '', 'always_11 (tb.v:12)']);
  // (into the task: its variables, its call)
  assert.deepEqual(go(sim, { mode: 'into' }), ['tb/always_11 stopped at tb.v:7 (step), at 5 ns, delta 0', 'by = 0010, old = XXXX', 'bump (tb.v:7), always_11 (tb.v:12)']);
  assert.deepEqual(go(sim, { mode: 'over' }), ['tb/always_11 stopped at tb.v:8 (step), at 5 ns, delta 0', 'by = 0010, old = 0000', 'bump (tb.v:8), always_11 (tb.v:12)']);
  // (out of the task: its caller's next statement, the task's result written)
  assert.deepEqual(go(sim, { mode: 'out' }), ['tb/always_11 stopped at tb.v:13 (step), at 5 ns, delta 0', '', 'always_11 (tb.v:13)']);
  assert.equal(sim.design.signals.find(s => s.name === 'n').val.v, 2n);
  assert.deepEqual(sim.log.map(l => l.text), []);
  // (Step Out at the process's level: the next statement run after it waits, another process's)
  assert.deepEqual(go(sim, { mode: 'out' }), ['tb/always_3 stopped at tb.v:3 (step), at 10 ns, delta 0', '', 'always_3 (tb.v:3)']);
  assert.deepEqual(sim.log.map(l => l.text), ['n=2']);
  // (Continue: the breakpoint again, at the next rising edge)
  assert.deepEqual(go(sim, { mode: 'continue' })[0], 'tb/always_11 stopped at tb.v:12 (breakpoint), at 15 ns, delta 0');
  // (its breakpoints gone: the run to its end)
  dbg.setBreakpoints([]);
  assert.equal(go(sim, { mode: 'continue' }), null);
  assert.equal(sim.finished, 'finish');
  assert.deepEqual(sim.log.map(l => l.text), ['n=2', 'n=4', 'n=6', 'n=8', 'simulation finished ($finish) at 40 ns']);
});

const VHDL = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end;
architecture a of tb is
  signal clk : std_logic := '0';
  signal q : unsigned(3 downto 0) := (others => '0');
  signal r : unsigned(3 downto 0);
  procedure inc(variable x : inout integer) is
  begin
    x := x + 1;
  end procedure;
begin
  clk <= not clk after 5 ns;
  r <= q + 1;
  process (clk)
    variable cnt : integer := 0;
    variable flag : boolean := false;
  begin
    -- counted at each rising edge
    if rising_edge(clk) then
      inc(cnt);
      flag := not flag;
      q <= q + 1;
    end if;
  end process;
end;
`;

test('#6650 VHDL: a breakpoint on a comment stops at the next statement; variables, a procedure, deltas, Run to Cursor', () => {
  const sim = simOf({ 'src/tb.vhd': VHDL }, 'tb');
  const dbg = simDebugger(sim);
  // (a comment's line: the next statement's, the if's)
  assert.deepEqual(dbg.setBreakpoints([{ file: 'src/tb.vhd', line: 18 }]), { breaks: [{ file: 'src/tb.vhd', line: 19 }], warnings: [] });
  sim.run(1e6);
  // (the process's first run, at time 0)
  assert.deepEqual(where(sim), ['tb/process_14 stopped at src/tb.vhd:19 (breakpoint), at 0 ns, delta 0', 'cnt = 0, flag = false', 'process_14 (src/tb.vhd:19)']);
  assert.deepEqual(go(sim, { mode: 'continue' })[0], 'tb/process_14 stopped at src/tb.vhd:19 (breakpoint), at 5 ns, delta 0');
  assert.deepEqual(go(sim, { mode: 'into' }), ['tb/process_14 stopped at src/tb.vhd:20 (step), at 5 ns, delta 0', 'cnt = 0, flag = false', 'process_14 (src/tb.vhd:20)']);
  assert.deepEqual(go(sim, { mode: 'into' }), ['tb/process_14 stopped at src/tb.vhd:9 (step), at 5 ns, delta 0', 'x = 0', 'inc (src/tb.vhd:9), process_14 (src/tb.vhd:20)']);
  assert.deepEqual(go(sim, { mode: 'over' }), ['tb/process_14 stopped at src/tb.vhd:21 (step), at 5 ns, delta 0', 'cnt = 1, flag = false', 'process_14 (src/tb.vhd:21)']);
  // (the signal's assignment's effect a delta later: r's process)
  assert.deepEqual(go(sim, { mode: 'cursor', line: 13 }), ['tb/assign_13 stopped at src/tb.vhd:13 (Run to Cursor), at 5 ns, delta 1', '', 'assign_13 (src/tb.vhd:13)']);
  assert.deepEqual(simDebugger(sim).resume({ mode: 'cursor', line: 40 }), { error: 'src/tb.vhd: no statement at line 40 or after it' });
  assert.equal(sim.stopped.line, 13);   // (still stopped)
  assert.deepEqual(simDebugger(sim).resume({ mode: 'back' }), { error: 'back: continue, into, over, out, cursor or pause' });
  // (Pause: at the next statement run)
  dbg.setBreakpoints([]);
  assert.deepEqual(go(sim, { mode: 'pause' })[0], 'tb/assign_12 stopped at src/tb.vhd:12 (Pause), at 10 ns, delta 0');
});

test('#6650 the breakpoints\' warnings: no statement at the line or after it, a file not simulated; others\' files left out', () => {
  const sim = simOf({ 'src/tb.vhd': VHDL }, 'tb');
  assert.deepEqual(simDebugger(sim).setBreakpoints([{ file: 'src/tb.vhd', line: 25 }, { file: 'src/other.vhd', line: 3 }, { file: 'src/tb.vhd', line: 22 }, { file: 'firm/main.asm', line: 4 }, { file: 'src/tb.vhd', line: 22 }]),
    { breaks: [{ file: 'src/tb.vhd', line: 22 }], warnings: ['src/tb.vhd:25: no statement at this line or after it, the breakpoint left out', 'src/other.vhd:3: the breakpoint is in no file of the simulation'] });
});

test('#6650 Pause before the first run, and a restart keeps the breakpoints, no step going on', () => {
  const sim = simOf({ 'tb.v': VERILOG }, 'tb');
  simDebugger(sim).pause();
  sim.run(1e6);
  assert.equal(where(sim)[0], 'tb/always_3 stopped at tb.v:3 (Pause), at 0 ns, delta 0');
  simDebugger(sim).setBreakpoints([{ file: 'tb.v', line: 13 }]);
  simDebugger(sim).resume({ mode: 'into' });
  sim.reset();
  assert.equal(simDebugger(sim).mode, null);
  sim.run(1e6);
  assert.equal(where(sim)[0], 'tb/always_11 stopped at tb.v:13 (breakpoint), at 5 ns, delta 0');
});

test('#6650 a function\'s statements are not stops (it runs inside its expression); a value\'s text is bounded', () => {
  const sim = simOf({ 't.v': `module t;
  function [7:0] twice(input [7:0] a);
    begin
      twice = a * 2;
    end
  endfunction
  reg [7:0] y;
  initial begin
    y = twice(3);
    $display("%0d", y);
  end
endmodule
` }, 't');
  assert.deepEqual(simDebugger(sim).setBreakpoints([{ file: 't.v', line: 4 }]).breaks, [{ file: 't.v', line: 9 }]);
  sim.run(1e6);
  assert.equal(where(sim)[0], 't/initial_8 stopped at t.v:9 (breakpoint), at 0 ns, delta 0');
  assert.equal(valueText({ str: 'x'.repeat(300) }), `${'x'.repeat(117)}...`);
  assert.equal(valueText(null), '');
});

// blinky-fpga's sources and test bench (VHDL and Verilog)
function blinky() {
  const dir = path.join(import.meta.dirname, '..', 'examples', 'blinky-fpga');
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const files = Object.fromEntries(pj.files.filter(f => /\.(vhd|v)$/.test(f.path)).map(f => [f.path, fs.readFileSync(path.join(dir, f.path), 'utf8')]));
  return simOf(files, pj.simTop);
}
const record = (sim) => ({ now: sim.now, finished: sim.finished, log: sim.log.map(l => `${l.time} ${l.kind} ${l.text}`), waves: sim.design.signals.filter(s => s.wave).map(s => `${s.name}: ${s.wave.t.map((t, i) => `${t}=${s.wave.v[i]?.v}/${s.wave.v[i]?.x}`).join(',')}`) });

test('#6650 blinky-fpga: a run with stops at its breakpoints (VHDL and Verilog) and steps is the same as one with none', () => {
  const T = 3e6;
  const plain = blinky();
  plain.run(T);
  const sim = blinky(), dbg = simDebugger(sim);
  assert.deepEqual(dbg.setBreakpoints([{ file: 'src/counter.v', line: 25 }, { file: 'src/knight.vhd', line: 31 }, { file: 'sim/tb_top.vhd', line: 33 }]),
    { breaks: [{ file: 'src/counter.v', line: 25 }, { file: 'src/knight.vhd', line: 31 }, { file: 'sim/tb_top.vhd', line: 33 }], warnings: [] });
  const modes = ['into', 'over', 'out', 'continue'], files = new Set();
  let stops = 0;
  for (sim.run(T); sim.stopped; sim.run(T)) {
    files.add(sim.stopped.file);
    dbg.resume({ mode: modes[stops++ % modes.length] });
  }
  assert.ok(stops > 100, `${stops} stops`);
  assert.deepEqual([...files].filter(f => /^(src\/counter\.v|src\/knight\.vhd|sim\/tb_top\.vhd)$/.test(f)).sort(), ['sim/tb_top.vhd', 'src/counter.v', 'src/knight.vhd']);
  assert.deepEqual(record(sim), record(plain));
});

test('#6650 a run recorded, with no design (the System\'s waves): a debugger with no stops, its breakpoints said, no crash', () => {
  // (the System's waves, web/js/system-waves-view.js: a run that has ended, no processes; it threw "procs of undefined")
  const run = { now: 100, started: true, finished: 'recorded', run: () => ({ pending: false }) };
  const dbg = simDebugger(run);
  assert.equal(dbg.lines.size, 0);
  assert.deepEqual(dbg.setBreakpoints([{ file: 'tb.vhd', line: 3 }, { file: 'main.c', line: 1 }]),
    { breaks: [], warnings: ['tb.vhd:3: the breakpoint is in no file of the simulation'] });
  assert.equal(dbg.on, false);
  assert.deepEqual(dbg.resume({ mode: 'cursor', file: 'tb.vhd', line: 3 }), { error: 'tb.vhd: no statement at line 3 or after it' });
  // (a stop's reason read from a table with no prototype, #3560: an unknown one said as it is)
  assert.equal(stopText({ scope: '', process: 'p', file: 'tb.vhd', line: 3, reason: 'constructor', time: 0, delta: 0 }).includes('(constructor)'), true);
});
