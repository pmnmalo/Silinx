// UI: New Source's Location checked as the MCP's new_source checks it (#6271, core/ident.js newSourceRefusal): build/ is
// written by Silinx itself (its file would be left out of the project and overwritten by a build), a folder starting
// with a dot is no location; the refusal in English and in Portuguese, the page kept; a good location makes the file.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const errText = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-main').nextElementSibling.textContent.trim());
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);

uiTest('New Source: Location build refused as the MCP refuses it, in English and in Portuguese; a good location makes the file', E, async (page) => {
  await makeProject(env, { name: 'NsLoc', board: 'basys2' });
  await page.openProject('NsLoc');
  const before = await page.consoleText();
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'Memory Initialization File (.mem)');
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'File Name and Location');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'm1');
  for (const [loc, en, pt] of [
    ['build', 'build/ is written by Silinx itself.', 'build/ é escrita pelo próprio Silinx.'],
    ['Build/mem/', 'build/ is written by Silinx itself.', 'build/ é escrita pelo próprio Silinx.'],
    ['src/.hidden', 'Invalid location.', null],
  ]) {
    await page.fill('.dlg-overlay .wiz-main input[type=text]', loc, { index: 1 });
    await page.dialogButton('Next >');
    await page.waitFor((e) => document.querySelector('.dlg-overlay .wiz-main')?.nextElementSibling?.textContent.trim() === e, [en], { what: `${loc}: ${en}` });
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main h3').textContent), 'File Name and Location', `${loc}: the page kept`);
    if (pt) {
      await setLang(page, 'pt');
      assert.equal(await errText(page), pt, `${loc} in Portuguese`);
      await setLang(page, 'en');
    }
  }
  // a good location: the file made there, in the project (in the board's folder, as typed outside it, #7341)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'mem/', { index: 1 });
  await page.dialogButton('Next >');
  await waitNewSourcePage(page, 'Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => (window.Silinx.fileTree || []).includes('basys2/mem/m1.mem'), [], { what: 'basys2/mem/m1.mem registered' });
  assert.equal(await readWs(env, 'NsLoc', 'basys2/mem/m1.mem').then((x) => typeof x), 'string');
  assert.ok(!(await page.eval(() => window.Silinx.fileTree)).some((f) => /^(basys2\/)?build\//.test(f)), 'nothing made in build/');
  // the refusals are the dialog's, not the console's: no warning nor error written
  const added = (await page.consoleText()).slice(before.length);
  assert.doesNotMatch(added, /warning|error/i, added);
});
