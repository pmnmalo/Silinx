// UI: the drawings' diffs and conflicts (#3197, web/js/drawing-diff-view.js, web/js/git-resolve-dialog.js) in the server
// editions, against local bare repositories (test/ui/serve.js maps https://github.com/test/<repo> to one), the traffic
// example's state diagram. Commit…'s Compare: the drawing against the last commit, side by side in its editor's
// read-only mode, its moved and changed objects marked on both sides, the counts in the newer one's notice. A pull whose
// same object of the drawing changed on both sides: the ERROR in the console, then Resolve Conflicts (a choice missing
// said beside), Theirs chosen, pulled, the drawing merged, its HDL made again. History…'s Compare: the HDL file by its
// lines; two commits ticked (#9240): the files that differ between them, a drawing by its objects, one renamed, one
// binary, a project with one commit. In Portuguese. Both interfaces; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setupUi, uiTest, readWs, ROOT } from './harness.js';

let env, tmp, remotes;
const FSM = 'src/traffic.fsm.json';
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function bare(name) {
  const dir = path.join(remotes, `${name}.git`);
  fs.mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '--quiet', '--bare');
  sh(dir, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  const seed = path.join(tmp, 'seed', name);
  fs.cpSync(path.join(ROOT, 'examples', 'traffic-fpga'), seed, { recursive: true });
  sh(seed, 'init', '--quiet');
  sh(seed, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '--quiet', '-m', 'Starter');
  sh(seed, 'push', '--quiet', dir, 'main');
  return dir;
}
// another author's change of the drawing, pushed
function theirs(name, fn) {
  const dir = path.join(tmp, 'theirs', name);
  if (!fs.existsSync(dir)) sh(tmp, 'clone', '--quiet', path.join(remotes, `${name}.git`), dir);
  sh(dir, 'pull', '--quiet', '--no-rebase');
  const f = path.join(dir, FSM);
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  fn(m);
  fs.writeFileSync(f, `${JSON.stringify(m, null, 2)}\n`);
  sh(dir, 'commit', '--quiet', '-am', 'Theirs: t1');
  sh(dir, 'push', '--quiet');
}

before(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-ui-git-compare-')));
  remotes = path.join(tmp, 'remotes');
  fs.writeFileSync(path.join(tmp, 'gitconfig'), '[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n');
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: path.join(tmp, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', SILINX_UI_GIT_REMOTES: remotes });
  env = await setupUi();
});
after(async () => {
  await env?.teardown?.();
  delete process.env.SILINX_UI_GIT_REMOTES;
  fs.rmSync(tmp, { recursive: true, force: true });
});
const E = () => env;
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text);
const edit = async (page, fn) => {
  const m = JSON.parse(await readWs(env, page.project, FSM));
  fn(m);
  await page.eval(async (p, t) => { const { api } = await import('/js/api.js'); await api.writeFile(window.Silinx.project.name, p, t); }, FSM, `${JSON.stringify(m, null, 2)}\n`);
};
const t = (m, id) => m.transitions.find((x) => x.id === id);
// the drawings' HDL files checked as the app checks them once the folder is quiet after a change (web/js/drawing-check.js,
// #5872), and waited for: what it makes again (src/traffic.vhd from the drawing) is on disk before Commit…, on a slow
// page as on a fast one (#7178: a commit took it or not, by the page's speed)
const settled = (page) => page.eval(async () => { await (await import('/js/drawing-check.js')).checkProjectDrawings({ live: true }); });
const open = async (page, name) => {
  bare(name);
  page.project = name;
  await page.menu('File', 'Open from GitHub Repository…');
  await page.waitDialog('Open from GitHub Repository');
  await page.fill('.dlg-overlay .git-url', `https://github.com/test/${name}`);
  await page.dialogButton('Open');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [name], { what: `${name} open` });
  // (its Git commands enabled once its status is read, asked when it has opened)
  await page.waitFor(() => !!window.SilinxApp.S.git, [], { what: `${name}'s git status` });
};
// the compare document open: its panes' notices, what its marks select
const compareDoc = (page) => page.waitFor(() => {
  const d = window.SilinxApp.S.docs.find((x) => x.compare);
  const el = d && document.querySelector('.diff-split');
  if (!el || el.querySelectorAll('.diff-pane .gen-banner').length < 2) return null;
  return { id: d.id, banners: [...el.querySelectorAll('.diff-pane .gen-banner')].map((b) => b.textContent),
    // (its counts in the compare's status line, its last line, #8603)
    counts: el.parentElement.lastElementChild.matches('.doc-status') ? [...el.parentElement.lastElementChild.querySelectorAll('.ds-f')].map((f) => f.textContent).join(', ') : null,
    marked: ['before', 'after'].map((side) => [...el.querySelectorAll(`.diff-${side} [data-state], .diff-${side} [data-trans]`)].filter((e) => getComputedStyle(e).filter !== 'none').map((e) => e.dataset.state || e.dataset.trans).sort()),
    atEnd: [...el.querySelectorAll('.diff-pane .gen-banner')].every((b) => b === b.parentElement.lastElementChild || b.nextElementSibling?.classList.contains('tb-more')) };
}, [], { what: 'the compare document', timeout: 15000 });

uiTest('#3197 Compare (a drawing by its objects, an HDL file by its lines) and a pull\'s conflict in a drawing resolved object by object', E, async (page) => {
  await open(page, 'lights');
  // Commit…'s Compare: the drawing against the last commit
  await edit(page, (m) => { m.states[0].x += 40; t(m, 't2').cond = 'night and req'; });
  // (an HDL file written by hand, not one made from a drawing: the check makes those again, #7178)
  const timer = await readWs(env, 'lights', 'src/timer.vhd');
  await page.eval(async (x) => { const { api } = await import('/js/api.js'); await api.writeFile(window.Silinx.project.name, 'src/timer.vhd', x); }, `${timer}-- night\n`);
  await settled(page);
  await page.waitFor(() => !!document.querySelector('#hier .git-mark'), [], { what: 'a mark' });
  await page.menu('File', 'Commit…');
  await page.waitDialog('Commit');
  await page.click(`.dlg-overlay .git-compare[data-path="${FSM}"]`);
  await page.waitNoDialog();
  const c = await compareDoc(page);
  assert.equal(c.banners[0].replace(/[0-9a-f]{7}/, 'X'), 'Read-only, as it was in the commit X');
  assert.deepEqual([c.banners[1], c.counts], ['Read-only, as it is now', '0 added, 0 removed, 2 moved or changed']);
  assert.deepEqual(c.marked, [['s1', 't2'], ['s1', 't2']]);
  assert.ok(c.atEnd, 'the notices at the right end of the toolbars');
  // committed; another author changed the same transition: the pull stops, then the conflict is resolved
  await page.menu('File', 'Commit…');
  await page.waitDialog('Commit');
  await page.fill('.dlg-overlay .git-message', 'Night');
  await page.dialogButton('Commit');
  await page.waitNoDialog();
  await page.waitConsole(/Committed [0-9a-f]{7} on main: 4 file\(s\)\.\n {2}\.gitignore \(new\)\n {2}src\/timer\.vhd \(changed\)\n {2}src\/traffic\.fsm\.json \(changed\)\n {2}src\/traffic\.vhd \(changed\)/);
  await page.menu('File', 'Push to GitHub');
  await page.waitConsole(/Pushed main to local\/lights\./);
  theirs('lights', (m) => { t(m, 't1').cond = 'night or req'; });
  await edit(page, (m) => { t(m, 't1').cond = 'not night'; });
  await settled(page);
  await page.waitFor(() => !!document.querySelector('#hier .git-mark'), [], { what: 'a mark' });
  await page.menu('File', 'Commit…');
  await page.waitDialog('Commit');
  await page.fill('.dlg-overlay .git-message', 'Mine: t1');
  await page.dialogButton('Commit');
  await page.waitNoDialog();
  await page.waitConsole(/Committed [0-9a-f]{7} on main: 2 file\(s\)\.\n {2}src\/traffic\.fsm\.json \(changed\)\n {2}src\/traffic\.vhd \(changed\)/);
  await page.menu('File', 'Pull from GitHub');
  await page.waitConsole(/ERROR: git pull: a conflict in src\/traffic\.fsm\.json: nothing was pulled, the project's files are as they were\nHint: The same objects of a drawing changed here and on GitHub: choose mine or theirs for each, then Pull again\./);
  await page.waitDialog('Resolve Conflicts');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .git-conflict')].map((l) => l.textContent.replace(/\s+/g, ' ').trim())),
    ['transitions t1 Mine (changed (cond)) Theirs (changed (cond))']);
  await page.dialogButton('Pull from GitHub');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-resolve-error').textContent), 'Choose Mine or Theirs for 1 object(s) more.');
  await page.click('.dlg-overlay .git-conflict[data-id="transitions/t1"] .git-theirs input');
  await page.dialogButton('Pull from GitHub');
  await page.waitNoDialog();
  await page.waitConsole(/Pulled into main: \d+ file\(s\) changed\.[\s\S]*\nsrc\/traffic\.fsm\.json: merged by its objects, its HDL made again\./);
  const m = JSON.parse(await readWs(env, 'lights', FSM));
  assert.equal(t(m, 't1').cond, 'night or req');
  assert.equal(t(m, 't2').cond, 'night and req');
  // History…'s Compare: the HDL file written by hand in the first commit after the starter, by its lines
  await page.menu('File', 'History…');
  await page.waitDialog('History');
  const night = await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .git-commit')].find((x) => x.querySelector('.git-subject').textContent === 'Night')?.dataset.commit, [], { what: 'the commit Night' });
  await page.click(`.dlg-overlay .git-commit[data-commit="${night}"] .git-compare[data-path="src/timer.vhd"]`);
  await page.waitNoDialog();
  const text = await page.waitFor(() => { const tb = document.querySelector('.diff-text'); return tb && { rows: tb.querySelectorAll('tbody tr').length, changed: tb.querySelectorAll('tbody tr:not(.diff-same)').length, bar: document.querySelector('.diff-bar').textContent, status: document.querySelector('.doc:not([hidden]) .doc-status .diff-counts')?.textContent }; }, [], { what: 'the HDL compare' });
  assert.ok(text.rows > 20, JSON.stringify(text));
  assert.equal(text.changed, 1);
  // (its toolbar the read-only notice alone, the count in its status line, #8603)
  assert.deepEqual([text.bar, text.status], ['Read-only', '1 line(s) changed']);
  assert.deepEqual(warnings(page), []);
}, { timeout: 150000 });

// History…'s two commits (#9240): what its list says, once it holds a file or says there is none
const between = (page) => page.waitFor(() => {
  const el = document.querySelector('.dlg-overlay .git-between');
  if (!el || (!el.querySelector('li') && !/^(No file|Nenhum)/.test(el.textContent))) return null;
  return { text: el.querySelector('.hint').textContent, files: [...el.querySelectorAll('li')].map((li) => li.textContent) };
}, [], { what: 'the files that differ' });
const tick = (page, commit) => page.click(`.dlg-overlay .git-commit[data-commit="${commit}"] .git-pick`);
const ticked = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .git-commit')].filter((c) => c.querySelector('.git-pick').checked).map((c) => c.querySelector('.git-subject').textContent));

uiTest('#9240 History…: two commits ticked, the files that differ between them, a drawing by its objects; a rename, a deletion, a binary file, one commit; Portuguese', E, async (page) => {
  await open(page, 'weeks');
  const dir = path.join(env.server.workspace, 'weeks');
  // one commit: nothing to tick
  await page.menu('File', 'History…');
  await page.waitDialog('History');
  assert.deepEqual(await page.eval(() => [document.querySelectorAll('.dlg-overlay .git-commit').length, document.querySelectorAll('.dlg-overlay .git-pick, .dlg-overlay .git-between').length]), [1, 0]);
  await page.dialogButton('Close');
  await page.waitNoDialog();
  // three weeks' commits, by git itself: the drawing moved, then its transition changed; a file renamed, one deleted
  // (these files alone: the page makes the drawing's HDL again when it sees the drawing changed)
  const commit = (message, files, fn) => { fn(); sh(dir, 'add', '-A', '--', ...files); sh(dir, 'commit', '--quiet', '-m', message); return sh(dir, 'rev-parse', 'HEAD').trim(); };
  const change = (fn) => { const f = path.join(dir, FSM); const m = JSON.parse(fs.readFileSync(f, 'utf8')); fn(m); fs.writeFileSync(f, `${JSON.stringify(m, null, 2)}\n`); };
  const first = sh(dir, 'rev-parse', 'HEAD').trim();
  const week1 = commit('Week 1', [FSM, 'notes.txt', 'logo.png'], () => { change((m) => { m.states[0].x += 40; }); fs.writeFileSync(path.join(dir, 'notes.txt'), 'one\ntwo\nthree\nfour\n'); fs.writeFileSync(path.join(dir, 'logo.png'), Buffer.from([0x89, 0, 1])); });
  const week2 = commit('Week 2', [FSM, 'notes.txt', 'log.txt'], () => { change((m) => { t(m, 't2').cond = 'night and req'; }); fs.renameSync(path.join(dir, 'notes.txt'), path.join(dir, 'log.txt')); fs.appendFileSync(path.join(dir, 'log.txt'), 'five\n'); });
  const week3 = commit('Week 3', ['logo.png'], () => { fs.writeFileSync(path.join(dir, 'logo.png'), Buffer.from([0x89, 0, 2])); });
  const s = (c) => c.slice(0, 7);
  await page.menu('File', 'History…');
  await page.waitDialog('History');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .git-commit').length === 4, [], { what: 'the commits' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-between').textContent), 'Tick two commits to compare a file between them.');
  // the newer ticked first: the older one first all the same
  await tick(page, week3); await tick(page, first);
  let b = await between(page);
  assert.equal(b.text.replace(/\(\d{4}-\d\d-\d\d\)/g, '(D)'), `3 file(s) differ from ${s(first)} (D) to ${s(week3)} (D):`);
  assert.deepEqual(b.files, ['log.txt (new) Compare', 'logo.png (new) Compare', `${FSM} (changed) Compare`]);
  // a third ticked: the first ticked no longer is
  await tick(page, week1);
  await page.waitFor((w) => document.querySelector('.dlg-overlay .git-between .hint').textContent.includes(` to ${w} `), [s(week1)], { what: 'the other pair' });
  assert.deepEqual(await ticked(page), ['Week 1', 'Starter']);
  await tick(page, first); await tick(page, week2);
  await page.waitFor((w) => document.querySelector('.dlg-overlay .git-between .hint').textContent.includes(` to ${w} `) && document.querySelector('.dlg-overlay .git-between li'), [s(week2)], { what: 'weeks 1 and 2' });
  assert.deepEqual((await between(page)).files, ['log.txt (renamed from notes.txt) Compare', `${FSM} (changed) Compare`]);
  await page.click('.dlg-overlay .git-between .git-compare[data-path="log.txt"]');
  await page.waitNoDialog();
  assert.deepEqual(await page.waitFor(() => { const tb = document.querySelector('.diff-text'); return tb && [[...tb.querySelectorAll('thead th')].map((x) => x.textContent), tb.querySelectorAll('tbody tr:not(.diff-same)').length]; }, [], { what: 'the renamed file compared' }),
    [[`as notes.txt was in the commit ${s(week1)}`, `as it was in the commit ${s(week2)}`], 1]);
  // the drawing over three weeks, in Portuguese: by its objects, both weeks' changes
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.menu('Ficheiro', 'Histórico…');
  await page.waitDialog('Histórico');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-between').textContent), 'Marque dois commits para comparar um ficheiro entre eles.');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-pick').title), 'Comparar este commit com outro');
  await tick(page, first); await tick(page, week3);
  b = await between(page);
  assert.match(b.text, /^3 ficheiro\(s\) diferente\(s\) de [0-9a-f]{7} \(.+\) para [0-9a-f]{7} \(.+\):$/);
  assert.ok(b.files.includes(`${FSM} (alterado) Comparar`), b.files.join('\n'));
  await page.click(`.dlg-overlay .git-between .git-compare[data-path="${FSM}"]`);
  await page.waitNoDialog();
  const c = await compareDoc(page);
  assert.deepEqual([c.banners, c.counts], [[`Só de leitura, como era no commit ${s(first)}`, `Só de leitura, como era no commit ${s(week3)}`], '0 acrescentado(s), 0 removido(s), 2 movido(s) ou alterado(s)']);
  assert.deepEqual(c.marked, [['s1', 't2'], ['s1', 't2']]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // a binary file: said in the console, nothing opened
  await page.menu('File', 'History…');
  await page.waitDialog('History');
  await tick(page, week2); await tick(page, week3);
  assert.deepEqual((await between(page)).files, ['logo.png (changed) Compare']);
  await page.click('.dlg-overlay .git-between .git-compare[data-path="logo.png"]');
  await page.waitNoDialog();
  await page.waitConsole(/ERROR: 'logo\.png' in the commit [0-9a-f]{7} is not a text file: it is neither shown nor compared/);
  assert.deepEqual(warnings(page), []);
}, { timeout: 150000 });

// #9812 regression: compared with the commit listed next, the other side's after a merge
uiTest('#9812 History…: after a merge, a commit\'s own Compare is with its first parent, not the other side\'s commit listed next', E, async (page) => {
  await open(page, 'sides');
  const dir = path.join(env.server.workspace, 'sides'), day = (n) => ({ GIT_AUTHOR_DATE: `2030-01-0${n}T10:00:00Z`, GIT_COMMITTER_DATE: `2030-01-0${n}T10:00:00Z` });
  const git = (n, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...day(n) } }).trim();
  const commit = (n, file, text, message) => { fs.writeFileSync(path.join(dir, file), text); git(n, 'add', '--', file); git(n, 'commit', '--quiet', '-m', message); return git(n, 'rev-parse', 'HEAD'); };
  const first = git(1, 'rev-parse', 'HEAD');
  const ana1 = commit(1, 'ana.txt', 'one\n', 'Ana 1');
  git(2, 'switch', '--quiet', '-c', 'rui', first);
  commit(2, 'rui.txt', 'rui\n', 'Rui');
  git(3, 'switch', '--quiet', 'main');
  const ana2 = commit(3, 'ana.txt', 'one\ntwo\n', 'Ana 2');
  git(4, 'merge', '--quiet', '--no-ff', '-m', 'Merge', 'rui');
  await page.menu('File', 'History…');
  await page.waitDialog('History');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .git-commit .git-subject')].map((x) => x.textContent)), ['Merge', 'Ana 2', 'Rui', 'Ana 1', 'Starter']);
  await page.click(`.dlg-overlay .git-commit[data-commit="${ana2}"] .git-compare[data-path="ana.txt"]`);
  await page.waitNoDialog();
  assert.deepEqual(await page.waitFor(() => { const tb = document.querySelector('.diff-text'); return tb && [[...tb.querySelectorAll('thead th')].map((x) => x.textContent), tb.querySelectorAll('tbody tr:not(.diff-same)').length]; }, [], { what: 'the comparison' }),
    [[`as it was in the commit ${ana1.slice(0, 7)}`, `as it was in the commit ${ana2.slice(0, 7)}`], 1]);
  assert.deepEqual(warnings(page), []);
}, { timeout: 90000 });

uiTest('#3197 Compare and Resolve Conflicts in Portuguese', E, async (page) => {
  await open(page, 'luzes');
  await edit(page, (m) => { m.states[1].x += 30; });
  await page.waitFor(() => !!document.querySelector('#hier .git-mark'), [], { what: 'a mark' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.menu('Ficheiro', 'Registar (Commit)…');
  await page.waitDialog('Registar (Commit)');
  assert.equal(await page.eval((f) => document.querySelector(`.dlg-overlay .git-compare[data-path="${f}"]`).textContent, FSM), 'Comparar');
  await page.click(`.dlg-overlay .git-compare[data-path="${FSM}"]`);
  await page.waitNoDialog();
  const c = await compareDoc(page);
  assert.deepEqual([c.banners[1], c.counts], ['Só de leitura, como está agora', '0 acrescentado(s), 0 removido(s), 1 movido(s) ou alterado(s)']);
  // the dialog of the conflicts, in Portuguese
  const shown = page.eval(async () => (await import('/js/git-resolve-dialog.js')).resolveDialog([{ path: 'src/traffic.fsm.json', kind: 'fsm', conflicts: [{ id: 'transitions/t1', label: 'transitions t1', mine: 'changed (cond)', theirs: 'changed (cond)' }] }]));
  await page.waitDialog('Resolver Conflitos');
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .hint').textContent, [...document.querySelectorAll('.dlg-overlay .git-side')].map((l) => l.textContent.replace(/\s+/g, ' ').trim())]),
    ['1 objeto(s) alterado(s) aqui e no GitHub: escolha a versão que cada um mantém. O resto de cada desenho junta-se por si.', ['O meu (changed (cond))', 'O deles (changed (cond))']]);
  await page.dialogButton('Receber do GitHub (Pull)');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-resolve-error').textContent), 'Escolha O meu ou O deles para mais 1 objeto(s).');
  await page.dialogButton('Cancelar');
  assert.equal(await shown, null);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(warnings(page), []);
});
