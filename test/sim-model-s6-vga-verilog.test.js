// The vga example's test bench passes on its Post-Synthesis Simulation Model synthesized for the Spartan-6 (#720),
// in Verilog, with no warnings: the VHDL model in test/sim-model-s6-vga.test.js, the two files within a test file's
// 15 minutes (#7158).
import { examplePostSynthTests } from './sim-model-lib.mjs';

examplePostSynthTests(['vga-fpga'], { part: 'xc6slx16csg324-3', family: 'spartan6', langs: ['verilog'] });
