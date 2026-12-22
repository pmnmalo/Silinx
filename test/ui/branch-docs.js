// Shared by the UI tests of Git's branches (git-branch.test.js, the server editions; git-browser.test.js, the browser one):
// the open documents after Switch Branch… and Merge Branch… (#9468), and the console's lines of them (#9544). Rui's branch of the traffic example changes its state
// diagram (night's condition, its HDL made again), its timer and adds a source.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './harness.js';
import { viewHdl } from '../../core/view-hdl.js';
import { drawingHash, stampHdl } from '../../core/hdl-cache.js';

export const FSM = 'src/traffic.fsm.json', TIMER = 'src/timer.vhd', EXTRA = 'src/extra.vhd';
const COND = { main: 'night', rui: 'night && !req' }, CARS = { main: 5, rui: 6 };

/** What Rui's branch changes in examples/traffic-fpga: { path: text }. */
export async function ruisFiles() {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'examples', 'traffic-fpga', f), 'utf8');
  const m = JSON.parse(read(FSM));
  assert.equal(m.transitions[0].cond, COND.main);
  m.transitions[0].cond = COND.rui;
  const hdl = viewHdl(FSM, JSON.stringify(m), { linked: () => false });
  assert.deepEqual(hdl.errors, []);
  const timer = read(TIMER).replace('CARS_S   : integer := 5;', 'CARS_S   : integer := 6;');
  assert.notEqual(timer, read(TIMER));
  return { [FSM]: `${JSON.stringify(m, null, 2)}\n`, [m.generatedFile]: await stampHdl(hdl.text, await drawingHash(m), 'vhdl'), [TIMER]: timer, [EXTRA]: 'entity extra is end;\narchitecture r of extra is begin end;\n' };
}

const open = async (page, file) => {
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.waitFor((f) => window.SilinxApp.S.docs.some((d) => (d.path === f && d.editor) || (d.id === `fsm:${f}` && d.fsmEditor)), [file], { what: `${file} open` });
};
// the open documents show the branch's content, with no question: the diagram's condition, the timer's constant, the
// added source open or not
const shows = async (page, branch, extra, what) => {
  await page.waitFor((fsm, timer, added, cond, cars, there) => {
    if (document.querySelector('.disk-change-dlg')) return true;   // (said below)
    const docs = window.SilinxApp.S.docs, of = (f) => docs.find((d) => d.path === f && d.editor);
    return docs.find((d) => d.id === `fsm:${fsm}`)?.fsmEditor?.getModel().transitions[0].cond === cond
      && of(timer)?.editor.getValue().includes(`CARS_S   : integer := ${cars};`) && !!of(added) === there && !docs.some((d) => d.dirty);
  }, [FSM, TIMER, EXTRA, COND[branch], CARS[branch], extra], { what });
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, `${what}: no question`);
};
// (the project's Git status read first, on the branch `on`: the commands are disabled until it is)
export const command = async (page, on, title, button, branch) => {
  await page.waitFor((b) => document.querySelector('#collab-page .collab-branch')?.textContent === b, [on], { what: `the project on ${on}` });
  await page.menu('File', `${title}…`);
  await page.waitDialog(title);
  await page.eval((b) => { document.querySelector('.dlg-overlay .git-branch-choice').value = b; }, branch);
  await page.dialogButton(button);
  await page.waitNoDialog();
};

/** The project open on main, Rui's branch on GitHub: his files shown by the open documents once it is switched to, main's
 *  once back (his source's closed), his again once merged in; then the timer edited and saved, with no question. */
export async function documentsFollowBranch(page) {
  await open(page, TIMER);
  await open(page, FSM);
  await shows(page, 'main', false, 'main\'s files open');
  await command(page, 'main', 'Switch Branch', 'Switch', 'rui');
  await shows(page, 'rui', false, 'switched to rui');
  await open(page, EXTRA);
  await command(page, 'rui', 'Switch Branch', 'Switch', 'main');
  await shows(page, 'main', false, 'switched back to main, the source main does not have closed');
  await command(page, 'main', 'Merge Branch', 'Merge', 'rui');
  await shows(page, 'rui', false, 'rui merged in');
  // (each change said by its command's name, none as another program's, #9544)
  await page.waitConsole(/^Changed by Merge Branch: .*src\/timer\.vhd/m);
  const said = (await page.consoleText()).split('\n').map((l) => l.replace(/^\d\d:\d\d:\d\d /, ''));
  assert.deepEqual(said.filter((l) => /outside Silinx/.test(l)), []);
  assert.deepEqual(said.filter((l) => /^Changed by /.test(l)).map((l) => [l.split(':')[0], [FSM, TIMER, EXTRA].filter((f) => l.includes(f)).length]),
    [['Changed by Switch Branch', 3], ['Changed by Switch Branch', 3], ['Changed by Merge Branch', 3]]);
  assert.ok(said.includes(`${EXTRA} was deleted by Switch Branch: closed.`) && said.includes(`${TIMER} reloaded: changed by Switch Branch.`), said.join('\n'));
  await page.eval(async (f) => {
    const d = window.SilinxApp.S.docs.find((x) => x.path === f && x.editor);
    d.editor.setValue(d.editor.getValue().replace('CARS_S   : integer := 6;', 'CARS_S   : integer := 7;'));
    await window.SilinxApp.saveAll();
  }, TIMER);
  // (saved: its tab no longer changed, a save refused or asked about leaving it so)
  assert.deepEqual(await page.eval((f) => { const d = window.SilinxApp.S.docs.find((x) => x.path === f && x.editor); return [!!d.dirty, /CARS_S {3}: integer := 7;/.test(d.editor.getValue())]; }, TIMER), [false, true], 'its next edit saved');
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, 'its next edit saved with no question');
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(\d\d:\d\d:\d\d )?(WARNING|ERROR)/.test(l)), [], 'no warning, no error');
}
