// A Zynq device with its PS's GPIO lines over EMIO (#9245) built by the Silinx toolchain, in VHDL and in Verilog, its top Silinx's (core/zynq-pl-build.js), written in its build folder, its
// lines' pins in the constraints file's copy there and not in the project's; no error, no warning; its bitstream up to
// date in the build plan, out of date once a line moves. A line on its module's pin refuses the build.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-zynq-ps-emio-build-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { readBuildPlan } = await import('../server/bench-plan.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const EMIO = { 0: 'led6_rgb[0]', 1: 'sw[3]', 33: 'je[0]' };
const VERILOG = `module leds (input wire clk, input wire [2:0] sw, output wire [3:0] led);
  reg [26:0] count = 27'd0;
  always @(posedge clk) count <= count + 27'd1;
  assign led = {count[26], sw};
endmodule
`;
const edit = (name, op) => ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', ...op }] });

for (const lang of ['vhdl', 'verilog']) {
  test(`#9245 a Zynq device with its EMIO lines implemented in ${lang === 'vhdl' ? 'VHDL' : 'Verilog'}: no error, no warning; its lines in the build's constraints alone; its bitstream the plan's`, { timeout: 900000 }, async () => {
    const name = `b_${lang}`, dir = () => P.projectDir(name);
    await ok('new_project_from_example', { example: 'uart-zynq', name });
    if (lang === 'verilog') {
      await ok('delete_file', { project: name, path: 'zybo/leds.vhd' });
      await P.writeFile(name, 'zybo/leds.v', VERILOG);
      // (written on the bench: edit_circuit refuses it with a PS program, #9670)
      const bench = JSON.parse(await P.readFile(name, 'bench.circ.json')), p = bench.parts.find((x) => x.id === 'F1');
      p.lang = 'verilog';
      delete p.vhdlStandard;
      await P.writeFile(name, 'bench.circ.json', JSON.stringify(bench, null, 1));
    }
    await edit(name, { psEmio: EMIO });
    const xdc = fs.readFileSync(path.join(dir(), 'zybo/leds.xdc'), 'utf8');
    const r = await call('run_process', { project: name, process: 'bitstream', node: 'zybo' });
    assert.equal(r.isError, false, r.text);
    assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
    const file = `zybo/leds_zynq.${lang === 'vhdl' ? 'vhd' : 'v'}`, at = (f) => path.join(dir(), 'build/nodes/zybo', f);
    assert.ok(r.text.includes(`zybo: its PL's top leds_zynq (${file}), written by Silinx: the PS7, its GPIO's EMIO 0 on led6_rgb[0], 1 on sw[3], 33 on je[0], and leds.`), r.text);
    assert.match(fs.readFileSync(at(file), 'utf8'), /emio_33/);
    assert.equal(fs.existsSync(path.join(dir(), file)), false, 'not written into the project');
    assert.equal(fs.readFileSync(path.join(dir(), 'zybo/leds.xdc'), 'utf8'), xdc, 'the project\'s constraints as they were');
    assert.deepEqual(fs.readFileSync(at('zybo/leds.xdc'), 'utf8').slice(xdc.length).split('\n').filter((l) => /emio/.test(l)), [
      'set_property -dict { PACKAGE_PIN V16 IOSTANDARD LVCMOS33 } [get_ports {emio_0}]', 'set_property -dict { PACKAGE_PIN T16 IOSTANDARD LVCMOS33 } [get_ports {emio_1}]',
      'set_property -dict { PACKAGE_PIN V12 IOSTANDARD LVCMOS33 } [get_ports {emio_33}]']);
    const entry = async () => { const n = (await readBuildPlan(name)).nodes.find((x) => x.id === 'zybo'); return [n.image, n.state, n.reason ?? null]; };
    assert.ok(fs.existsSync(at('build/leds_zynq.bit')), 'its bitstream');
    assert.deepEqual((await entry()).slice(0, 2), ['build/nodes/zybo/build/leds_zynq.bit', 'up to date']);
    await edit(name, { psEmio: { 1: 'btn[0]' } });
    assert.deepEqual(await entry(), ['build/nodes/zybo/build/leds_zynq.bit', 'out of date', "its PS's EMIO lines changed since its last build"]);
  });
}

test('#9245 a line on a pin of its module\'s: the build refused, the port said', async () => {
  await ok('new_project_from_example', { example: 'uart-zynq', name: 'bad' });
  await edit('bad', { psEmio: { 0: 'led[0]' } });
  const r = await call('run_process', { project: 'bad', process: 'implement', node: 'zybo' });
  assert.equal(r.isError, true);
  assert.match(r.text, /zybo: the PS's EMIO line 0 is on led\[0\] \(pin M14\), where its module's port led<0> is/);
});
