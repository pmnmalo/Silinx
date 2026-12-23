// #10120 The MCP's verify stopped at its time limit (#3261), a Yosys that stands in for the real one: it writes its lines and never ends
// but when it is stopped, so the cycles checked by then are its log's, whatever the machine's speed. Some: a warning with how
// many; none: an error with its own words; its result's data the same. The real Yosys stopped: test/mcp-verify.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { timeoutSaid } from './verify-timeout-said.js';

globalThis.standInYosys = (args, files, onLine, _p, { signal } = {}) => new Promise((resolve, reject) => {
  standIn.runs++;
  standIn.log.forEach(onLine);
  signal.addEventListener('abort', () => { standIn.stopped++; reject(new Error('Yosys was stopped')); });
});
const standIn = { log: [], runs: 0, stopped: 0 };
registerHooks({ resolve: (s, c, next) => (s === '../packages/silinx-fpga/src/node.js' && /\/server\/mcp-verify\.js$/.test(c.parentURL ?? '')
  ? { url: 'data:text/javascript,export const yosysNode = globalThis.standInYosys;', shortCircuit: true } : next(s, c)) });
const { handle } = await import('../server/mcp.js');
let tmp, id = 0;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-mcp-verify-limit-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ok = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: unlabelled(r.structuredContent) };
};

test('#10120 verify\'s time_limit: some cycles checked by then, a warning with how many; none, an error with its own words', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'b' });
  const log = ['** Trying induction with length 1 **', '[base case 1] Solving problem with 10 variables and 20 clauses..', '[induction step 1] Solving problem with 30 variables and 40 clauses..',
    'Induction step failed. Incrementing number of time steps.', '** Trying induction with length 2 **', '[base case 2] Solving problem with 50 variables and 60 clauses..',
    '[induction step 2] Solving problem with 70 variables and 80 clauses..'];
  for (const [lines, k] of [[log, 2], [log.slice(0, 2), 0], [[], 0]]) {
    Object.assign(standIn, { log: lines, runs: 0, stopped: 0 });
    const r = await ok('verify', { project: 'b', module: 'speed_ctrl', property: 'reach', state: 'WAIT_RELEASE', depth: 200, time_limit: 0.2 });
    assert.deepEqual([standIn.runs, standIn.stopped], [1, 1], 'the one run, stopped');
    assert.deepEqual([r.data.status, r.data.holds, r.data.timeLimit, r.data.checked, r.data.errors, r.data.warnings], ['timeout', false, 0.2, k, [], []]);
    assert.deepEqual(r.text.split('\n').slice(2), timeoutSaid('Verify Property', 0.2, k, '\'speed_ctrl\' does not reach state WAIT_RELEASE'));
  }
});
