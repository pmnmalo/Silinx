// The examples' post-synthesis netlists on the GateMate (#2431, #2299, the evaluation board's CCGM1A1): each example synthesized by
// the GateMate's synthesis (Yosys's synth_gatemate, open-flow-gatemate.js GATEMATE.synth) with the generics its test bench gives it, its
// Verilog netlist (CC_LUT1/2, CC_L2T4/5, CC_MX2/4, CC_ADDF, CC_DFF, CC_BRAM_20K, CC_MULT…) simulated with the GateMate primitives'
// models (packages/silinx-hdl/src/gatemate-prims.js, gatemate-bram.js) in place of its RTL: the test bench passes on it as on the RTL, no warning.
// The examples but micro80 here, micro80's in test/gatemate-netlist-micro80.test.js (#6991: each file within 15 minutes;
// the tests in test/netlist-sim-lib.mjs).
import { GATEMATE } from '../packages/silinx-fpga/src/open-flow-gatemate.js';
import { EXAMPLES } from './examples-lib.mjs';
import { netlistTests } from './netlist-sim-lib.mjs';

netlistTests({ name: 'GateMate', backend: GATEMATE, id: 'gatemate', names: EXAMPLES.filter(n => n !== 'micro80-fpga'),
  cells: ['CC_ADDF', 'CC_BRAM_20K', 'CC_BUFG', 'CC_DFF', 'CC_IBUF', 'CC_L2T4', 'CC_L2T5', 'CC_LUT1', 'CC_LUT2', 'CC_MULT', 'CC_MX2', 'CC_MX4', 'CC_OBUF'] });
