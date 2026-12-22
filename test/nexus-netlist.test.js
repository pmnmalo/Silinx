// The examples' post-synthesis netlists on the Lattice Nexus (#9212: the CrossLink-NX Evaluation Board's LIFCL-40, the Certus-NX
// Versa's LFD2NX-40): each example synthesized by the family's synthesis (Yosys's synth_lattice, open-flow-nexus.js CROSSLINKNX.synth,
// CERTUSNX.synth) with the generics its test bench gives it, its Verilog netlist (LUT4, WIDEFN9, CCU2, FD1P3IX, DP16K…) simulated
// with the Nexus primitives' models (packages/silinx-hdl/src/nexus-prims.js, nexus-bram.js, nexus-dsp.js) in place of its RTL: the
// test bench, in VHDL or in Verilog, passes on it as on the RTL, no warning; the Certus-NX's netlist is the CrossLink-NX's, the
// same text, so it is simulated once. The examples but micro80 here, micro80's in test/nexus-netlist-micro80.test.js (the tests
// in test/netlist-sim-lib.mjs).
import { CROSSLINKNX, CERTUSNX } from '../packages/silinx-fpga/src/open-flow-nexus.js';
import { EXAMPLES } from './examples-lib.mjs';
import { netlistTests } from './netlist-sim-lib.mjs';

netlistTests({ name: 'Nexus', backend: CROSSLINKNX, same: CERTUSNX, id: 'nexus', names: EXAMPLES.filter(n => n !== 'micro80-fpga'),
  cells: ['CCU2', 'FD1P3IX', 'FD1P3JX', 'IB', 'INV', 'LUT4', 'MULT18X18', 'OB', 'PDPSC16K', 'VHI', 'VLO', 'WIDEFN9'] });
