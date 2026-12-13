// UI (#7530): a drawing's module removed from the project (its drawing and its HDL file, #5720) and added back from the
// Files view (its JSON's Add to Project): its HDL file back with it, the console saying both, no [No HDL] on any of its
// rows (before, one clash on the drawing showed on each: the Library's row, its instance, a chip of it on the bench); in the
// device's folder (traffic-fpga's lamps, basys2/src/) and in the Library (lib/lamps, a chip U2 of it on the bench, removed
// from the Library's row, the chip with it, #7625) alike. In Portuguese, its console line.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the Library's row of lamps: its uses' count (web/js/design-modules.js, #7531: the same after the remove and the add back)
const count = (page) => page.waitFor(() => document.querySelector('#hier .row[data-key="library"] + ul .row[data-module="lamps"] .mod-uses')?.textContent, [], { what: 'lamps\'s count' });
const listed = (page) => page.eval(() => window.Silinx.project.files.map((f) => f.path));
// the Design pane's [No HDL] badges (clashBadge's, web/js/design.js), the rows' labels they are on
const clashes = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => [...r.querySelectorAll('.badge.warn')].some((b) => /No HDL|Sem HDL/.test(b.textContent)))
  .map((r) => r.querySelector('.lbl')?.textContent));

// the instance's row's Remove (its question's Remove from Project, #7625): the drawing and its HDL file out of the project
async function remove(page, hdl) {
  await page.leftTab('design');
  await page.treeRow('#hier', 'u_lamps : lamps', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: await page.eval(async () => (await import('/js/i18n.js')).t('Remove')) });
  await page.dialogButton(await page.eval(async () => (await import('/js/i18n.js')).t('Remove from Project')));
  await page.waitFor((f) => !window.Silinx.project.files.some((x) => x.path === f), [hdl], { what: `${hdl} out of the project` });
}
// the Files view's row of `file` right-clicked (once it says Not in project in the page's language: the view drawn again after
// the removal and a change of language), Add to Project
async function addBack(page, file) {
  await page.leftTab('files');
  const [out, add] = await page.eval(async () => { const { t } = await import('/js/i18n.js'); return [t('Not in project'), t('Add to Project')]; });
  const i = await page.waitFor((f, o) => { const r = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.cells[0]?.textContent === f && tr.cells[1]?.textContent === o); return r >= 0 ? r + 1 : 0; }, [file, out], { what: `the row ${file}, not in the project` }) - 1;
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: add });
}

uiTest('#7530 a drawing\'s module removed and added back from the Files view: its HDL file with it, no [No HDL]; in the device\'s folder and in lib/; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Back7530', template: 'traffic-fpga' });
  await page.openProject('Back7530');
  await page.leftTab('design');
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'basys2/src/lamps.vhd'), [], { what: 'lamps.vhd in the project' });
  // in the device's folder
  await remove(page, 'basys2/src/lamps.vhd');
  await addBack(page, 'basys2/src/lamps.bool.json');
  await page.waitConsole(/^basys2\/src\/lamps\.bool\.json and its HDL file basys2\/src\/lamps\.vhd added to the project\.$/m);
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'basys2/src/lamps.vhd'), [], { what: 'lamps.vhd back' });
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-module="lamps"]'), [], { what: 'lamps\'s rows' });
  await new Promise((r) => setTimeout(r, 2000));
  assert.deepEqual(await clashes(page), []);
  // in the Library: lamps in lib/, a chip U2 of it on the bench too; removed from the Library's row, added back
  await makeProject(env, { name: 'Lib7530', template: 'traffic-fpga' });
  for (const [f, t] of [['basys2/src/lamps.bool.json', 'lib/lamps.bool.json'], ['basys2/src/lamps.vhd', 'lib/lamps.vhd']]) await env.server.api('POST', '/api/projects/Lib7530/rename', { from: f, to: t });
  const at = (f) => `${env.server.workspace}/Lib7530/${f}`, json = (f) => JSON.parse(fs.readFileSync(at(f), 'utf8'));
  fs.writeFileSync(at('lib/lamps.bool.json'), JSON.stringify({ ...json('lib/lamps.bool.json'), generatedFile: 'lib/lamps.vhd' }, null, 2));
  const bench = json('bench.circ.json');
  bench.parts.push({ id: 'U2', type: 'module:lamps', x: 0, y: 600 });
  fs.writeFileSync(at('bench.circ.json'), JSON.stringify(bench, null, 2));
  await page.openProject('Lib7530');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]') && document.querySelector('#hier .row[data-key="m:chip:U2"]'), [], { what: 'the Library\'s and the chip\'s rows', timeout: 30000 });
  assert.deepEqual(await clashes(page), []);
  assert.equal(await count(page), '×2', 'u_lamps in top, U2 on the bench');
  await page.rightClick('#hier .row[data-key="m:lamps"] .lbl');
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  // (a used Library module: Make Local Copies or Remove asked first, #8231; Remove, its uses removed with it; then its question,
  // #7625)
  await page.dialogButton('Remove');
  await page.dialogButton('Remove from Project');
  await page.waitFor(() => !window.Silinx.project.files.some((f) => f.path === 'lib/lamps.vhd'), [], { what: 'lib/lamps.vhd out of the project' });
  // (its uses on the bench removed with it, #7625: the chip U2 deleted)
  assert.ok(!json('bench.circ.json').parts.some((p) => p.id === 'U2'));
  try {
    await lang(page, 'pt');
    await addBack(page, 'lib/lamps.bool.json');
    await page.waitConsole(/^lib\/lamps\.bool\.json e o seu ficheiro HDL lib\/lamps\.vhd acrescentados ao projeto\.$/m);
  } finally {
    await lang(page, 'en');
  }
  await page.waitFor(() => window.Silinx.project.files.some((f) => f.path === 'lib/lamps.vhd'), [], { what: 'lib/lamps.vhd back' });
  assert.ok((await listed(page)).includes('lib/lamps.vhd'));
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]') && document.querySelector('#hier .row[data-key="m:top/u_lamps"]'), [], { what: 'lamps\'s rows again' });
  // (the clashes found after the load: their badges drawn a moment later, as they were on main, #7530)
  await new Promise((r) => setTimeout(r, 2000));
  assert.deepEqual(await clashes(page), []);
  assert.equal(await count(page), '×1', 'u_lamps in top: the chip removed with it (#7625)');
  const said = (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual(said, []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
