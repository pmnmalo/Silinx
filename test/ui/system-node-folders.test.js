// UI (#5488): a multi-device project's nodes as folders: an old multi-device project (its document of version 1) not read when
// it is opened (its migration, the only reader of a System document, refused, #7925), said when its document is opened; the regs-avr example's register map's Header written in its microcontroller's folder. (A node renamed or
// removed in the System editor, its folder following, went with the editor, #6678: the bench's Properties, #6683.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const consoleLines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const errors = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

uiTest('#5488 an old multi-device project (its System document of version 1): not read when it is opened, said when its document is', E, async (page) => {
  const OLD = JSON.stringify({ format: 'silinx-system', version: 1, name: 'old', nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'firmware/a.hex', interfaces: [] }], links: [] }, null, 2);
  await makeProject(env, { name: 'OldSys', template: 'uart-fpga', files: { 'old.sys.json': OLD } });
  oldSystemProject(env, 'OldSys');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('OldSys');
  await page.waitConsole(/^Project "OldSys" opened/m);
  assert.deepEqual(await errors(page), []);   // (not read: no System from it, #7925)
  // (its document opened: a text file, why it is not the bench said)
  await page.eval(() => window.SilinxApp.openFile('old.sys.json'));
  const said = 'WARNING: old.sys.json: opened as a text file, not migrated onto a bench: a System document of version 1, made before each device was a folder of its project (#5488): this Silinx does not read it; make the System again on a new project\'s bench (start multi), each device\'s files in its folder';
  await page.waitFor((s) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === s), [said], { what: 'the old System said' });
  assert.deepEqual((await consoleLines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), [said]);
});

uiTest('#5488 the regs-avr example\'s register map: its Header written in the System\'s microcontroller\'s folder', E, async (page) => {
  await makeProject(env, { name: 'RegsAvr', template: 'regs-avr' });
  await page.openProject('RegsAvr');
  await page.eval(async () => (await import('/js/drawings-regs.js')).openRegs('fpga/pwm_regs.regs.json'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .regs-header'), [], { what: 'the register map\'s editor' });
  await page.click('.doc:not([hidden]) .regs-header');
  await page.waitFor(async () => (await (await fetch('/api/projects/RegsAvr')).json()).fileTree.includes('uno/pwm_regs.h'), [], { what: 'the header' });
  await page.waitConsole(/^Wrote uno\/pwm_regs\.h, the header of pwm_regs\.regs\.json\.$/m);
  assert.deepEqual(await errors(page), []);
});
