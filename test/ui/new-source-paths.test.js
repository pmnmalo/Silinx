// UI: every path through New Source follows the type selected last (#974), on its one panel (#7615: the type list and the
// File name, no Location, no Summary; its steps list on the left, #7794): each type's buttons there (Finish, or Next > to a module's Define
// Module and a test bench's Associate Source; Wizard >); after another type, the type selected last's pages forward and
// back and the source it makes; a name typed with its drawing's extension; Cancel and New Source again start afresh.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ADDER = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity adder is\n  port (a, b : in std_logic; s : out std_logic);\nend adder;\narchitecture rtl of adder is\nbegin\n  s <= a xor b;\nend rtl;\n';
// each type: its pages after the panel, its wizard (Wizard > enabled), only a wizard, the file it makes
const TYPES = {
  'Boolean Algebra': { pages: [], wiz: true, file: 'xc3s250e/src/NAME.bool.json' },
  'Digital Electronic Circuit': { pages: [], wiz: true, file: 'xc3s250e/src/NAME.circ.json' },   // (#3897; its wizard, #4061)
  'Module (HDL)': { pages: ['Define Module'], wiz: true, file: 'xc3s250e/src/NAME.vhd' },
  'Schematic': { pages: [], wiz: true, file: 'xc3s250e/src/NAME.sch.json' },
  'Finite State Machine (FSM)': { pages: [], wiz: true, file: 'xc3s250e/src/NAME.fsm.json' },   // (its wizard: #2082)
  'Algorithmic State Machine (ASM)': { pages: [], wiz: true, file: 'xc3s250e/src/NAME.asm.json' },
  'Petri Net': { pages: [], wiz: true, file: 'xc3s250e/src/NAME.pn.json' },
  'Clock Manager (DCM / PLL)': { pages: [], wiz: true, only: true },
  'Block Memory': { pages: [], wiz: true, only: true },
  'Test Bench': { pages: ['Associate Source'], wiz: true, file: 'xc3s250e/sim/NAME.vhd' },
  'Memory Initialization File (.mem)': { pages: [], file: 'xc3s250e/src/NAME.mem' },
  'C Function (HLS)': { pages: [], file: 'xc3s250e/src/NAME.c' },   // (#1531)
  'C++ Function (HLS)': { pages: [], file: 'xc3s250e/src/NAME.cpp' },   // (#1590)
};
const NAMES = Object.keys(TYPES);
const PANEL = 'New or Imported Source';

// the dialog now: its page, its steps list (the current one in [ ]), the type selected, the buttons shown (disabled marked)
const state = (page) => page.eval(() => {
  const d = [...document.querySelectorAll('.dlg-overlay')].pop();
  return {
    page: d.querySelector('.wiz-main h3')?.textContent, steps: [...d.querySelectorAll('.wiz-side .step')].map((s) => (s.classList.contains('cur') ? `[${s.textContent}]` : s.textContent)),
    selected: d.querySelector('.src-types .st.sel')?.lastChild.textContent.trim() ?? null,
    buttons: [...d.querySelectorAll('.dlg-buttons .btn')].filter((b) => b.getClientRects().length).map((b) => `${b.textContent.trim()}${b.disabled ? ' (disabled)' : ''}`),
  };
});
// the buttons expected on page `i` (0: the panel) of type `t`
const expectButtons = (t, i) => {
  const T = TYPES[t], last = i === T.pages.length;
  const primary = `${last ? 'Finish' : 'Next >'}${T.only ? ' (disabled)' : ''}`;
  return [...(i === 0 ? [`Wizard >${T.wiz ? '' : ' (disabled)'}`] : []), `< Back${i === 0 ? ' (disabled)' : ''}`, primary, 'Cancel'];
};
const expectPage = async (page, t, i, what) => {
  const s = await state(page);
  assert.equal(s.page, [PANEL, ...TYPES[t].pages][i], `${what}: the page`);
  assert.deepEqual(s.steps, [PANEL, ...TYPES[t].pages].map((q, k) => (k === i ? `[${q}]` : q)), `${what}: the steps list`);
  assert.deepEqual(s.buttons, expectButtons(t, i), `${what}: the buttons`);
  if (i === 0) assert.equal(s.selected, t, `${what}: the type selected`);
};
const openNewSource = async (page) => {
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await waitNewSourcePage(page, PANEL);
};
const name = (page, n) => page.fill('.dlg-overlay .add-source-name input[type=text]', n);
const forward = async (page, title) => { await page.dialogButton('Next >'); await waitNewSourcePage(page, title); };
const back = async (page, title) => { await page.dialogButton('< Back'); await waitNewSourcePage(page, title); };
const close = async (page) => { await page.dialogButton('Cancel'); await page.waitNoDialog(); };

uiTest('New Source one panel (#7615): each type its buttons and its steps list (#7794) there; the type selected last\'s', E, async (page) => {
  await makeProject(env, { name: 'NsPaths', top: 'adder', files: { 'xc3s250e/src/adder.vhd': ADDER } });
  await page.openProject('NsPaths');
  await openNewSource(page);
  for (const a of NAMES) {
    await pickSourceType(page, a);
    await expectPage(page, a, 0, a);
  }
  await close(page);
});

uiTest('New Source: after another type, the pages of the type selected last forward and back, then the source it makes', E, async (page) => {
  await makeProject(env, { name: 'NsMade', top: 'adder', files: { 'xc3s250e/src/adder.vhd': ADDER } });
  await page.openProject('NsMade');
  for (const [k, b] of NAMES.entries()) {
    if (TYPES[b].only) continue;
    // first the type before it (the one after it for the first), a name typed, then the type selected last
    const a = NAMES[k === 0 ? NAMES.length - 1 : k - 1];
    await openNewSource(page);
    await pickSourceType(page, a);
    await name(page, 'first');
    await pickSourceType(page, b);
    const n = `n${k}`;
    await name(page, n);
    // its pages forward, back to the panel, forward again
    const pages = TYPES[b].pages;
    for (let i = 1; i <= pages.length; i++) { await forward(page, pages[i - 1]); await expectPage(page, b, i, `${a} → ${b}, page ${i}`); }
    for (let i = pages.length - 1; i >= 0; i--) { await back(page, i ? pages[i - 1] : PANEL); await expectPage(page, b, i, `${a} → ${b}, back to ${i}`); }
    for (let i = 1; i <= pages.length; i++) await forward(page, pages[i - 1]);
    await page.dialogButton('Finish');
    await page.waitNoDialog();
    const file = TYPES[b].file.replace('NAME', n);
    await page.waitFor((f) => (window.Silinx.fileTree || []).includes(f), [file], { what: `${b}: ${file}` });
    assert.ok((await readWs(env, 'NsMade', file)).length > 0, file);
  }
  // nothing made of a type selected first
  assert.ok(!(await page.eval(() => (window.Silinx.fileTree || []).some((f) => /\/first\./.test(f)))));
});

uiTest('New Source: a name typed with its drawing\'s extension (.circ.json, .fsm.json) accepted, the file\'s name with it once (#4120)', E, async (page) => {
  await makeProject(env, { name: 'NsExt', top: 'adder', files: { 'xc3s250e/src/adder.vhd': ADDER } });
  await page.openProject('NsExt');
  for (const [type, file] of [['Digital Electronic Circuit', 'typed.circ.json'], ['Finite State Machine (FSM)', 'typed2.fsm.json']]) {
    await openNewSource(page);
    await pickSourceType(page, type);
    await name(page, file);
    await page.dialogButton('Finish');
    await page.waitNoDialog();
    await page.waitFor((f) => (window.Silinx.fileTree || []).includes(f), [`xc3s250e/src/${file}`], { what: `xc3s250e/src/${file}` });
    assert.ok((await readWs(env, 'NsExt', `xc3s250e/src/${file}`)).length > 0, file);
  }
});

uiTest('New Source: Cancel and New Source again start afresh (the default type, an empty file name); Wizard > follows the type selected last', E, async (page) => {
  await makeProject(env, { name: 'NsAgain', top: 'adder', files: { 'xc3s250e/src/adder.vhd': ADDER } });
  await page.openProject('NsAgain');
  await openNewSource(page);
  await pickSourceType(page, 'Boolean Algebra');
  await name(page, 'kept');
  await close(page);
  await openNewSource(page);
  await expectPage(page, 'Module (HDL)', 0, 'New Source again');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .add-source-name input[type=text]').value), '');
  // a type with no wizard, then one with: Wizard > opens that one, the file name typed kept across the change (as ISE does)
  await pickSourceType(page, 'Memory Initialization File (.mem)');
  await name(page, 'w1');
  await pickSourceType(page, 'Petri Net');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .add-source-name input[type=text]').value), 'w1');
  await page.dialogButton('Wizard >');
  await page.waitDialog('Petri Net Wizard');
  // its own first page (#2082, the template's, #2149), the name typed: in its summary
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Inputs and Outputs', [], { what: 'Inputs and Outputs' });
  await page.dialogButton('Next >');
  await page.waitFor(() => /src\/w1\.pn\.json/.test(document.querySelector('.dlg-overlay .mw-summary')?.textContent || ''), [], { what: 'the summary with w1' });
  await close(page);
}, { timeout: 120000 });
