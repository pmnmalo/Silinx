// UI (#7428, the two scopes' phase C): the project's Library (lib/). A Library module's row in the Design pane, and its
// uses, tagged Library (its tip what the Library is); in Portuguese Biblioteca. New Source refuses a Library module's name
// for a device's module, the message naming its file, in English and in Portuguese. A project of before whose Arduino lists
// a drawing of the root's src/: moved into lib/ as it opens, said once, in English and in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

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

// a multi-device project of before (format 3) whose Arduino lists the traffic state diagram of the root's src/: made from
// the uart-avr example by the server, then written as an older Silinx left it (never opened since)
async function before3(name) {
  await makeProject(env, { name, template: 'uart-avr' });
  const dir = path.join(env.server.workspace, name);
  const bench = JSON.parse(fs.readFileSync(path.join(dir, 'bench.circ.json'), 'utf8'));
  bench.parts.find((p) => p.type === 'arduino-uno').modules = ['traffic'];
  fs.writeFileSync(path.join(dir, 'bench.circ.json'), JSON.stringify(bench, null, 2));
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/traffic.fsm.json'), fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'silinx.json'), JSON.stringify({ ...pj, version: 3 }, null, 2));
  return dir;
}
const MOVED = (n) => `Project "${n}": the modules its devices list moved into its Library, lib/ (traffic), its version before kept.`;
const MOVED_PT = (n) => `Projeto "${n}": os módulos que os seus dispositivos listam foram movidos para a sua Biblioteca, lib/ (traffic), guardada antes a sua versão.`;

uiTest('#7428 a project of before: the drawing its Arduino lists moved into its Library as it opens, said once; Portuguese', E, async (page) => {
  const dir = await before3('LibOld');
  await page.openProject('LibOld');
  await page.waitConsole(new RegExp(MOVED('LibOld').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(fs.existsSync(path.join(dir, 'lib/traffic.fsm.json')) && !fs.existsSync(path.join(dir, 'src/traffic.fsm.json')));
  // (opened again: nothing said)
  await page.openProject('LibOld');
  assert.equal((await page.consoleText()).split(MOVED('LibOld')).length - 1, 1);
  try {
    await lang(page, 'pt');
    await before3('LibVelho');
    await page.openProject('LibVelho');
    await page.waitFor((t) => document.querySelector('#console-log').textContent.includes(t), [MOVED_PT('LibVelho')], { what: 'the move in Portuguese' });
  } finally {
    await lang(page, 'en');
  }
});
