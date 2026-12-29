// The device the MCP's tools are asked about by its name (#11290, server/mcp-node.js): each takes it whether the device is alone
// on its bench or beside others, and refuses a name that no device of the bench has, with the devices there are.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { clipMiddle } from '../server/mcp-util.js';
import { processText } from '../server/mcp-processes.js';

const tmp = await scratchEnv('silinx-mcp-node-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { call, ok } = mcpTools(handle);
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text.split('\n')[0], `${name}: ${message}`); };
const TOP = 'module top(input clk, output led);\n  reg [3:0] count = 0;\n  always @(posedge clk) count <= count + 1\'b1;\n  assign led = count[3];\nendmodule\n';
const UCF = 'NET "clk" LOC = "B8";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 50 %;\nNET "led" LOC = "M5";\n';

test('#11290 a long result cut in its middle, its end kept: a build of many devices says how many failed, and which', () => {
  assert.equal(clipMiddle('abc', 10), 'abc');
  assert.equal(clipMiddle('abcdefghij', 10), 'abcdefghij');
  assert.equal(clipMiddle('abcdefghijkl', 10), 'abcde\n… (2 more characters) …\nhijkl');
  const lines = [...Array(400).keys()].map((k) => `d${k}: ${'x'.repeat(80)}`);
  const last = 'Build: 19 device(s) built, 1 failed: d7';
  const text = processText({ errors: [], warnings: [], lines: [...lines, last], head: 'Process "build" of <System> failed (1 error(s), 0 warning(s)).', logLines: 1000 });
  assert.ok(text.length < 20100 && text.startsWith('d0: '));
  assert.deepEqual(text.split('\n').slice(-2), [last, 'Process "build" of <System> failed (1 error(s), 0 warning(s)).']);
});

test('#11290 an FPGA alone on its bench by its name: every tool takes it as with none, and refuses another', { timeout: 600000 }, async () => {
  const project = 'alone', node = 'basys2';
  await ok('new_project', { name: project, board: 'basys2' });
  await ok('write_file', { project, path: 'basys2/src/top.v', text: TOP });
  await ok('write_file', { project, path: 'basys2/constraints/top.ucf', text: UCF });
  const same = async (tool, args = {}) => {
    const [a, b] = [await ok(tool, { project, ...args }), await ok(tool, { project, ...args, node })];
    // (but each call's own nonce)
    const plain = (r) => { const { untrusted, ...data } = r.data; return [r.text.replace(/^\[End of untrusted.*$/m, ''), data]; };
    assert.deepEqual(plain(b), plain(a), tool);
    return b;
  };
  assert.equal((await ok('set_top', { project, node, top: 'top' })).data.top, 'top');
  const run = await ok('run_process', { project, process: 'bitstream', node });
  assert.deepEqual([run.data.errors, run.data.warnings], [[], []]);
  assert.match(run.text, /^Process "bitstream" of <top> completed successfully \(Silinx toolchain\)\.$/m);
  assert.match((await same('bitstream_info')).text, /^Bitstream (build\/)?top\.bit: design top/);
  assert.equal((await ok('run_process', { project, process: 'timing', node })).data.ok, true);
  await same('get_report');
  await same('get_report', { report: 'timing' });
  assert.equal((await same('timing_paths')).data.registers.join(), 'count');
  await same('toolchain_info');
  assert.deepEqual((await same('check_syntax')).data.warnings, []);
  await same('set_process_properties', { optimization: 'area' });
  // a name of no device: refused by each, the same way
  assert.equal((await ok('get_report', { project, node: 'BASYS2' })).text, (await ok('get_report', { project, node })).text);   // (its case aside)
  const zz = "node: no device 'zz' on the bench (basys2)";
  for (const [tool, args] of [['run_process', { process: 'synthesize' }], ['get_report', {}], ['timing_paths', {}], ['bitstream_info', {}], ['toolchain_info', {}], ['check_syntax', {}], ['simulate', { top: 'top' }],
    ['set_top', { top: 'top' }], ['unset_top', {}], ['constraints_wizard', {}], ['set_process_properties', { optimization: 'fast' }]]) await fails(tool, { project, node: 'zz', ...args }, zz);
  // (build: a plan of several devices; the one alone has its bitstream)
  for (const n of [undefined, '*', node]) await fails('run_process', { project, process: 'build', ...(n ? { node: n } : {}) }, "build: basys2 is alone on the bench of 'alone': run_process bitstream builds it");
  assert.equal((await ok('unset_top', { project, node })).data.top, null);
});

test('#11290 two FPGAs: each its bitstream, its toolchain, its pins, by its name; none named, asked whose; a property by the devices there are', { timeout: 600000 }, async () => {
  const project = 'two';
  await ok('new_project', { name: project, start: 'multi' });
  await ok('edit_circuit', { project, path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0], label: 'aa' }, { op: 'add', type: 'fpga-basys3', at: [400, 0], label: 'bb' }] });
  await ok('write_file', { project, path: 'aa/src/top.v', text: TOP });
  await ok('write_file', { project, path: 'aa/constraints/top.ucf', text: UCF });
  await fails('bitstream_info', { project }, 'node: the bench has several devices (aa, bb): say which');
  assert.equal((await ok('bitstream_info', { project, node: 'aa' })).text, 'No bitstream: no top module.');
  await ok('set_top', { project, node: 'aa', top: 'top' });
  assert.match((await ok('bitstream_info', { project, node: 'aa' })).text, /^No bitstream yet .*: run_process bitstream with node aa first\.$/);
  const run = await ok('run_process', { project, process: 'bitstream', node: 'aa' });
  assert.deepEqual([run.data.errors, run.data.warnings], [[], []]);
  const b = await ok('bitstream_info', { project, node: 'aa' });
  assert.deepEqual([b.data.node, b.data.available, b.data.design, b.data.warning], ['aa', true, 'top.ncd', null]);
  assert.match(b.data.part, /^3s\d+ecp132$/);
  assert.match((await ok('toolchain_info', { project, node: 'aa' })).text, /two: aa \(xc3s\d+e\): toolchain (the )?Silinx/);
  assert.match((await ok('toolchain_info', { project, node: 'bb' })).text, /two: bb \(xc7a35t\): toolchain /);
  await fails('toolchain_info', { node: 'aa' }, "node: a device of a project's bench: give project");
  // (the family's property: one device of the bench has it; asked for one that has not, said; no Spartan-6 there)
  assert.equal((await ok('set_process_properties', { project, xc7_seeds: 3 })).data.xc7Seeds, 3);
  assert.equal((await ok('set_process_properties', { project, xc7_seeds: 1, node: 'bb' })).data.xc7Seeds, 1);
  const aa = await call('set_process_properties', { project, xc7_seeds: 3, node: 'aa' });
  assert.match(aa.text, /^set_process_properties: xc7_seeds: the project's device \(xc3s\d+ecp132-\d\) is not a 7-series$/);
  const s6 = await call('set_process_properties', { project, s6_map: 'silinx' });
  assert.match(s6.text, /^set_process_properties: s6_map: none of the bench's devices \(xc3s\d+ecp132-\d, xc7a35t[a-z0-9]+-\d\) is a Spartan-6$/);
  await fails('set_process_properties', { project, cable: '', node: 'aa' }, 'node: with optimization, startup_clock, s6_map or xc7_seeds');
  // (the deprecated wizard's node, as pin_planning's)
  const w = await ok('constraints_wizard', { project, node: 'aa' });
  assert.match(w.text, /aa\/constraints\/top\.ucf[\s\S]*WARNING: constraints_wizard is deprecated/);
  await fails('constraints_wizard', { project, node: 'aa', name: 'x' }, "node: give no module, name or location with it (its own top, its own constraints file). constraints_wizard is deprecated (#5877): pin_planning edits the project's constraints file.");
  assert.deepEqual((await ok('check_syntax', { project, node: 'aa', top: 'top' })).data.warnings, []);
  await fails('check_syntax', { project, node: 'zz', top: 'top' }, "node: no device 'zz' on the bench (aa, bb)");
  await fails('run_process', { project, process: 'bitstream', node: 'zz' }, "node: no device 'zz' on the bench (aa, bb)");
});
