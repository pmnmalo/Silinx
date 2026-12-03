// The micro80 example's post-synthesis netlist on the ECP5, the longest, in a file of its own (#6991: test/ecp5-netlist.test.js
// the others', each file within a test file's 15 minutes; the tests in test/netlist-sim-lib.mjs).
import { ECP5 } from '../packages/silinx-fpga/src/open-flow-ecp5.js';
import { netlistTests } from './netlist-sim-lib.mjs';

netlistTests({ name: 'ECP5', backend: ECP5, id: 'ecp5', names: ['micro80-fpga'],
  cells: ['CCU2C', 'DP16KD', 'L6MUX21', 'LUT4', 'PFUMX', 'TRELLIS_DPR16X4', 'TRELLIS_FF'] });
