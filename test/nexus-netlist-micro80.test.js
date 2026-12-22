// The micro80 example's post-synthesis netlist on the Lattice Nexus, the longest, in a file of its own (test/nexus-netlist.test.js
// the others'; the tests in test/netlist-sim-lib.mjs).
import { CROSSLINKNX, CERTUSNX } from '../packages/silinx-fpga/src/open-flow-nexus.js';
import { netlistTests } from './netlist-sim-lib.mjs';

netlistTests({ name: 'Nexus', backend: CROSSLINKNX, same: CERTUSNX, id: 'nexus', names: ['micro80-fpga'],
  cells: ['CCU2', 'DPR16X4', 'FD1P3IX', 'FD1P3JX', 'IB', 'INV', 'LUT4', 'OB', 'PDPSC16K', 'VHI', 'VLO', 'WIDEFN9'] });
