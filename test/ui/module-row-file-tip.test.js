// UI (#7576, the maintainer's): a module's row in the Design pane (a device's top, an instance, a Library module, a chip of
// one on the bench) names no file: its badges say what it is drawn as, its file is its tip. The rows a meta alone describes
// keep it: a device's (its part or board), the Library's (lib/); the project's its bench's file in its tip (#7593). In Portuguese the same.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// each row: its key, its label, its meta, its tip
const rows = (page) => page.eval(() => Object.fromEntries([...document.querySelectorAll('#hier .row')].map((r) => [r.dataset.key, [r.querySelector('.lbl')?.textContent, r.querySelector('.meta')?.textContent ?? null, r.title || null]])));

uiTest('#7576 a module\'s row: no file name, its file its tip; the project\'s, a device\'s and the Library\'s rows their meta; Portuguese', E, async (page) => {
  // (pong, its debounce the Library's, a chip of it on the bench)
  await makeProject(env, { name: 'RowTip', template: 'pong-fpga' });
  await env.server.api('POST', '/api/projects/RowTip/rename', { from: 'basys2/src/debounce.v', to: 'lib/debounce.v' });
  const at = `${env.server.workspace}/RowTip/bench.circ.json`, bench = JSON.parse(fs.readFileSync(at, 'utf8'));
  bench.parts.push({ id: 'U9', type: 'module:debounce', x: 0, y: 400 });
  fs.writeFileSync(at, JSON.stringify(bench, null, 2));
  await page.openProject('RowTip');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]') && document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'the rows', timeout: 30000 });
  const r = await rows(page);
  // (the module rows: the top, its instances, the Library's module, the chip)
  assert.deepEqual([r['m:pong'], r['m:pong/db1'], r['m:pong/display'], r['m:debounce'], r['m:chip:U9']], [
    ['pong', null, 'basys2/src/pong.v'], ['db1 : debounce', null, 'lib/debounce.v'], ['display : sevenseg', null, 'basys2/src/sevenseg.v'],
    ['debounce', null, 'lib/debounce.v'], ['U9 : debounce', null, 'lib/debounce.v']]);
  assert.deepEqual(Object.values(r).filter(([, meta]) => /\.(v|vhd|json)\)$/.test(meta ?? '')), [], 'no row names its file');
  // (the rows a meta alone describes)
  // (the project's its bench's file its tip, #7593)
  assert.deepEqual([r.project?.slice(1), r.device?.[1], r.library?.[1]], [[null, 'bench.circ.json'], '(xc3s250e-4-cp132)', '(lib/)']);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('#hier .row[data-key="library"] .lbl')?.textContent === 'Biblioteca', [], { what: 'Biblioteca' });
    const p = await rows(page);
    assert.deepEqual([p['m:pong/db1'], p.library?.[1]], [['db1 : debounce', null, 'lib/debounce.v'], '(lib/)']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
