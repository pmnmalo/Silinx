// The micro80 example's post-synthesis netlist on the Gowin, the longest, in a file of its own (#6991: test/gowin-netlist.test.js
// the others', each file within a test file's 15 minutes; the tests in test/netlist-sim-lib.mjs).
import { GOWIN } from '../packages/silinx-fpga/src/open-flow-gowin.js';
import { netlistTests } from './netlist-sim-lib.mjs';

netlistTests({ name: 'Gowin', backend: GOWIN, id: 'gowin', names: ['micro80-fpga'],
  cells: ['LUT1', 'LUT2', 'LUT3', 'LUT4', 'MUX2_LUT5', 'MUX2_LUT6', 'MUX2_LUT7', 'MUX2_LUT8', 'ALU', 'DFF', 'DFFE', 'DFFR', 'DFFRE', 'DFFS', 'DFFSE', 'IBUF', 'OBUF', 'VCC', 'GND', 'RAM16SDP4', 'SPX9'], some: true });
