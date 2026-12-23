// UI: a circuit of the library's chips the first thing opened after a reload (#10009): its Verilog needs the VHDL to Verilog
// translator, loaded on first use. The project opened from a cold page has the circuit's module, no message; the page of a
// project with no circuit does not load it.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { msiBench } from '../circuit-helpers.mjs';
import { PARTS } from '../../core/circuit-parts.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const loaded = (page) => page.eval(() => !!globalThis[Symbol.for('silinx.translator')]);
const drawn = (page) => page.eval(async () => {
  const { designState: d } = await import('/js/state-design.js');
  return { modules: d.modules.map((m) => m.name), failed: d.failedDrawings, text: d.sources.map((s) => s.text).join('\n') };
});

uiTest('#10009 a circuit with library chips the first thing opened after a reload; a project with none loads no translator', () => env, async (page) => {
  assert.ok(PARTS['7442'].core?.vhdl && !PARTS['7442'].core.verilog);   // (a chip that is translated)
  const model = { ...msiBench('7442'), name: 'one_chip', lang: 'verilog' };
  await makeProject(env, { name: 'LazyNone', board: 'basys2', preferredLanguage: 'verilog', top: 'plain', files: { 'src/plain.v': 'module plain(input a, output y);\n  assign y = a;\nendmodule\n' } });
  await makeProject(env, { name: 'LazyCirc', board: 'basys2', preferredLanguage: 'verilog', top: 'one_chip', files: { 'src/one_chip.circ.json': JSON.stringify(model, null, 2) } });
  await page.reload();
  await page.booted();
  await page.openProject('LazyNone');
  await page.waitFor(() => window.Silinx.project?.name === 'LazyNone', [], { what: 'the project with no circuit open' });
  assert.deepEqual([(await drawn(page)).modules, await loaded(page)], [['plain'], false]);
  await page.reload();
  await page.booted();
  await page.openProject('LazyCirc');
  await page.waitFor(() => window.Silinx.project?.name === 'LazyCirc', [], { what: 'the project open' });
  const d = await drawn(page);
  assert.deepEqual([d.modules, d.failed], [['one_chip'], []]);
  assert.match(d.text, /module one_chip_sn74ls42_core\b/);
  assert.equal(await loaded(page), true);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR|not loaded/);
}, { timeout: 120000 });
