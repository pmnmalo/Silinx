// UI (#8051 phase 4: Try it's one front door, web/js/try-it.js): a single FPGA project's device's Try it runs its bench of
// one in the System Emulator, the Board Emulator's checks first: its pins not set, the alert (I/O Pin Planning one click
// away) and nothing run; its source with a syntax error, Check Syntax's errors and nothing run; then run, and run again
// when a source is saved with a change (said once, the source kept in front), not when it is saved with none. In
// Portuguese: its tab, its console's lines. The warnings: none; the errors: Check Syntax's alone.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const SYS = `sysemu:${BENCH_PATH}`;
const SRC = 'basys2/src/inv.vhd', CONS = 'basys2/constraints/inv.ucf';
const INV = 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (sw : in std_logic; led : out std_logic); end inv;\narchitecture r of inv is begin led <= not sw; end r;\n';
const UCF = 'NET "sw" LOC = "P11";\nNET "led" LOC = "M5";\n';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const count = async (page, re) => (await lines(page)).filter((l) => re.test(l)).length;
async function tryOwn(page, item = 'Try it') {
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  await page.rightClick('#hier .row .lbl', { text: dev });
  await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((i) => i.textContent.trim() === t), [item], { what: item });
  await page.click('body > .menu-popup .mi', { text: item });
}
// (a file's text saved, its editor in front)
async function save(page, path, text) {
  await page.eval((p) => window.SilinxApp.openFile(p), path);
  await page.waitFor((p) => window.Silinx.active?.id === `file:${p}` && !!window.Silinx.active.editor, [path], { what: path });
  await page.eval(async (t) => { const d = window.Silinx.active; d.editor.setValue(t); await d.save(); }, text);
}
const close = (page) => page.eval((d) => { const x = window.SilinxApp.findDoc(d); if (x) window.SilinxApp.closeDoc(x); }, SYS);

uiTest('#8051 phase 4 a single FPGA project\'s Try it: the pins and Check Syntax first, its bench of one run, run again on a change; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryDoor', top: 'inv', board: 'basys2', files: { [SRC]: INV, [CONS]: '' }, constraints: CONS });
  await page.openProject('TryDoor');
  // its pins not set: the alert, I/O Pin Planning offered, nothing run
  await tryOwn(page);
  await page.waitDialog('Pins not set');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.equal(await page.eval((d) => !!window.SilinxApp.findDoc(d), SYS), false, 'nothing run');
  await save(page, CONS, UCF);

  // a syntax error: Check Syntax's errors, nothing run
  await save(page, SRC, INV.replace('begin', '@@@ begin'));
  await tryOwn(page);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^ERROR/.test(l.textContent)), [], { what: 'Check Syntax\'s errors', timeout: 30000 });
  assert.equal(await page.eval((d) => !!window.SilinxApp.findDoc(d), SYS), false, 'nothing run');
  const errors = (await lines(page)).filter((l) => /^ERROR/.test(l));
  assert.ok(errors.length && errors.every((l) => /inv\.vhd|Check Syntax/.test(l)), JSON.stringify(await lines(page)));

  // mended: its bench of one in the System Emulator, titled Try it, one board
  await save(page, SRC, INV);
  await tryOwn(page);
  await page.waitFor((d) => window.Silinx.active?.id === d && window.Silinx.active.emulator?.boards().length === 1, [SYS], { what: 'its board', timeout: 120000 });
  assert.equal(await page.eval(() => window.Silinx.active.title), 'Try it (inv)');
  await page.waitConsole(/^Try it: inv on its board$/m);
  // a save with no change: nothing run again; with a change: run again, said once, the source kept in front
  const AGAIN = /^Try it: the design changed: run again\.$/;
  await save(page, SRC, INV);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await count(page, AGAIN), 0, 'a save with no change');
  await save(page, SRC, INV.replace('led <= not sw;', 'led <= sw;'));
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === 'Try it: the design changed: run again.'), [], { what: 'run again', timeout: 60000 });
  assert.equal(await count(page, AGAIN), 1);
  assert.equal(await page.eval(() => window.Silinx.active.id), `file:${SRC}`, 'the source still in front');
  await page.waitFor((d) => window.SilinxApp.findDoc(d)?.emulator?.boards().length === 1, [SYS], { what: 'its board again', timeout: 60000 });
  await close(page);

  // Portuguese: its tab, its lines
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await tryOwn(page, 'Experimentar');
    await page.waitFor((d) => window.Silinx.active?.id === d, [SYS], { what: 'its board in Portuguese', timeout: 120000 });
    await page.waitFor(() => window.Silinx.active?.tab?.querySelector('.tlabel')?.textContent === 'Experimentar (inv)', [], { what: 'its tab in Portuguese' });
    await page.waitConsole(/^Experimentar: inv na sua placa$/m);
    await save(page, SRC, INV);
    await page.waitConsole(/^Experimentar: o projeto mudou: corre de novo\.$/m, { timeout: 60000 });
    await close(page);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual((await lines(page)).filter((l) => /^WARNING/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 420000 });
