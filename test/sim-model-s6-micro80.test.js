// The micro80 example's test bench passes on its Post-Synthesis Simulation Model synthesized for the Spartan-6 (#720),
// in VHDL and in Verilog, with no warnings, and the compiled engine runs it as the event-driven simulator does: a file
// of its own, the light8080's program the longest of test/sim-model-s6.test.js's (#7158: each within 15 minutes).
import { examplePostSynthTests } from './sim-model-lib.mjs';

examplePostSynthTests(['micro80-fpga'], { part: 'xc6slx16csg324-3', family: 'spartan6' });
