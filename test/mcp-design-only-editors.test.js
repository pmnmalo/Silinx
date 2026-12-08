// The MCP server in a project with no device, the editors (#3891, after #3780): a truth table's results (related_view
// results, its editor's results panel) with its HDL notations and its HDL logic, as an FPGA project's (#7892: the HDL
// rule gone).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';

let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-mcp-design-only-editors-');
  fs.mkdirSync(path.join(tmp, 'exchange'));
  process.env.SILINX_MCP_FOLDER = path.join(tmp, 'exchange');
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');

/** A design project with the traffic example's state diagram as its top. */
async function designProject(name) {
  await ok('new_project', { name, design_only: true });
  await ok('write_file', { project: name, path: 'src/traffic.fsm.json', text: FSM });
  await ok('set_top', { project: name, top: 'traffic' });
}

const BOOL = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/lamps.bool.json'), 'utf8');

test('#7892 related_view results in a project with no device: the HDL notations and the HDL logic, as an FPGA project\'s', async () => {
  await designProject('t1');
  await ok('write_file', { project: 't1', path: 'src/lamps.bool.json', text: BOOL });
  assert.match((await ok('related_view', { project: 't1', path: 'src/lamps.bool.json', view: 'results' })).text, /^HDL logic: /m);
  for (const n of ['vhdl', 'verilog']) assert.match((await ok('related_view', { project: 't1', path: 'src/lamps.bool.json', view: 'results', notation: n })).text, /^HDL logic: /m);
  await ok('new_project', { name: 't2' });
  await ok('write_file', { project: 't2', path: 'src/lamps.bool.json', text: BOOL });
  assert.match((await ok('related_view', { project: 't2', path: 'src/lamps.bool.json', view: 'results', notation: 'vhdl' })).text, /^HDL logic: /m);
});
