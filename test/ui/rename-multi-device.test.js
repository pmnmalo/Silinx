// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#7733): in a multi-device project, a device's file renamed to a path outside its folder (the Files view's Rename…)
// goes into that device's folder, the console naming the real path; lib/ as typed. In Portuguese, the console's line.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the Files view's Rename… of `from`, typed `to`
async function rename(page, from, to, [title, ok] = ['Rename', 'Rename']) {
  const i = await page.waitFor((t) => { const r = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.cells[0]?.textContent === t); return r >= 0 ? r + 1 : 0; }, [from], { what: from }) - 1;
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: (await page.eval(async () => (await import('/js/i18n.js')).t('Rename…'))) });
  await page.waitDialog(title);
  await page.fill('.dlg-overlay input[type=text]', to, { index: 1 });
  await page.dialogButton(ok);
  await page.waitNoDialog();
}

uiTest('#7733 a multi-device project\'s file renamed outside its device\'s folder: in it, the console naming it; lib/ as typed; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'MdRename', template: 'uart-avr' });
  await page.openProject('MdRename');
  await page.leftTab('files');
  await rename(page, 'fpga/debounce.vhd', 'rtl/debounce.vhd');
  await page.waitConsole(/^Rename: fpga\/debounce\.vhd → fpga\/rtl\/debounce\.vhd\.$/m);
  assert.ok(fs.existsSync(`${env.server.workspace}/MdRename/fpga/rtl/debounce.vhd`) && !fs.existsSync(`${env.server.workspace}/MdRename/rtl/debounce.vhd`));
  await rename(page, 'fpga/sevenseg.vhd', 'lib/sevenseg.vhd');
  await page.waitConsole(/^Rename: fpga\/sevenseg\.vhd → lib\/sevenseg\.vhd\.$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await rename(page, 'fpga/uart_tx.vhd', 'rtl/uart_tx.vhd', ['Mudar o Nome', 'Mudar o Nome']);
    await page.waitConsole(/^Mudar o Nome: fpga\/uart_tx\.vhd → fpga\/rtl\/uart_tx\.vhd\.$/m);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l)), []);
});
