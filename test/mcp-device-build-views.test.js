// Two FPGAs of one type on a bench, each with a module `top` (#11281), through the server and the MCP: each device's build, its
// implemented design (GET /projects/:p/fpga-view?node=), its timing paths, its power report and its C model its own, never the
// other's; its processes timing and power; the refusals. No warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, startApp } from './server-helpers.js';

const tmp = await scratchEnv('silinx-device-views-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: !!r.isError };
};
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, `${name}: ${r.text}`); return r; };
// a counter of `n` flip-flops, `count<n>`, its last one on the LED
const top = (n) => `module top(input clk, output led);\n  reg [${n - 1}:0] count${n} = 0;\n  always @(posedge clk) count${n} <= count${n} + 1'b1;\n  assign led = count${n}[${n - 1}];\nendmodule\n`;
const UCF = 'NET "clk" LOC = "B8";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50 %;\nNET "led" LOC = "M5";\n';

test('#11281 two Basys2, each its own top: the implemented design, the timing, the power and the C model of each its own', { timeout: 600000 }, async () => {
  const name = 'views', app = await startApp();
  after(() => app.close());
  const view = async (node) => { const r = await app.call('GET', `/projects/${name}/fpga-view${node ? `?node=${node}` : ''}`); return r; };
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: ['aa', 'bb'].map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  const BITS = { aa: 4, bb: 9 };
  for (const [node, n] of Object.entries(BITS)) {
    await ok('write_file', { project: name, path: `${node}/constraints/top.ucf`, text: UCF });
    await ok('write_file', { project: name, path: `${node}/top.v`, text: top(n) });
    await ok('set_top', { project: name, node, top: 'top' });
  }
  // before a build: said
  assert.deepEqual((await view('aa')).body, { available: false, reason: 'no-ncd' });
  const none = await ok('timing_paths', { project: name, node: 'aa' });
  assert.equal(none.text, "No timing paths for device aa of 'views': run_process timing with node aa first (the Silinx toolchain's timing analysis).");
  // aa's power (its timing on the way): bb's build still none
  const p = await ok('run_process', { project: name, process: 'power', node: 'aa' });
  assert.deepEqual([p.data.errors, p.data.warnings], [[], []]);
  assert.match(p.text, /^Process "power" of <device aa> completed successfully \(Silinx toolchain\)\.$/m);
  assert.deepEqual((await view('bb')).body, { available: false, reason: 'no-ncd' });
  const t = await ok('run_process', { project: name, process: 'timing', node: 'bb' });
  assert.deepEqual([t.data.errors, t.data.warnings], [[], []]);
  const models = {};
  for (const [node, n] of Object.entries(BITS)) {
    const r = await view(node);
    assert.deepEqual([r.status, r.body.available, r.body.device.part.slice(0, 8)], [200, true, 'xc3s250e'], node);
    models[node] = JSON.stringify(r.body);
    assert.ok(models[node].includes(`count${n}`), 'its own nets');
    assert.ok(fs.existsSync(path.join(P.projectDir(name), `build/nodes/${node}/build/open/fpga-view.json`)), 'kept in its own build');
    const paths = await ok('timing_paths', { project: name, node, count: 20 });
    assert.deepEqual([paths.data.node, paths.data.toolchain, paths.data.registers], [node, 'silinx', [`count${n}`]], node);
    const c = await ok('related_view', { project: name, path: `${node}/top.v`, view: 'c' });
    assert.match(c.text, new RegExp(`\\bcount${n}\\b`), node);
  }
  assert.ok(!models.aa.includes('count9') && !models.bb.includes('count4'), 'never the other\'s');
  assert.ok(!fs.existsSync(path.join(P.projectDir(name), 'build/open')), 'the project\'s own build not touched');
  const w = await ok('get_report', { project: name, node: 'aa', report: 'power' });
  assert.deepEqual([w.data.available, w.data.path], [true, 'build/nodes/aa/build/top.pwr']);
  // (refusals: a device that is no FPGA of the bench; a process a bench's device has not yet)
  const r = await view('zz');
  assert.deepEqual([r.status, r.body.error], [400, "no FPGA 'zz' on the bench of 'views' (aa, bb)"]);
  assert.equal((await call('timing_paths', { project: name, node: 'zz' })).text, "timing_paths: no FPGA 'zz' on the bench of 'views' (aa, bb)");
  assert.equal((await call('run_process', { project: name, process: 'pins', node: 'aa' })).text, 'run_process: node: a device of the bench runs synthesize, implement, bitstream, timing, power or a simulation model (not pins)');
});
