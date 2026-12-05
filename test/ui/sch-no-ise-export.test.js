// UI: a schematic has no Export as ISE Schematic (.sch)… any more (#3313), neither among the drawing commands of its
// module's menu (on its row and on its badges) nor in the menu of a schematic without its HDL file (a [No HDL] row, the
// schematic's own menu); in English and in Portuguese, with no warnings. A project goes to ISE whole (File ▸ Export as a
// Xilinx ISE project, its schematics as ISE schematics: test/xise*.test.js).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newDoc } from '../../core/schdoc.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const menuLabels = (page) => page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return m.length ? m : null; }, [], { what: 'the context menu' });
const rowMenu = async (page, label) => { await page.treeRow('#hier', label, { right: true, exact: true }); const m = await menuLabels(page); await page.closeMenus(); return m; };
const badgeMenu = async (page, label, text) => {
  const at = await page.waitFor((l, t) => {
    const r = [...document.querySelectorAll('#hier .row')].find((x) => x.querySelector('.lbl').textContent === l && x.getClientRects().length);
    const b = r && [...r.querySelectorAll('.badge')].find((x) => x.textContent === t);
    if (!b) return null;
    b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const k = b.getBoundingClientRect();
    return { x: k.left + k.width / 2, y: k.top + k.height / 2 };
  }, [label, text], { what: `badge ${text} of ${label}` });
  await page.click(at, { button: 'right' });
  const m = await menuLabels(page); await page.closeMenus(); return m;
};
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l));
const language = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
const NO_EXPORT = (m) => !m.some((x) => /ISE Schematic|Esquemático ISE/.test(x));

// a file named as the schematic's HDL, holding another module: the schematic has no HDL file ([No HDL])
const OTHER = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity parity is\n  port (a, b : in std_logic; p : out std_logic);\nend parity;\n\narchitecture rtl of parity is\nbegin\n  p <= a xor b;\nend rtl;\n';
const W_GATE = 'WARNING: xc3s250e/src/gate.sch.json has no HDL file: xc3s250e/src/gate.vhd exists already and holds something else. Generate HDL File… (its right-click menu in the Design pane) writes its HDL to xc3s250e/src/gate_sch.vhd.';

uiTest('#3313 the gates example\'s schematic: no Export as ISE Schematic (.sch)… in its module\'s menu (row, [Schematic], [VHDL-2008]), in English and in Portuguese; no warnings', E, async (page) => {
  await makeProject(env, { name: 'X_gates', template: 'gates-fpga' });
  await page.openProject('X_gates');
  for (const lang of ['en', 'pt']) {
    await language(page, lang);
    try {
      // (its HDL VHDL-2008, the VHDL examples' standard since #6841)
      for (const m of [await rowMenu(page, 'gates'), await badgeMenu(page, 'gates', lang === 'pt' ? 'Esquemático' : 'Schematic'), await badgeMenu(page, 'gates', 'VHDL-2008')]) {
        assert.ok(NO_EXPORT(m), m.join(' | '));
        assert.ok((lang === 'pt' ? ['Remover do Projeto', 'Remover e Apagar Ficheiros…'] : ['Remove from Project', 'Remove and Delete Files…']).every((x) => m.includes(x)), m.join(' | '));   // (#7399)
      }
    } finally { await language(page, 'en'); }
  }
  assert.deepEqual(await warnings(page), []);
});

uiTest('#3313 a schematic without its HDL file ([No HDL]): its own menu has no Export as ISE Schematic (.sch)…, in English and in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'X_nohdl', top: 'parity', files: { 'xc3s250e/src/gate.sch.json': JSON.stringify(newDoc('gate', 'vhdl'), null, 1), 'xc3s250e/src/gate.vhd': OTHER } });
  await page.openProject('X_nohdl');
  await page.waitFor(() => !!document.querySelector('#hier .badge.warn'), [], { what: 'the [No HDL] badge' });
  assert.deepEqual(await warnings(page), [W_GATE]);
  assert.deepEqual(await rowMenu(page, 'gate'), ['Open', 'Set as Top Module', 'Rename…', 'Duplicate…', 'Remove from Project', 'Remove and Delete Files…', 'Generate HDL File…']);
  await language(page, 'pt');
  try {
    const m = await rowMenu(page, 'gate');
    assert.equal(m.length, 7, m.join(' | '));   // (its Duplicar… too, #5862; its two removals, #7399)
    assert.ok(NO_EXPORT(m), m.join(' | '));
  } finally { await language(page, 'en'); }
  assert.deepEqual(await warnings(page), [W_GATE]);
});
