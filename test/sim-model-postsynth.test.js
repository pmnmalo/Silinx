// The examples stopwatch, isqrt, uart, micro80 and lock: their test benches on the Post-Synthesis Simulation Model of the
// Silinx toolchain (#120), in VHDL and in Verilog, in a file of their own (#6991: the others in test/sim-model.test.js, vga's in
// test/sim-model-synth-vga.test.js, each file within a test file's 15 minutes): test/sim-model-lib.mjs.
import { examplePostSynthTests } from './sim-model-lib.mjs';

examplePostSynthTests(['stopwatch-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga']);
