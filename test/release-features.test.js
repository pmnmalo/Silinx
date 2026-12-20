// A release carries every feature (#9159, the maintainer's decision: "Silinx always supports everything that exists"): no
// build's channel, no switch holding a feature back in a release (#5202's, removed). A build that is a release (the release's tag checked out, as its CI and the release workflow run it)
// offers what the development build does: the processor boards and their examples, the Multi-device start and the bench
// examples, a second device and the instruments on the bench, the bench checked and tried.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratchEnv, startApp } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { createRefusal, startRefusal, SYSTEM_EXAMPLES } from '../core/project-start.js';
import { EXAMPLE_ORDER, CIRCUIT_ORDER, SIM_ORDER, PROCESSOR_ORDER } from '../core/examples.js';
import { partsList } from '../core/circuit-parts.js';
import { addPart } from '../core/circuit-edit.js';
import { partRefusal } from '../core/mode-parts.js';
import { newCircuit } from '../core/circuit.js';

const ROOT = path.join(import.meta.dirname, '..');
const ALL = [...EXAMPLE_ORDER, ...CIRCUIT_ORDER, ...SIM_ORDER, ...PROCESSOR_ORDER, ...SYSTEM_EXAMPLES];
let tmp, app;
// (a release's environment: its tag's ref, as the release workflow's; no SILINX_CHANNEL read any more)
const was = process.env.GITHUB_REF;
before(async () => { process.env.GITHUB_REF = 'refs/tags/v16.0.1'; tmp = await scratchEnv('silinx-release-features-'); app = await startApp(); });
after(async () => {
  if (was === undefined) delete process.env.GITHUB_REF; else process.env.GITHUB_REF = was;
  await app?.close(); fs.rmSync(tmp, { recursive: true, force: true });
});
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}

test('#9159 no build\'s channel nor release switch left in the code: core/build-channel.js, SYSTEMS_IN_RELEASE, systemsOn, SILINX_CHANNEL', () => {
  for (const f of ['core/build-channel.js', 'server/build-channel.js', 'web/build-channel.js']) assert.equal(fs.existsSync(path.join(ROOT, f)), false, f);
  const files = execFileSync('git', ['ls-files', 'core', 'web', 'server', 'scripts', 'bin'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => /\.(m?js|html)$/.test(f));
  const found = files.filter((f) => fs.existsSync(path.join(ROOT, f)) && /SYSTEMS_IN_RELEASE|systemsOn|SILINX_CHANNEL|buildChannel|build-channel\.js/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.deepEqual(found, []);
});

test('#9159 the core in a release: every start and example, the boards and the instruments listed and placed, a second device', () => {
  assert.deepEqual(['circuit', 'single', 'multi'].map(startRefusal), [null, null, null]);
  assert.deepEqual([createRefusal('multi'), createRefusal('multi', 'uart-avr'), createRefusal(null, 'blinky-pic24'), createRefusal(null, 'uart-avr')], [null, null, null, null]);
  const kinds = new Set(partsList().map((p) => p.kind));
  assert.deepEqual([kinds.has('board'), kinds.has('node')], [true, true]);
  const m = newCircuit('bench');
  assert.equal(addPart(m, { type: 'terminal', at: [0, 30] }).id, 'T1');
  const uno = { id: 'A1', type: 'arduino-uno', x: 0, y: 0 };
  assert.deepEqual(['fpga-basys2', 'terminal', 'mqtt-broker'].map((t) => partRefusal(t, { parts: [uno] }, 'bench.circ.json')), [null, null, null]);
});

test('#9159 the local server in a release: every example, a multi-device project and a processor board\'s made', async () => {
  assert.deepEqual((await app.call('GET', '/templates')).body, ALL);
  assert.equal((await app.call('GET', '/build-channel.js')).status, 404);
  for (const body of [{ name: 'Rm', start: 'multi' }, { name: 'Ru', template: 'uart-avr' }, { name: 'Rp', template: 'blinky-pic24' }]) {
    const r = await app.call('POST', '/projects', body);
    assert.equal(r.status, 200, `${JSON.stringify(body)}: ${JSON.stringify(r.body)}`);
  }
});

test('#9159 the MCP server in a release: every example listed, a processor board\'s project, a second device and an instrument placed, the bench checked and tried', async () => {
  assert.deepEqual((await call('list_examples')).data.examples.map((e) => e.name), ALL);
  const made = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); };
  await made('new_project_from_example', { name: 'mp', example: 'blinky-pic24' });
  await made('new_project', { name: 'mm', start: 'multi' });
  await made('new_project', { name: 'mc', start: 'circuit' });
  for (const [type, x] of [['arduino-uno', 0], ['fpga-basys2', 120], ['terminal', 240]]) {
    const r = await call('edit_circuit', { project: 'mc', path: 'bench.circ.json', operations: [{ op: 'add', type, at: [x, 30] }] });
    assert.equal(r.isError, false, `${type}: ${r.text}`);
  }
  await made('new_project_from_example', { name: 'mu', example: 'uart-avr' });
  const c = await call('check_drawing', { project: 'mu', file: 'bench.circ.json' });
  assert.equal(c.isError, false, c.text);
  const t = await call('try_it', { project: 'mu', bench: 'bench.circ.json', time_ns: 1e6 });
  assert.equal(t.isError, false, t.text);
});
