// The micro80 example's post-synthesis netlist on the GateMate, the longest, in a file of its own (#6991: test/gatemate-netlist.test.js
// the others', each file within a test file's 15 minutes; the tests in test/netlist-sim-lib.mjs).
import { GATEMATE } from '../packages/silinx-fpga/src/open-flow-gatemate.js';
import { netlistTests } from './netlist-sim-lib.mjs';

netlistTests({ name: 'GateMate', backend: GATEMATE, id: 'gatemate', names: ['micro80-fpga'],
  cells: ['CC_ADDF', 'CC_BRAM_20K', 'CC_BUFG', 'CC_DFF', 'CC_IBUF', 'CC_L2T4', 'CC_L2T5', 'CC_LUT1', 'CC_LUT2', 'CC_MX2', 'CC_MX4', 'CC_OBUF'] });
