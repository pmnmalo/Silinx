// UI (#7428, the two scopes' phase C): the project's Library (lib/). A Library module's row in the Design pane, and its
// uses, tagged Library (its tip what the Library is); in Portuguese Biblioteca. New Source refuses a Library module's name
// for a device's module, the message naming its file, in English and in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const COMMON = 'library ieee; use ieee.std_logic_1164.all;\nentity common is port (a : in std_logic; y : out std_logic); end common;\narchitecture rtl of common is begin y <= not a; end rtl;\n';
const TOP = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port (sw : in std_logic; led : out std_logic); end top;\n'
  + 'architecture rtl of top is begin u1 : entity work.common port map (a => sw, y => led); end rtl;\n';
const TIP = 'A Library module (lib/): one file, shared by the devices and the bench that list it';
const TIP_PT = 'Um módulo da Biblioteca (lib/): um só ficheiro, partilhado pelos dispositivos e pela bancada que o listam';
// each row with tags: its label, its tags' texts and tips
const tagged = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.querySelector('.row-tag[data-tag=library]'))
  .map((r) => [r.querySelector('.lbl').textContent.trim(), [...r.querySelectorAll('.row-tag[data-tag=library]')].map((b) => [b.textContent, b.title])]));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

// New Source of a state diagram (its module named as its file) `name`: the refusal `msg` on its File Name and Location page; cancelled
async function refused(page, name, msg, { next, cancel }) {
  await page.eval(async () => { (await import('/js/wizards.js')).newSourceWizard({ type: 'fsm' }); });
  await page.waitDialog();
  await page.dialogButton(next);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.dialogButton(next);
  await page.waitFor((m) => document.querySelector('.dlg-overlay .wiz').innerText.includes(m), [msg], { what: msg });
  await page.dialogButton(cancel);
  await page.waitNoDialog();
}

uiTest('#7428 a Library module tagged Library in the Design pane, where it is used; New Source refuses its name; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Lib7428', board: 'basys2', top: 'top', files: { 'basys2/src/top.vhd': TOP, 'lib/common.vhd': COMMON } });
  await page.openProject('Lib7428');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => /common/.test(l.textContent)), [], { what: 'common\'s row' });
  // (its use under top, tagged; top, a device's, not)
  const rows = await tagged(page);
  assert.ok(rows.length >= 1, JSON.stringify(rows));
  for (const [label, t] of rows) { assert.match(label, /common/); assert.deepEqual(t, [['Library', TIP]]); }
  await refused(page, 'common', "'common' is a Library module (lib/common.vhd): a device's or the bench's module cannot have its name. Choose another name.", { next: 'Next >', cancel: 'Cancel' });
  try {
    await lang(page, 'pt');
    await page.waitFor(() => document.querySelector('#hier .row-tag[data-tag=library]')?.textContent === 'Biblioteca', [], { what: 'Biblioteca' });
    for (const [, t] of await tagged(page)) assert.deepEqual(t, [['Biblioteca', TIP_PT]]);
    await refused(page, 'Common', "'Common' é um módulo da Biblioteca (lib/common.vhd): um módulo de um dispositivo ou da bancada não pode ter o seu nome. Escolha outro nome.", { next: 'Seguinte >', cancel: 'Cancelar' });
  } finally {
    await lang(page, 'en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
