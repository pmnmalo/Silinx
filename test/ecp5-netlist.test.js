// The examples' post-synthesis netlists on the ECP5 (#2299, the ULX3S's LFE5U-85F, #2302): each example synthesized by the
// ECP5's synthesis (Yosys's synth_ecp5, open-flow-ecp5.js ECP5.synth) with the generics its test bench gives it, its Verilog
// netlist (LUT4, PFUMX, L6MUX21, CCU2C, TRELLIS_FF, TRELLIS_DPR16X4, DP16KD, MULT18X18D) simulated with the ECP5 primitives'
// models (packages/silinx-hdl/src/ecp5-prims.js) in place of its RTL: the test bench passes on it as on the RTL, no warning.
// The examples but micro80 here, micro80's in test/ecp5-netlist-micro80.test.js (#6991: each file within 15 minutes;
// the tests in test/netlist-sim-lib.mjs).
import { ECP5 } from '../packages/silinx-fpga/src/open-flow-ecp5.js';
import { EXAMPLES } from './examples-lib.mjs';
import { netlistTests } from './netlist-sim-lib.mjs';

netlistTests({ name: 'ECP5', backend: ECP5, id: 'ecp5', names: EXAMPLES.filter(n => n !== 'micro80-fpga'),
  cells: ['CCU2C', 'DP16KD', 'L6MUX21', 'LUT4', 'MULT18X18D', 'PFUMX', 'TRELLIS_FF'] });
