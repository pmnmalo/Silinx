// UI: a truth table of more than 2^21 values opened in its editor, to be corrected (#11424), its columns not filled (#11803): the
// rows its file gives drawn, the others 0; a cell clicked changes that row alone; its Outputs box, one name less: the table within
// the limit, whole and saved.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newTable, validateTable } from '../../core/logic.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const T = '.doc:not([hidden]) .tt-editor', F = 'xc3s250e/src/big.bool.json';

uiTest('#11803 a truth table of too many values in its editor: its rows as given, the others 0, a cell changed, then corrected', () => env, async (page) => {
  const names = (c, n) => Array.from({ length: n }, (_, i) => `${c}${i}`);
  await makeProject(env, { name: 'TooLarge', files: { [F]: JSON.stringify({ ...newTable('big', ['a'], ['f']), inputs: names('a', 16), outputs: names('o', 33), table: { o0: '1-0' }, form: 'sop' }) } });
  const file = path.join(env.server.workspace, 'TooLarge', F);
  await page.openProject('TooLarge');
  await page.eval((f) => window.SilinxApp.openTt(f), F);
  await page.waitFor((t) => document.querySelectorAll(`${t} .tt-cell[data-out=o32]`).length > 4, [T], { what: 'its rows drawn' });
  const cells = (o) => page.eval((t, x) => [...document.querySelectorAll(`${t} .tt-cell[data-out=${x}]`)].slice(0, 6).map((c) => c.textContent).join(''), T, o);
  const kept = () => page.eval(() => { const t = window.Silinx.active.ttEditor.getModel().table; return ['o0', 'o1', 'o2'].map((o) => [t[o].length, t[o].slice(0, 6)]); });
  assert.deepEqual([await cells('o0'), await cells('o1')], ['1X0000', '000000']);
  assert.deepEqual(await kept(), [[3, '1X0'], [0, ''], [0, '']]);
  await page.eval((t) => document.querySelector(`${t} .tt-cell[data-out=o1][data-row="4"]`).click(), T);
  await page.waitFor((t) => document.querySelector(`${t} .tt-cell[data-out=o1][data-row="4"]`).textContent === '1', [T], { what: 'the cell changed' });
  assert.deepEqual([await cells('o0'), await cells('o1')], ['1X0000', '000010']);
  assert.deepEqual(await kept(), [[3, '1X0'], [65536, '000010'], [0, '']]);
  // (one output less: 32 of 16 inputs, the limit)
  await page.eval((t, v) => { const o = document.querySelector(`${t} .tt-outputs`); o.focus(); o.value = v; }, T, names('o', 32).join(' '));
  await page.key('Enter');
  await page.waitFor(() => window.Silinx.active.ttEditor.getModel().outputs.length === 32, [], { what: 'its outputs' });
  assert.deepEqual(await kept(), [[65536, '1X0000'], [65536, '000010'], [65536, '000000']]);
  await page.eval(() => window.SilinxApp.saveAll());
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual([saved.outputs.length, saved.table.o0.length, validateTable(saved)], [32, 65536, []]);
}, { timeout: 120000 });
