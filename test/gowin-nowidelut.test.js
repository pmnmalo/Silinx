// The Gowin's synthesis with no wide-LUT multiplexers (#9541): on each family's device a wide multiplexer is made of LUT4s, no
// MUX2_LUT5 to LUT8, and still selects the right bit: its netlist simulated against the array it reads, every address, by SAT.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runYosys } from '@yowasp/yosys';
import { GOWIN } from '../packages/silinx-fpga/src/open-flow-gowin.js';

const MUX = 'module top(input [4:0] s, input [31:0] d, output q); assign q = d[s]; endmodule\n';
const run = (args, files) => runYosys(args, files, quiet);
const quiet = { stdout: null, stderr: null, fetchProgress: () => {} };

for (const device of ['gw1nr-9c', 'gw2ar-18c', 'gw1nz-1', 'gw5a-25a']) {
  test(`${device}: a 32-to-1 multiplexer in LUT4s alone, equivalent to the source`, { timeout: 120000 }, async () => {
    const r = await GOWIN.synth({ text: MUX, top: 'top' }, { device, run });
    const netlist = r.files['top.json'], json = JSON.parse(netlist);
    const types = Object.values(json.modules.top.cells).map(c => c.type);
    assert.deepEqual(types.filter(t => /MUX2/.test(t)), []);
    assert.ok(types.filter(t => /^LUT[1-4]$/.test(t)).length >= 11, types.join(' '));
    // (on Yosys's own models of the LUTs and buffers, for every input)
    const out = await runYosys(['-q', '-p', 'read_json n.json; read_verilog -lib +/gowin/cells_sim.v; read_verilog -overwrite +/gowin/cells_sim.v; hierarchy -top top; proc; flatten; opt_clean; rename top gate; '
      + 'design -stash g; read_verilog m.v; proc; rename top gold; design -copy-from g -as gate gate; miter -equiv -flatten -make_outputs gold gate miter; hierarchy -top miter; '
      + 'tee -q -o sat.txt sat -verify -prove trigger 0 miter'], { 'n.json': netlist, 'm.v': MUX }, quiet);
    assert.match(String(out['sat.txt']), /SUCCESS!/);
  });
}
