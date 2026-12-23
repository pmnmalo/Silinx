// Usability (#5333): a project's file changed by another program while a person works on it (another editor, a script):
// a Basys2 design's VHDL open in its editor, its file written on disk: the editor shows the disk's text, the console says
// it; then changed on both sides, typed in the editor and written on disk before it is saved: File Changed on Disk asks
// which to keep, Keep the Editor's (its text written over the disk's) and, the next time, Load from Disk (the editor's
// dropped); each time the editor and the disk hold the same text, the one chosen, and Check Syntax reads it. After every
// step the project's state (lib/bench-project.js), the Errors and Warnings tabs and the console's lines exactly. In
// Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import { setupUi, uiTest, makeProject, readWs, writeWs } from '../ui/harness.js';
import { BenchSession } from './lib/bench-project.js';
import { flowActions } from './lib/flow-actions.js';
import { tr } from './lib/hdl-actions.js';
import { same } from './lib/project-session.js';

const FILE = 'test/usability/outside-change.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const SRC = 'basys2/src/gate.vhd';
// (the gate's operator: what each side changes)
const GATE = (op) => `library ieee; use ieee.std_logic_1164.all;
entity gate is port (a, b : in std_logic; y : out std_logic); end gate;
architecture rtl of gate is
begin
  y <= a ${op} b;
end rtl;
`;
const UCF = ['a P11', 'b L3', 'y M5'].map((x) => { const [n, l] = x.split(' '); return `NET "${n}" LOC = "${l}" ;\n`; }).join('');

uiTest('usability: a file changed on disk while it is open: reloaded; changed on both sides, the editor\'s kept, then the disk\'s (#5333)', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabOutside', board: 'basys2', top: 'gate', constraints: 'basys2/constraints/gate.ucf', files: { [SRC]: GATE('and'), 'basys2/constraints/gate.ucf': UCF } });
  const s = new BenchSession(page, env, { file: FILE, title: 'a file changed outside Silinx' });
  await s.start();
  const f = flowActions(page, s.a);
  const write = (op) => writeWs(env, 'UsabOutside', SRC, GATE(op));
  const inEditor = () => page.eval(() => window.Silinx.active.editor.getValue());
  /** The editor and the disk both hold the gate `op`. */
  const both = async (op) => { same(await inEditor(), GATE(op), 'the editor\'s text'); same(await readWs(env, 'UsabOutside', SRC), GATE(op), 'the disk\'s text'); };
  const reloaded = (op) => page.waitFor((t) => window.Silinx.active.editor?.getValue() === t, [GATE(op)], { what: `the disk's ${op} in the editor` });
  const CHANGED = `Changed outside Silinx: ${SRC}.`, RELOADED = `${SRC} reloaded: changed outside Silinx.`;
  await s.act('Open Project…', { name: 'UsabOutside' }, () => s.a.open('UsabOutside'), {
    want: { name: 'UsabOutside', top: 'gate', rows: ['UsabOutside [Circuit*]', '  Basys2 [VHDL-93] (xc3s250e-4-cp132)', '    ▲gate [VHDL-93*]'] }, lines: ['Project "UsabOutside" opened (xc3s250e-4-cp132).'],
  });
  await s.act('gate double-clicked', {}, async () => {
    await s.a.openRow('gate');
    await page.waitFor((id) => window.Silinx.active?.id === id && window.Silinx.active.editor?.view, [`file:${SRC}`], { what: 'gate.vhd in its editor' });
  }, { want: { active: `file:${SRC}` }, expect: () => both('and') });
  await s.act('gate.vhd written by another program', { gate: 'or' }, async () => { await write('or'); await reloaded('or'); }, { changes: false, lines: [CHANGED, RELOADED], expect: () => both('or') });

  // (the disk's version written over: a warning, in the Warnings tab from then on)
  const OVER = `${SRC}: the editor's version kept, written over the disk's.`, KEPT = [`WARNING:Silinx - ${(await s.trs([OVER]))[0]}`];
  // both sides: the gate typed over in the editor, the file written by the other program before the editor saves it
  let asked;
  const clash = (old, mine, theirs, answer) => async () => {
    const [title, button] = await tr(page, ['File Changed on Disk', answer]);
    await f.replaceTyped(`a ${old} b`, `a ${mine} b`);
    await write(theirs);
    await page.waitDialog(title);
    asked = await page.eval(() => ({ says: [...document.querySelectorAll('.dlg.disk-change-dlg p')].map((p) => p.textContent), buttons: [...document.querySelectorAll('.dlg-overlay .dlg-buttons button')].map((b) => b.textContent.trim()) }));
    await page.dialogButton(button);
    await page.waitNoDialog();
  };
  const question = async () => {
    const [says, which, ...buttons] = await s.trs(['This file was changed outside Silinx, and it has changes in the editor not saved yet.', 'Which version do you keep?', "Keep the Editor's", 'Load from Disk']);
    same(asked, { says: [SRC, says, which], buttons }, 'the question');
  };
  await s.act("Changed on both sides: Keep the Editor's", { editor: 'xor', disk: 'nor' }, clash('or', 'xor', 'nor', "Keep the Editor's"), {
    warnings: KEPT, lines: [CHANGED, OVER], expect: async () => { await question(); await both('xor'); },
  });
  await s.act('Changed on both sides: Load from Disk', { editor: 'xnor', disk: 'nand' }, async () => { await clash('xor', 'xnor', 'nand', 'Load from Disk')(); await reloaded('nand'); }, {
    changes: false, warnings: KEPT, lines: [CHANGED, RELOADED], expect: async () => { await question(); await both('nand'); },
  });
  // (what was loaded is the design's: typed on from it, saved, checked)
  await s.act('The gate typed again: and', {}, () => f.replaceTyped('a nand b', 'a and b'), { changes: false, warnings: KEPT, expect: () => both('and') });
  await s.act('Check Syntax', {}, () => f.editorButton('Check Syntax'), { changes: false, warnings: KEPT,
    lines: [`Started : "Check Syntax" of ${SRC}.`, `Parsing VHDL file "${SRC}" into library work`, 'Elaborating module <gate>: 3 signals, 1 process.', 'Process "Check Syntax" completed successfully'] });
}, { timeout: 120000 });
