// UI (#8897): New Project's Location is Open Project's place (web/js/open-project-place.js). The application's: its
// workspace folder and Change Folder… (the server's folder browser, #8876), the folder chosen there the one in use and the
// project created in it; in Portuguese; no warnings. The server keeps its folder in config.json here (test/ui/serve.js,
// SILINX_UI_CHOSEN_WORKSPACE). (The browser edition's, Workspace Folder or Browser Storage: new-project-location-browser.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => {
  process.env.SILINX_UI_CHOSEN_WORKSPACE = '1';
  try { env = await setupUi(); } finally { delete process.env.SILINX_UI_CHOSEN_WORKSPACE; }
});
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
// the Create New Project page's Location: its label's cell
const location = (page) => page.eval(() => {
  const l = [...document.querySelectorAll('.dlg-overlay .new-project-page .form-grid > label')].find((x) => /^(Location|Localização):$/.test(x.textContent));
  const b = l?.nextElementSibling;
  return b && { label: l.textContent, place: b.classList.contains('open-project-place'), texts: [...b.children].map((e) => e.textContent), buttons: [...b.querySelectorAll('button')].map((e) => e.textContent) };
});
const toNamePage = async (page, next = 'Next >') => {
  await page.menu('File', 'New Project…');
  await page.waitDialog(null);
  await page.click('.dlg-overlay .kind-card[data-kind=design] input');   // (a Circuit: Name, Location, Example)
  await page.dialogButton(next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page .open-project-place .opp-row'), [], { what: 'its Location' });
};
const atFolder = (page, p) => page.waitFor((x) => document.querySelector('.server-folder-picker .sfp-list')?.dataset.path === x, [p], { what: `the folder browser at ${p}` });

uiTest('#8897 the application\'s New Project: its Location the workspace folder and Change Folder…, the project created in the folder chosen', E, async (page) => {
  const ws = fs.realpathSync(env.server.workspace), other = path.join(fs.realpathSync(env.tmp), 'home', 'Elsewhere');
  fs.mkdirSync(other, { recursive: true });
  // (a project opened first: the start-up's lines cleared, as open-project-place.test.js does; a computer with no
  // programmer warns of it at start-up, #6940)
  await makeProject(env, { name: 'Before', template: 'gates-fpga' });
  await page.openProject('Before');
  await toNamePage(page);
  assert.deepEqual(await location(page), { label: 'Location:', place: true, texts: [`Workspace Folder:${ws}Change Folder…`, 'The projects are kept in the workspace folder on the disk.'], buttons: ['Change Folder…'] });
  await page.click('.dlg-overlay .new-project-page .opp-choose');
  await page.waitDialog('Change Workspace Folder');
  await atFolder(page, ws);
  await page.fill('.server-folder-picker .sfp-path', other);
  await page.key('Enter');
  await atFolder(page, other);
  await page.key('Enter');
  await page.waitConsole(/Projects are now kept in the folder '.*Elsewhere' on the disk\./);
  // (the wizard's Location the new folder, its page and name as they were)
  await page.waitFor((o) => document.querySelector('.dlg-overlay .new-project-page .opp-folder')?.textContent === o, [other], { what: 'the new folder' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Located');
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'Located', [], { what: 'the new project open' });
  assert.ok(fs.existsSync(path.join(other, 'Located', 'silinx.json')), 'created in the folder chosen');
  assert.ok(!fs.existsSync(path.join(ws, 'Located')), 'not in the folder before');
  assert.equal(await page.eval(() => window.SilinxApp.S.project?.name), 'Located', 'the project open before (Before) closed, the new one open');
  await noWarnings(page);
});

uiTest('#8897 New Project\'s Location in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BeforePt', template: 'gates-fpga' });
  await page.openProject('BeforePt');   // (the start-up's lines cleared, as above)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await toNamePage(page, 'Seguinte >');
    const loc = await location(page);
    assert.deepEqual([loc.label, loc.place, loc.texts[0].replace(/:.*?(Mudar)/, ':…$1'), loc.texts[1], loc.buttons],
      ['Localização:', true, 'Pasta de Trabalho:…Mudar de Pasta…', 'Os projetos ficam na pasta de trabalho no disco.', ['Mudar de Pasta…']]);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await noWarnings(page);
});
