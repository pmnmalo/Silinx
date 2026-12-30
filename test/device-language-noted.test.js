// A device's language changed as one noted change (#11714, core/device-language.js): the bench's own Undo steps given it (languageChange), a
// source written by hand never touched by the change, its Undo nor its Redo; the MCP's edit_circuit one change, a refusal writing nothing.
// (Each stop: test/module-moves-noted.test.js; the page: test/ui/device-language-undo.test.js.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { languageChange } from '../core/device-language.js';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

const bench = (...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, parts, wires: [] });
const F = { id: 'F1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2' }, U = { id: 'U1', type: 'arduino-uno', x: 40, y: 0, label: 'uno', lang: 'c' };

test('#11714 languageChange: the devices\' languages alone, given to any step of the bench; null when anything else changed', () => {
  const f = languageChange(bench({ ...F, lang: 'vhdl', vhdlStandard: '2008' }, U), bench({ ...F, lang: 'verilog' }, U));
  const step = f(JSON.parse(bench({ ...F, x: 8, lang: 'vhdl', vhdlStandard: '2008' }, { ...U, lang: 'cpp' })));
  assert.deepEqual(step.parts.map((p) => [p.x, p.lang, p.vhdlStandard]), [[8, 'verilog', undefined], [40, 'cpp', undefined]]);
  assert.deepEqual(f(JSON.parse(bench(U))).parts.map((p) => p.lang), ['c'], 'a step before the device was placed');
  assert.equal(languageChange(bench(F), bench(F)), null, 'nothing changed');
  assert.equal(languageChange(bench({ ...F, lang: 'vhdl' }), bench({ ...F, lang: 'verilog', x: 8 })), null, 'moved too');
  assert.equal(languageChange(bench({ ...F, lang: 'vhdl' }), bench({ ...F, lang: 'verilog' }, U)), null, 'another device placed too');
  assert.equal(languageChange('{', bench(F)), null);
});

let env, P, tools;
before(async () => { env = await scratchEnv('lang-noted'); P = await import('../server/projects.js'); tools = mcpTools((await import('../server/mcp.js')).handle); });
after(async () => { await env?.cleanup?.(); });
const files = async (n) => Object.fromEntries(await Promise.all((await P.fileTree(n)).map(async (f) => [f, await P.readFile(n, f)])));

test('#11714 the MCP\'s edit_circuit: a language alone is one noted change, no note left; its hand-written HDL as it was; a refusal writes nothing', async () => {
  await P.createProject({ name: 'L1', template: 'traffic-fpga' });
  const was = await files('L1'), noted = [], real = { ...fs.promises }, dir = path.join(P.projectDir('L1'), '.silinx');
  // (its note put in its place: server/own-files.js; reading it is no note)
  fs.promises.rename = (a, b) => { if (/command\.json$/.test(String(b))) noted.push(b); return real.rename(a, b); };
  let r;
  try { r = await tools.call('edit_circuit', { project: 'L1', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', lang: 'verilog' }] }); } finally { fs.promises.rename = real.rename; }
  assert.ok(!r.isError, r.text);
  assert.equal(noted.length, 1, 'noted');
  const now = await files('L1');
  assert.deepEqual([!!now['basys2/src/traffic.v'], !!now['basys2/src/traffic.vhd'], now['basys2/src/top.vhd'] === was['basys2/src/top.vhd']], [true, false, true]);
  assert.equal((await P.readProject('L1')).preferredLanguage, 'verilog');
  assert.ok(!fs.existsSync(path.join(dir, 'command.json')));
  const bad = await tools.call('edit_circuit', { project: 'L1', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', lang: 'cobol' }] });
  assert.ok(bad.isError);
  assert.deepEqual(await files('L1'), now);
});
