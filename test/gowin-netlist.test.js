// The examples' post-synthesis netlists on the Gowin (#2299, the Tang Nano 9K's GW1NR-9C, #2303): each example synthesized by
// the Gowin's synthesis (Yosys's synth_gowin, open-flow-gowin.js GOWIN.synth) with the generics its test bench gives it, its
// Verilog netlist (LUT4, DFF*, ALU, MUX2_LUT*, RAM16SDP4, DPX9B, SPX9, MULT18X18 …) simulated with the Gowin primitives'
// models (packages/silinx-hdl/src/gowin-prims.js) in place of its RTL: the test bench passes on it as on the RTL, no warning.
// The examples but micro80 here, micro80's in test/gowin-netlist-micro80.test.js (#6991: each file within 15 minutes;
// the tests in test/netlist-sim-lib.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOWIN } from '../packages/silinx-fpga/src/open-flow-gowin.js';
import { EXAMPLES } from './examples-lib.mjs';
import { run, netlistTests } from './netlist-sim-lib.mjs';

// (#4363) a test bench's failed assert … severity error, whose text says no ERROR, then its "Simulation finished OK": marked an
// error, which the examples' check below refuses
test('the harness: an assert … severity error marked ERROR, in VHDL and in Verilog', () => {
  const vhdl = { path: 'tb.vhd', lang: 'vhdl', text: 'entity tb is end;\narchitecture a of tb is\nbegin\n  process begin\n    wait for 10 ns;\n'
    + '    assert false report "knight rider did not reach the MSB" severity error;\n    report "Simulation finished OK";\n    wait;\n  end process;\nend;\n' };
  assert.deepEqual(run([vhdl], 'tb', 1e6).filter((l) => /knight|finished/.test(l)), ['ERROR: knight rider did not reach the MSB', 'Simulation finished OK']);
  const vlog = { path: 'tb.v', lang: 'verilog', text: 'module tb;\n  initial begin\n    #10;\n    $error("knight rider did not reach the MSB");\n'
    + '    $display("Simulation finished OK");\n  end\nendmodule\n' };
  assert.deepEqual(run([vlog], 'tb', 1e6).filter((l) => /knight|finished/.test(l)), ['ERROR: knight rider did not reach the MSB', 'Simulation finished OK']);
});

netlistTests({ name: 'Gowin', backend: GOWIN, id: 'gowin', names: EXAMPLES.filter(n => n !== 'micro80-fpga'),
  cells: ['LUT1', 'LUT2', 'LUT3', 'LUT4', 'MUX2_LUT5', 'MUX2_LUT6', 'MUX2_LUT7', 'MUX2_LUT8', 'ALU', 'DFF', 'DFFE', 'DFFR', 'DFFRE', 'DFFS', 'DFFSE', 'IBUF', 'OBUF', 'VCC', 'GND', 'DPX9B', 'MULT18X18'], some: true });
