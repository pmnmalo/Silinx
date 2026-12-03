// Every example's test bench passes on the Post-Translate and Post-Map Simulation Models of the example
// (#121), in VHDL and in Verilog, with no warnings; the vga example in a file of its own,
// test/sim-model-vga.test.js, its two frames of gate-level simulation the longest (#566). The others in four files, each
// within a test file's 15 minutes (#6991): gates to pong here, stopwatch and clock in sim-model-examples-stopwatch.test.js,
// isqrt, uart and lock in sim-model-examples-isqrt.test.js, micro80 in sim-model-examples-micro80.test.js.
import { exampleModelTests } from './sim-model-lib.mjs';

exampleModelTests(['gates-fpga', 'breadboard-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga']);
