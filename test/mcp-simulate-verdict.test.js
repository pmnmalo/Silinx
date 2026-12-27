// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's simulate says whether a test bench's run failed as the regression does (#11306, core/bench-verdict.js): the
// Test Bench Wizard's TEST FAILED and a printed ERROR: … are failures, a count of none is not, and both tools agree.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-mcp-simulate-verdict-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return r.structuredContent;
}

test('#11306 simulate and the regression give a bench the same verdict: TEST FAILED and ERROR: fail it, "0 failed" does not', async () => {
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'g' });
  const says = { tb_bad: 'TEST FAILED: 2 of 4 vector(s) wrong', tb_err: 'ERROR: y is 0', tb_good: 'TEST PASSED: 4 vector(s), 0 failed' };
  const folder = (await ok('project_info', { project: 'g' })).files.map(f => f.path ?? f).find(f => /tb_gates\.vhd$/.test(f)).replace(/[^/]+$/, '');
  for (const [name, text] of Object.entries(says))
    await ok('write_file', { project: 'g', path: `${folder}${name}.v`, text: `module ${name};\n  initial begin\n    #10 $display("${text}");\n    $finish;\n  end\nendmodule\n` });
  const failed = {};
  for (const top of [...Object.keys(says), 'tb_gates']) {
    const r = await ok('simulate', { project: 'g', top, time_ns: 1000 });
    failed[top] = r.failed;
    assert.deepEqual(r.warnings, [], top);
    assert.equal(r.messages.find(m => /^Simulation of </.test(m.text)).severity, r.failed ? 'error' : 'info', top);
  }
  assert.deepEqual(failed, { tb_bad: true, tb_err: true, tb_good: false, tb_gates: false });
  const reg = await ok('regression', { project: 'g' });
  assert.deepEqual(Object.fromEntries(reg.checks.map(c => [c.bench, c.status === 'failed'])), failed);
});
