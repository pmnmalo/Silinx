// Every example's test bench passes on its Post-Synthesis Simulation Model synthesized for the Spartan-6 (#720: the
// XC6SLX16 of the Nexys3; its netlist of LUT6, CARRY4, MUXF7 / MUXF8, DSP48A1, RAMB8BWER…), in VHDL and in Verilog,
// with no warnings, and the Board Emulator's compiled engine runs the model as the event-driven simulator does; the
// vga example in files of its own, test/sim-model-s6-vga.test.js and its Verilog's (#566), micro80's in
// test/sim-model-s6-micro80.test.js (#7158: each file within a test file's 15 minutes).
import { S6_EXAMPLES as EXAMPLES } from './examples-lib.mjs';
import { examplePostSynthTests } from './sim-model-lib.mjs';

examplePostSynthTests(EXAMPLES.filter(name => name !== 'vga-fpga' && name !== 'micro80-fpga'), { part: 'xc6slx16csg324-3', family: 'spartan6' });
