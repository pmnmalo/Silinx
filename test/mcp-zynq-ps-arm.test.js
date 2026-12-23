// A Zynq's PS simulated as compiled ARM code through the MCP server (#4690): `psEngine` set by edit_circuit, refused with
// its reason; regs-zynq's program compiled (its ELF clang's, the job's own compiler a stand-in), run by simulate on both
// engines: the same lines on the terminal, no warning; refused before it is compiled and once a source has changed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { rewrite } from './mcp-rewrite-helper.js';
import { compilePs } from './zynq-ps-arm-lib.mjs';

const GCC = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;
let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-ps-arm-'); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': GCC } }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const edit = (set) => call('edit_circuit', { project: 'ra', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', ...set }] });
const part = () => JSON.parse(fs.readFileSync(path.join(P.projectDir('ra'), 'bench.circ.json'), 'utf8')).parts.find((p) => p.id === 'F1');

test('#4690 regs-zynq on both engines: the setting, the refusals, the same counter lines on the terminal, no warning', { timeout: 600000, skip: WIN }, async () => {
  await ok('new_project_from_example', { name: 'ra', example: 'regs-zynq' });
  // (its delay between prints 200 iterations, its period 10 clocks of FCLK0: seconds of the A9 else)
  const src = fs.readFileSync(path.join(ROOT, 'examples/regs-zynq/zybo/ps/main.c'), 'utf8').replace('CNT_PERIOD = 12500000u;', 'CNT_PERIOD = 10u;').replace('i < 20000000u', 'i < 200u');
  await rewrite(ok, { project: 'ra', path: 'zybo/ps/main.c', text: src });
  const c = await ok('simulate', { project: 'ra', time_ns: 9e6 });
  const wrong = await edit({ psEngine: 'x86' });
  assert.equal(wrong.isError, true);
  assert.match(wrong.text, /zybo: its PS's engine is 'arm' \(its compiled program's instructions\), or '' \(its C, interpreted\), not 'x86'/);
  const set = await edit({ psEngine: 'arm' });
  assert.equal(set.isError, false, set.text);
  assert.equal(part().psEngine, 'arm');
  const early = await call('simulate', { project: 'ra', time_ns: 1e6 });
  assert.equal(early.isError, true);
  assert.match(early.text, /zybo: its PS's compiled program is not there yet: Compile PS Program, then run it again/);
  await P.updateProject('ra', (p) => ({ ...p, trusted: true }));   // (as the user would: a compiler of this computer runs)
  await ok('run_process', { project: 'ra', process: 'ps', node: 'zybo' });
  fs.writeFileSync(path.join(P.projectDir('ra'), 'build/nodes/zybo/ps/out/zybo.elf'), await compilePs(src));
  const a = await ok('simulate', { project: 'ra', time_ns: 9e6 });
  assert.deepEqual([a.data.warnings, a.data.errors, c.data.warnings, c.data.errors], [[], [], [], []]);
  const lines = (r) => r.data.terminals.term.split('\r\n').slice(0, -1);
  assert.equal(lines(a)[0], lines(c)[0]);
  const counts = (r) => lines(r).slice(1).map((l) => Number(/^count: (\d+)$/.exec(l)[1]));
  assert.ok(counts(a).length >= 2 && counts(a).length === counts(c).length, a.text);
  // (each count the counter's when it was read: the two engines' instructions take other times, a line's not: 5642 steps
  // of 200 ns for 13 bytes at 115207 baud)
  counts(a).forEach((n, i) => assert.ok(Math.abs(n - counts(c)[i]) <= 60, `${counts(a)} and ${counts(c)}`));
  await rewrite(ok, { project: 'ra', path: 'zybo/ps/main.c', text: `${src}\n` });
  const late = await call('simulate', { project: 'ra', time_ns: 1e6 });
  assert.equal(late.isError, true);
  assert.match(late.text, /its PS's compiled program is out of date \(zybo\/ps\/main\.c changed\)/);
  assert.equal((await edit({ psEngine: '' })).isError, false);
  assert.equal('psEngine' in part(), false);
});
