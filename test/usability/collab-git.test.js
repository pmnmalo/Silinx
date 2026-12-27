// Usability (#9253, area E): a project shared, as a person goes through it. On GitHub (a local bare repository in its
// place): opened, a constant typed, committed, pushed, another person's change pulled and merged by its lines, a branch
// made and left, the same transition of the state diagram changed on both sides: the pull stopped, Theirs chosen, pulled,
// pushed. A student's copy given back: Merge Contribution… takes the state diagram and keeps the teacher's timer, Undo
// Merge puts it back. One project in two tabs: what is typed in one is shown in the other. After every step the
// project's state, the Errors and Warnings tabs and the console's lines. In Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setupUi, uiTest, makeProject, readWs, ROOT } from '../ui/harness.js';
import { FILE as PICK } from '../ui/zip-helpers.js';
import { RUN } from './lib/session.js';
import { BenchSession } from './lib/bench-project.js';
import { flowActions } from './lib/flow-actions.js';
import { drawKit } from './lib/draw-kit.js';
import { fsmActions } from './lib/fsm-actions.js';
import { tr } from './lib/hdl-actions.js';
import { same } from './lib/project-session.js';
import { gitAuthor } from '../git-env.js';

const FILE = 'test/usability/collab-git.test.js';
let env, tmp, remotes;
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
/** A bare repository `name` (https://github.com/test/<name> in the page) holding traffic-fpga. */
function bare(name) {
  const dir = path.join(remotes, `${name}.git`), seed = path.join(tmp, 'seed', name);
  fs.mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '--quiet', '--bare');
  sh(dir, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  fs.cpSync(path.join(ROOT, 'examples', 'traffic-fpga'), seed, { recursive: true });
  sh(seed, 'init', '--quiet');
  sh(seed, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Starter');
  sh(seed, 'push', '--quiet', dir, 'main');
}
/** Another person's change of a file, pushed. */
function theirs(name, file, fn) {
  const dir = path.join(tmp, 'theirs', name);
  if (!fs.existsSync(dir)) sh(tmp, 'clone', '--quiet', path.join(remotes, `${name}.git`), dir);
  sh(dir, 'pull', '--quiet', '--no-rebase');
  const f = path.join(dir, file);
  fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8')));
  sh(dir, 'commit', '--quiet', '-am', 'Theirs');
  sh(dir, 'push', '--quiet');
}
before(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-usability-git-')));
  remotes = path.join(tmp, 'remotes');
  gitAuthor(tmp, { SILINX_UI_GIT_REMOTES: remotes });
  env = await setupUi();
});
after(async () => {
  await env?.teardown?.();
  delete process.env.SILINX_UI_GIT_REMOTES;
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});
const E = () => env;
const FSM_KIT = drawKit('fsm', fsmActions);
const FSM = 'src/traffic.fsm.json', TIMER = 'src/timer.vhd';
const lineCount = (page) => page.eval(() => document.querySelectorAll('#console-log .ln').length);
/** `run()`, then the console waited for: a line at least, and none more for 1.5 s; the lines it added, a commit's name as
 *  0000000. */
async function said(page, run) {
  const n = await lineCount(page);
  await run();
  await page.waitFor((k) => document.querySelectorAll('#console-log .ln').length > k, [n], { what: 'a line in the console', timeout: 60000 });
  for (let k = -1, t = Date.now(); Date.now() - t < 1500; await new Promise((r) => setTimeout(r, 150))) { const c = await lineCount(page); if (c !== k) { k = c; t = Date.now(); } }
  const got = await page.eval((k) => [...document.querySelectorAll('#console-log .ln')].slice(k).map((l) => l.textContent).filter((t) => t.trim()), n);
  return got.map((l) => l.replace(/\b[0-9a-f]{7}\b/, '0000000'));
}
async function menu(page, top, item, dlg = null) {
  const [a, b, c] = await tr(page, [top, item, dlg ?? '']);
  await page.menu(a, b);
  if (dlg) await page.waitDialog(c);
}
const button = async (page, name) => page.dialogButton((await tr(page, [name]))[0]);
async function openFile(page, file) {
  await page.eval((p) => window.SilinxApp.openFile(p), file);
  await page.waitFor((p) => window.Silinx.active?.path === p, [file], { what: `${file} open` });
}
/** The state diagram's transition `id`: its condition typed in Properties. */
async function setCond(page, file, id, cond) {
  await openFile(page, file);
  // (a diagram just opened is fitted to its window a moment later: its label where it stays)
  const where = () => page.eval((i) => { const b = document.querySelector(`.doc:not([hidden]) [data-trans="${i}"] .fsm-label`)?.getBoundingClientRect(); return b ? `${b.x} ${b.y}` : null; }, id);
  for (let last = null, n = 0, t0 = Date.now(); n < 3 && Date.now() - t0 < 10000; await new Promise((r) => setTimeout(r, 150))) { const w = await where(); n = w && w === last ? n + 1 : 0; last = w; }
  await FSM_KIT.actions(page).condition(id, cond);
  await page.key('Enter');
}
const commit = async (page, message) => {
  await menu(page, 'File', 'Commit…', 'Commit');
  await page.fill('.dlg-overlay .git-message', message);
  return said(page, () => button(page, 'Commit'));
};
/** A step whose lines are exactly `want` in any order (git's and the watcher's, that says the files changed, come in
 *  either); `run` gives them. */
const step = (s, name, run, want, opts = {}) => {
  let got;
  return s.act(name, {}, async () => { got = await run(); }, { lines: null, ...opts, expect: async () => {
    // (a hint not translated keeps its Hint: too)
    const hint = (l) => l.replace(/^Sugestão: /, 'Hint: ');
    same(got.map(hint).sort(), (await s.trs(want)).map(hint).sort(), 'the console\'s lines');
    await opts.expect?.();
  } });
};

// (its action, at the end, in the page's language)
const IMPORTED = (name, trust) => `Project "${name}" came from outside (imported): it is edited, checked, simulated and implemented with the Silinx toolchain; AMD Vivado, Intel Quartus Prime and programming a board or a PROM run only once you trust it. ${trust}`;
const cond = (text) => JSON.parse(text).transitions.find((t) => t.id === 't1').cond;

uiTest('usability: a project on GitHub: opened, committed, pushed, pulled, a branch, a conflict in its state diagram', E, async (page) => {
  await page.setViewport(1440, 900);
  bare('crossing');
  const s = new BenchSession(page, env, { file: FILE, title: 'a project on GitHub' });
  await s.start();
  const [trust] = await tr(page, ['Trust Project']);
  const f = flowActions(page, s.a), disk = (file) => readWs(env, 'crossing', file);
  const PUSHED = ['Pushed main to local/crossing.', 'GitHub runs the repository\'s checks on the push (a Classroom assignment\'s visible tests): Git ▸ GitHub Checks says their result.'];
  const CHANGED = (command, ...files) => [`Changed by ${command}: ${files.join(', ')}.`, `${files[0]} reloaded: changed by ${command}.`];
  await step(s, 'Open from GitHub Repository…', async () => {
    await menu(page, 'File', 'Open from GitHub Repository…', 'Open from GitHub Repository');
    await page.fill('.dlg-overlay .git-url', 'https://github.com/test/crossing');
    // (what it says of this computer's gh before is left out)
    const [cloning] = await tr(page, ['Cloning https://github.com/test/crossing…']);
    const all = await said(page, () => button(page, 'Open')), got = all.slice(Math.max(0, all.indexOf(cloning)));
    await page.waitFor(() => window.Silinx.project?.name === 'crossing' && document.querySelector('#hier .row'), [], { what: 'crossing open' });
    return got;
  }, ['Cloning https://github.com/test/crossing…', 'Project \'crossing\' opened from the GitHub repository test/crossing.', 'Project "crossing" opened (xc3s250e-4-cp132).', IMPORTED('crossing', trust)], { want: { name: 'crossing', top: 'top' } });
  await s.act('Type YELLOW_S 3', {}, async () => { await openFile(page, TIMER); await f.replaceTyped('YELLOW_S : integer := 2;', 'YELLOW_S : integer := 3;'); }, { want: { active: `file:${TIMER}` }, lines: [] });
  await step(s, 'Commit…', () => commit(page, 'Yellow for 3 s'), ['Committed 0000000 on main: 2 file(s).', '  .gitignore (new)', `  ${TIMER} (changed)`], { changes: false });
  const push = () => said(page, () => menu(page, 'File', 'Push to GitHub')), pull = () => said(page, () => menu(page, 'File', 'Pull from GitHub'));
  await step(s, 'Push to GitHub', push, PUSHED, { changes: false });
  theirs('crossing', TIMER, (t) => t.replace('END_S    : integer := 3;', 'END_S    : integer := 4;'));
  await step(s, 'Pull from GitHub: another person\'s line', pull, ['Pulled into main: 1 file(s) changed.', `  ${TIMER}`, ...CHANGED('Pull from GitHub', TIMER)], {
    changes: false,
    expect: async () => { const t = await page.eval(() => window.Silinx.active.editor.getValue()); same([/YELLOW_S : integer := 3;/, /END_S {4}: integer := 4;/].map((r) => r.test(t)), [true, true], 'both changes in the editor'); },
  });
  await step(s, 'New Branch…: ana', async () => {
    await menu(page, 'File', 'New Branch…', 'New Branch');
    await page.fill('.dlg-overlay .git-branch-name', 'ana');
    return said(page, () => button(page, 'Create'));
  }, ['Branch ana made from main: the project is on it now; Push sends it to GitHub.'], { changes: false });
  const both = ['  src/traffic.fsm.json (changed)', '  src/traffic.vhd (changed)'];
  await s.act('The first transition: night && req', {}, () => setCond(page, FSM, 't1', 'night && req'), { want: { active: `fsm:${FSM}` }, lines: [] });
  await step(s, 'Commit… on ana', () => commit(page, 'Night only with a request'), ['Committed 0000000 on ana: 2 file(s).', ...both], { changes: false, expect: async () => same(cond(await disk(FSM)), 'night && req', 'ana\'s transition') });
  await step(s, 'Switch Branch…: main', async () => {
    await menu(page, 'File', 'Switch Branch…', 'Switch Branch');
    return said(page, () => button(page, 'Switch'));
  }, ['Switched to main: 2 file(s) changed.', '  src/traffic.fsm.json', '  src/traffic.vhd', ...CHANGED('Switch Branch', FSM, 'src/traffic.vhd')], {
    changes: false,
    // (the open state diagram main's too, #9468)
    expect: async () => same([cond(await disk(FSM)), await page.eval(() => window.Silinx.active.fsmEditor.getModel().transitions.find((t) => t.id === 't1').cond)], ['night', 'night'], 'main\'s transition, on the disk and in the open diagram'),
  });
  // (the diagram in front already: the project's state the same, its file changed, with no question)
  await s.act('The first transition: night && !req', {}, () => setCond(page, FSM, 't1', 'night && !req'), {
    changes: false, want: { active: `fsm:${FSM}` }, lines: [], expect: async () => same(cond(await disk(FSM)), 'night && !req', 'the transition typed'),
  });
  await step(s, 'Commit… on main', () => commit(page, 'Night only with no request'), ['Committed 0000000 on main: 2 file(s).', ...both], { changes: false });
  theirs('crossing', FSM, (t) => t.replace('"cond": "night"', '"cond": "night && done"'));
  const CONFLICT = `git pull: a conflict in ${FSM}: nothing was pulled, the project's files are as they were`;
  await step(s, 'Pull from GitHub: the same transition', pull, [`ERROR: ${CONFLICT}`, 'Hint: The same objects of a drawing changed here and on GitHub: choose mine or theirs for each, then Pull again.', CHANGED('Pull from GitHub', FSM)[0]], {
    errors: [`ERROR:Silinx - ${CONFLICT}`], expect: async () => same(cond(await disk(FSM)), 'night && !req', 'the transition as it was'),
  });
  // (the conflict's error gone from the Errors tab once the pull is done, #9332)
  await step(s, 'Resolve Conflicts: Theirs', async () => {
    await page.waitDialog((await tr(page, ['Resolve Conflicts']))[0]);
    await page.click('.dlg-overlay .git-conflict[data-id="transitions/t1"] .git-theirs input');
    const got = await said(page, () => button(page, 'Pull from GitHub'));
    await page.waitNoDialog();
    return got;
  }, ['Pulled into main: 2 file(s) changed.', '  src/traffic.fsm.json', '  src/traffic.vhd', `${FSM}: merged by its objects, its HDL made again.`, ...CHANGED('Pull from GitHub', FSM, 'src/traffic.vhd')], {
    expect: async () => same(cond(await disk(FSM)), 'night && done', 'their transition'),
  });
  await step(s, 'Push to GitHub', push, PUSHED, { changes: false });
}, { timeout: 400000 });

uiTest('usability: Merge Contribution… of a student\'s copy, then Undo Merge', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'Teacher', template: 'traffic-fpga', board: 'basys2' });
  const s = new BenchSession(page, env, { file: FILE, title: 'a contribution merged' });
  await s.start();
  const [trust] = await tr(page, ['Trust Project']);
  const f = flowActions(page, s.a), DFSM = `basys2/${FSM}`, DTIMER = `basys2/${TIMER}`;
  const zip = async (name, to) => { const x = path.join(tmp, to); fs.copyFileSync(await s.a.exportZip(name), x); return x; };
  const EXPORTED = (name) => [`Exported ${name}-silinx.zip: the whole Silinx project (silinx.json + all project files, 22 KB).`];
  const opened = { want: { name: 'Teacher' }, lines: ['Project "Teacher" opened (xc3s250e-4-cp132).'] };
  let given, back, files, got;
  await s.act('Open Project…: Teacher', {}, () => s.a.open('Teacher'), opened);
  await s.act('Export Project (.zip)…', {}, async () => { given = await zip('Teacher', 'given.zip'); }, { changes: false, lines: EXPORTED('Teacher') });
  await s.act('Import Project…: Ana', {}, () => s.a.importZip(given, 'Ana'), { want: { name: 'Ana' }, lines: ['Project "Ana" opened (xc3s250e-4-cp132).', IMPORTED('Ana', trust), 'Imported Silinx project \'Ana\' (6 source file(s), 3 other file(s)).'] });
  await s.act('Ana: the first transition night && req', {}, () => setCond(page, DFSM, 't1', 'night && req'), { want: { active: `fsm:${DFSM}` }, lines: [] });
  await s.act('Export Project (.zip)…', {}, async () => { back = await zip('Ana', 'back.zip'); }, { changes: false, lines: EXPORTED('Ana') });
  await s.act('Open Project…: Teacher', {}, () => s.a.open('Teacher'), opened);
  await s.act('Teacher: YELLOW_S 3', {}, async () => { await openFile(page, DTIMER); await f.replaceTyped('YELLOW_S : integer := 2;', 'YELLOW_S : integer := 3;'); }, { want: { active: `file:${DTIMER}` }, lines: [] });
  const now = async () => [cond(await readWs(env, 'Teacher', DFSM)), /YELLOW_S : integer := 3;/.test(await readWs(env, 'Teacher', DTIMER))];
  await s.act('Merge Contribution…', {}, async () => {
    await menu(page, 'Project', 'Merge Contribution…', 'Merge Contribution');
    await page.setFiles(PICK, [back]);
    await button(page, 'Compare');
    await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'the comparison' });
    files = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .merge-file')].map((r) => [r.dataset.path, r.querySelector('.merge-state').textContent]));
    got = await said(page, () => button(page, 'Merge'));
    await page.waitNoDialog();
  }, {
    changes: false, lines: null,
    expect: async () => {
      const [mine, them] = await tr(page, ['Changed here: kept', 'Changed there: taken']);
      same(files, [[DTIMER, mine], [DFSM, them], ['basys2/src/traffic.vhd', them]], 'the files that differ');
      // (its first line ends with the action Undo Merge; then the project's trust)
      same(got.length, 2, 'the merge\'s lines');
      if (RUN.lang === 'en') same(got, ['Merged back.zip into \'Teacher\' (three-way, through the ancestor the contribution carries): 2 file(s) written. Undo Merge', IMPORTED('Teacher', trust).replace('came from outside (imported)', 'had a contribution merged into it (Merge Contribution)')], 'the merge\'s lines');
      same(await now(), ['night && req', true], 'Ana\'s transition, the teacher\'s timer');
    },
  });
  await s.act('Undo Merge', {}, () => said(page, () => menu(page, 'Project', 'Undo Merge')), {
    changes: false, lines: ['Undid the last merge of \'Teacher\': 2 file(s) put back, 0 removed.'], expect: async () => same(await now(), ['night', true], 'the teacher\'s project as it was'),
  });
}, { timeout: 400000 });

uiTest('usability: a project open in two tabs: a change typed in one shown in the other', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabTabs', template: 'gates-fpga' });
  const s = new BenchSession(page, env, { file: FILE, title: 'two tabs' });
  await s.start();
  const TB = 'basys2/sim/tb_gates.vhd', opened = { want: { name: 'UsabTabs' }, lines: ['Project "UsabTabs" opened (xc3s250e-4-cp132).'] };
  await s.act('Open Project…', {}, () => s.a.open('UsabTabs'), opened);
  await s.act('Open tb_gates.vhd', {}, () => openFile(page, TB), { want: { active: `file:${TB}` }, lines: [] });
  const other = await env.newPage(undefined, { sibling: page });
  try {
    // (a new tab reopens the last project where the user was, its file in front: nothing to open in it)
    await other.waitFor((id) => window.Silinx.startupChecked && window.Silinx.project?.name === 'UsabTabs' && window.Silinx.active?.id === id, [`file:${TB}`], { what: 'the project reopened in the second tab', timeout: 30000 });
    const o = new BenchSession(other, env, { file: FILE, title: 'two tabs: the second' });
    await o.start();
    same([o.docs[0].name, o.docs[0].active, o.docs[0].diags], ['UsabTabs', `file:${TB}`, { errors: [], warnings: [] }], 'the second tab');
    const [line] = await o.trs(opened.lines);
    same((await other.eval(() => window.__console())).split('\n').filter((l) => l === line).length, 1, 'the project opened once in the second tab');
    const f = flowActions(other, o.a);
    const typed = async () => { await openFile(other, TB); await f.replaceTyped('ENTITY tb_gates IS', '-- two tabs\nENTITY tb_gates IS'); };
    await s.act('A comment typed in the second tab', {}, () => said(page, typed), {
      changes: false, lines: [`Changed in another tab: ${TB}.`, `${TB} reloaded: changed in another tab.`],
      expect: async () => {
        const text = await page.eval(() => window.Silinx.active.editor.getValue());
        same([text.includes('-- two tabs\nENTITY tb_gates IS'), text === await readWs(env, 'UsabTabs', TB), await other.eval(() => window.Silinx.active.editor.getValue()) === text], [true, true, true], 'the comment in both tabs and on the disk');
      },
    });
  } finally { await other.close?.(); }
}, { timeout: 200000 });
