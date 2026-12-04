// The examples isqrt and lock: their test benches on their Post-Place & Route Simulation Models with their timing (SDF),
// VHDL and Verilog (#122), split from test/sim-model-par-examples-stopwatch.test.js (#7158: each file within a test file's
// 15 minutes).
import { test } from 'node:test';
import { exampleTimesim } from './timesim-lib.mjs';

for (const name of ['isqrt-fpga', 'lock-fpga']) {
  test(`example ${name}: its test bench passes on the post-place & route model with its timing (SDF), VHDL and Verilog (#122)`, { timeout: 1800000 }, () => exampleTimesim(name));
}
