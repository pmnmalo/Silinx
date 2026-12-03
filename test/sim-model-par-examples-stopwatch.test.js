// The examples stopwatch to lock: their test benches on their Post-Place & Route Simulation Models with their timing (SDF),
// VHDL and Verilog (#122), in a file of their own (#6991: gates to pong in test/sim-model-par-examples.test.js, each file
// within a test file's 15 minutes; vga's and micro80's in their own).
import { test } from 'node:test';
import { exampleTimesim } from './timesim-lib.mjs';

for (const name of ['stopwatch-fpga', 'clock-fpga', 'isqrt-fpga', 'uart-fpga', 'lock-fpga']) {
  test(`example ${name}: its test bench passes on the post-place & route model with its timing (SDF), VHDL and Verilog (#122)`, { timeout: 1800000 }, () => exampleTimesim(name));
}
