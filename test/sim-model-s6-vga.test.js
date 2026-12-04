// The vga example's test bench passes on its Post-Synthesis Simulation Model synthesized for the Spartan-6 (#720),
// in VHDL, with no warnings: a file of its own, its frames of gate-level simulation the longest (#566); the Verilog
// model in test/sim-model-s6-vga-verilog.test.js, the two files within a test file's 15 minutes (#7158).
import { examplePostSynthTests } from './sim-model-lib.mjs';

examplePostSynthTests(['vga-fpga'], { part: 'xc6slx16csg324-3', family: 'spartan6', langs: ['vhdl'] });
