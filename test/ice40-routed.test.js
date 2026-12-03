// The examples' iCE40 post-place & route models (#2299, the iCEBreaker's iCE40UP5K, #2295): test/lattice-routed-lib.mjs. vga's,
// the longest, in test/ice40-routed-vga.test.js (#6991: each file within a test file's 15 minutes).
import { ICE40 } from '../packages/silinx-fpga/src/open-flow-ice40.js';
import { nextpnrIce40Node } from '../packages/silinx-fpga/src/nextpnr-ice40-node.js';
import { EXAMPLES } from './examples-lib.mjs';
import { routedTests } from './lattice-routed-lib.mjs';

routedTests({ name: 'iCE40', backend: ICE40, spec: { device: 'ice40up5k', pkg: 'sg48', seed: 1 }, nextpnr: () => ({ ice40: nextpnrIce40Node() }),
  library: '<silinx>/ice40.vhd', cells: ['ICESTORM_LC', 'ICESTORM_RAM', 'SB_GB', 'SB_IO'], examples: EXAMPLES.filter(n => n !== 'vga-fpga') });
