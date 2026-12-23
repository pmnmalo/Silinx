// UI: git in the browser edition (#3196, web/js/git-browser.js), through GitHub's REST API: the site (test/ui/site-lib.js)
// with a stand-in for GitHub on its own origin (test/fake-github.mjs; the page pointed at it by SILINX_GITHUB, as
// web/js/github-app.js reads it), no network. File ▸ Open from GitHub Repository… (a public repository with no sign-in; a
// private one refused, its hint the sign-in); Sign in with GitHub… (the device flow: the code shown, authorized on
// "GitHub"); the Design pane's marks; Commit and Push… (several files in one commit, pushed at once: no Push in the menu);
// Pull from GitHub (an open document read again); a rejected commit and a conflict as ERROR lines with their hint;
// History… and a file as it was, two commits compared (#9240); Sign out of GitHub; the token never in a URL nor in the console, kept in the browser's
// storage (Remember me, the default), or in this tab's when unticked (#3356; the device flow's scope: the private
// repositories when asked). In Portuguese; with no relay nor OAuth App set up, the sign-in with a pasted token (its steps, a refusal).
// GitHub Checks (#3194): none yet, the hint after a push, queued, the verdicts. The open documents after Switch Branch…
// and Merge Branch… (#9468), and after a pull that deletes their files (#9524). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';
import { buildSite } from './site-lib.js';
import { fakeGitHub } from '../fake-github.mjs';
import { ruisFiles, documentsFollowBranch } from './branch-docs.js';

const BLINKY = path.join(ROOT, 'examples', 'blinky-fpga');
const filesOf = (dir, base = '') => Object.fromEntries(fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((e) => {
  const rel = base ? `${base}/${e.name}` : e.name;
  return e.isDirectory() ? Object.entries(filesOf(dir, rel)) : [[rel, fs.readFileSync(path.join(dir, rel), 'utf8')]];
}));

let env, site, gh;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  gh = fakeGitHub({ interval: 1 });
  site = await buildSite(env.tmp, { route: (req, res, body) => gh.route('/fake-github')(req, res, body) });
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

const boot = async (page, { clientId = gh.clientId } = {}) => {
  await page.goto(`${site.url}index.html`);
  await page.booted({ startup: true, what: 'site boot', timeout: 60000 });
  await page.eval((u, id) => { window.SILINX_GITHUB = { api: u, login: u, clientId: id }; }, `${site.url}fake-github`, clientId);
};
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text);
const marks = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.querySelector('.git-mark'))
  .map((r) => `${r.querySelector('.lbl').textContent} ${r.querySelector('.git-mark').textContent}`));
// a file changed in its editor and saved, as the user does
const edit = async (page, rel, text) => {
  await page.eval((f) => window.SilinxApp.openFile(f), rel);
  await page.waitFor((f) => !!window.SilinxApp.S.docs.find((d) => d.path === f)?.editor, [rel], { what: `${rel} open` });
  await page.eval(async (f, t) => { window.SilinxApp.S.docs.find((d) => d.path === f).editor.setValue(t); await window.SilinxApp.saveAll(); }, rel, text);
};
// a menu's item in Portuguese: by its English label, the harness running it from the menus' definitions (the Silinx
// interface hides File; the single file has no i18n module)
const ptMenu = (page, en) => page.menu('Ficheiro', en);
const openRepo = async (page, url) => {
  await page.menu('File', 'Open from GitHub Repository…');
  await page.waitDialog('Open from GitHub Repository');
  await page.fill('.dlg-overlay .git-url', url);
  await page.dialogButton('Open');
  await page.waitNoDialog();
};
const commit = async (page, message) => {
  await page.menu('File', 'Commit and Push…');
  await page.waitDialog('Commit and Push');
  await page.fill('.dlg-overlay .git-message', message);
  await page.dialogButton('Commit and Push');
  await page.waitNoDialog();
};

uiTest('#3196 the browser edition: Open from GitHub Repository…, Sign in with GitHub…, the marks, Commit and Push…, Pull, a rejection and a conflict, History…', E, async (page) => {
  gh.seed('pmalo/lab1', filesOf(BLINKY));
  gh.seed('pmalo/secret', filesOf(BLINKY), { private: true });
  await boot(page);
  // the user's repositories (#4653), signed out: not listed, the console says why and how
  const repoStatus = () => page.eval(() => document.querySelector('.dlg-overlay .git-repos-status')?.textContent || '');
  await page.menu('File', 'Open from GitHub Repository…');
  await page.waitDialog('Open from GitHub Repository');
  await page.waitFor(() => /not listed/.test(document.querySelector('.dlg-overlay .git-repos-status')?.textContent || ''), [], { what: 'the list\'s status' });
  assert.equal(await repoStatus(), 'Your GitHub repositories are not listed (the console says why): type the address.');
  await page.waitConsole(/Your repositories are not listed: not signed in to GitHub\.\nHint: Sign in with GitHub… lists them \(a Classroom assignment's with your private repositories included\); or type the repository's address\./);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // a public repository: no sign-in needed
  await openRepo(page, 'https://github.com/pmalo/lab1');
  await page.waitFor(() => window.Silinx.project?.name === 'lab1' && document.querySelector('#hier .row'), [], { what: 'lab1 open' });
  await page.waitConsole(/Project 'lab1' opened from the GitHub repository pmalo\/lab1\./);
  await page.waitConsole(/Project "lab1" .*AMD Vivado, Intel Quartus Prime and programming a board or a PROM run only once you trust it/);
  assert.deepEqual(await marks(page), []);
  // the menu: Commit and Push… (no Push), Sign in with GitHub…
  await assert.rejects(page.menu('File', 'Push to GitHub'), /no item 'Push to GitHub' in menu 'File'/);
  await page.closeMenus();
  // a private one, signed out: refused, its hint the sign-in
  await openRepo(page, 'https://github.com/pmalo/secret');
  await page.waitConsole(/ERROR: GitHub has no such repository, or your account cannot see it\nHint: Check the repository's address, and that your GitHub account can see it \(a private repository needs the sign-in\)\. Sign in with GitHub first/);
  // Sign in with GitHub…: the code shown, authorized on GitHub, the dialog closed
  await page.menu('File', 'Sign in with GitHub…');
  await page.waitDialog('Sign in with GitHub');
  // (#3356: first what it asks for: the private repositories ticked, Remember me (ticked by default) unticked)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay input[type=checkbox]')].map((c) => [c.className, c.checked])), [['git-private', false], ['git-remember', true]]);
  await page.click('.dlg-overlay .git-private');
  await page.click('.dlg-overlay .git-remember');
  await page.dialogButton('Get a Code');
  await page.waitFor(() => /^WDJB-\d{4}$/.test(document.querySelector('.dlg-overlay .git-user-code')?.textContent || ''), [], { what: 'the code' });
  const code = await page.eval(() => document.querySelector('.dlg-overlay .git-user-code').textContent);
  assert.deepEqual(await page.eval(() => { const a = document.querySelector('.dlg-overlay .git-verify'); return [a.href, a.target, a.rel]; }), ['https://github.com/login/device', '_blank', 'noopener noreferrer']);
  gh.authorize(code);
  await page.waitNoDialog({ timeout: 15000 });
  await page.waitConsole(/Signed in to GitHub: the sign-in is kept in this tab until it is closed \(Sign out of GitHub forgets it\)\./);
  assert.deepEqual(gh.scopes(), ['repo gist']);
  // the user's repositories listed (#4653), the last pushed first; one picked: its address in the field
  await page.menu('File', 'Open from GitHub Repository…');
  await page.waitDialog('Open from GitHub Repository');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .git-repo').length === 2, [], { what: 'the repositories' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .git-repo')].map((li) => li.textContent)), ['pmalo/secret(private)', 'pmalo/lab1']);
  assert.equal(await repoStatus(), '2 of your 2 GitHub repositories, the most recently pushed first:');
  await page.click('.dlg-overlay .git-repo[data-repo="pmalo/secret"]');
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .git-url').value, document.querySelector('.dlg-overlay .git-name').value]), ['https://github.com/pmalo/secret', 'secret']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // the private repository now opens
  await openRepo(page, 'https://github.com/pmalo/secret');
  await page.waitConsole(/Project 'secret' opened from the GitHub repository pmalo\/secret\./);
  await page.eval(() => window.SilinxApp.openProject('lab1'));
  await page.waitFor(() => window.Silinx.project?.name === 'lab1' && document.querySelector('#hier .row'), [], { what: 'lab1 again' });
  // a change: its row marked; Commit and Push…: one commit on GitHub, the marks gone
  const counter = gh.filesAt('pmalo/lab1', 'main')['src/counter.v'];
  await edit(page, 'src/counter.v', `${counter}// changed\n`);
  await page.waitFor(() => !!document.querySelector('#hier .git-mark'), [], { what: 'a mark' });
  assert.deepEqual(await marks(page), ['lab1 M', 'u_pre : prescaler M']);
  const before = gh.head('pmalo/lab1');
  await commit(page, 'Counter changed');
  await page.waitConsole(/Committed [0-9a-f]{7} on main: 1 file\(s\)\.\n {2}src\/counter\.v \(changed\)\nPushed main to pmalo\/lab1\./);
  await page.waitFor(() => !document.querySelector('#hier .git-mark'), [], { what: 'the marks gone' });
  assert.deepEqual(gh.commitOf('pmalo/lab1', gh.head('pmalo/lab1')).parents, [before]);
  assert.equal(gh.filesAt('pmalo/lab1', 'main')['src/counter.v'], `${counter}// changed\n`);
  assert.ok(gh.filesAt('pmalo/lab1', 'main')['.gitignore'].startsWith('# Silinx'));
  // another author's commit: Pull from GitHub brings it; the open document read again
  await page.eval(() => window.SilinxApp.openFile('src/sevenseg.v'));
  gh.commitFiles('pmalo/lab1', { 'src/sevenseg.v': '// theirs\n' }, { message: 'Theirs: sevenseg', author: 'teammate' });
  await page.menu('File', 'Pull from GitHub');
  await page.waitConsole(/Pulled into main: 1 file\(s\) changed\.\n {2}src\/sevenseg\.v/);
  await page.waitFor(() => window.SilinxApp.S.docs.find((d) => d.path === 'src/sevenseg.v')?.editor.getValue() === '// theirs\n', [], { what: 'sevenseg read again' });
  // a commit GitHub rejects (its branch moved), then a conflict: their ERROR lines and hints; the file as it was
  gh.commitFiles('pmalo/lab1', { 'src/sevenseg.v': '// theirs again\n' }, { message: 'Theirs again', author: 'teammate' });
  await edit(page, 'src/sevenseg.v', '// mine\n');
  await page.waitFor(() => !!document.querySelector('#hier .git-mark'), [], { what: 'a mark' });
  await commit(page, 'Mine');
  await page.waitConsole(/ERROR: git push: rejected by GitHub \(fetch first\)\nHint: GitHub has commits that this project does not: Pull first, then Push again\./);
  await page.menu('File', 'Pull from GitHub');
  await page.waitConsole(/ERROR: git pull: a conflict in src\/sevenseg\.v: nothing was pulled, the project's files are as they were\nHint: The same lines of a file changed here and on GitHub: choose mine, theirs or both for each conflict, or write its lines, then Pull again\./);
  // (the merge view opens, #4214: cancelled, nothing pulled)
  await page.waitFor(() => !!document.querySelector('.merge-view .merge-choice[data-id=h1]'), [], { what: 'the merge view' });
  await page.click('.merge-bar [data-cmd=cancel]');
  await page.waitFor(() => !document.querySelector('.merge-view'), [], { what: 'the merge view closed' });
  assert.equal(await page.eval(() => window.SilinxApp.S.docs.find((d) => d.path === 'src/sevenseg.v').editor.getValue()), '// mine\n');
  // History…: the commits, the newest first; a file of the first opens as it was, read only
  await page.menu('File', 'History…');
  await page.waitDialog('History');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .git-commit').length === 4, [], { what: 'the commits' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .git-commit .git-subject')].map((e) => e.textContent)), ['Theirs again', 'Theirs: sevenseg', 'Counter changed', 'Initial commit']);
  const first = await page.eval(() => document.querySelector('.dlg-overlay .git-commit:last-child').dataset.commit);
  await page.click('.dlg-overlay .git-commit:last-child a[data-path="src/counter.v"]');
  await page.waitNoDialog();
  const id = `git:${first}:src/counter.v`;
  await page.waitFor((i) => !!window.SilinxApp.S.docs.find((d) => d.id === i)?.editor, [id], { what: 'the file as it was' });
  assert.equal(await page.eval((i) => window.SilinxApp.S.docs.find((d) => d.id === i).editor.getValue(), id), counter);
  assert.equal(await page.eval((i) => window.SilinxApp.S.docs.find((d) => d.id === i).editor.readOnly(), id), true);
  // two commits ticked (#9240): the files that differ between them, by GitHub's API, one compared by its lines
  await page.menu('File', 'History…');
  await page.waitDialog('History');
  await page.click('.dlg-overlay .git-commit:first-child .git-pick');
  await page.click('.dlg-overlay .git-commit:last-child .git-pick');
  const files = await page.waitFor(() => { const l = [...document.querySelectorAll('.dlg-overlay .git-between li')].map((e) => e.textContent); return l.length && l; }, [], { what: 'the files that differ' });
  assert.ok(files.includes('src/counter.v (changed) Compare') && files.includes('src/sevenseg.v (changed) Compare'), files.join('\n'));
  await page.click('.dlg-overlay .git-between .git-compare[data-path="src/counter.v"]');
  await page.waitNoDialog();
  assert.deepEqual(await page.waitFor(() => { const h = [...document.querySelectorAll('.diff-text thead th')].map((e) => e.textContent.replace(/[0-9a-f]{7}$/, 'X')); return h.length && h; }, [], { what: 'the comparison' }), ['as it was in the commit X', 'as it was in the commit X']);
  // the token: in this tab's storage only (not remembered), never in a URL, never in the console
  assert.deepEqual(await page.eval(() => [sessionStorage.getItem('silinx.github-token'), localStorage.getItem('silinx.github-token')]), [gh.token, null]);
  for (const r of gh.requests) assert.ok(!r.url.includes(gh.token), r.url);
  assert.ok(gh.requests.some((r) => r.headers.authorization === `Bearer ${gh.token}`));
  assert.ok(!(await page.eval(() => window.__console())).includes(gh.token));
  // Sign out of GitHub: asked first (#4256), then forgotten; the menu offers the sign-in again
  await page.menu('File', 'Sign out of GitHub');
  await page.waitDialog('Sign out of GitHub');
  await page.dialogButton('Sign Out');
  await page.waitConsole(/Signed out of GitHub: this browser no longer keeps the sign-in, whose authorization stays on GitHub until it is revoked at https:\/\/github\.com\/settings\/applications\./);
  assert.deepEqual(await page.eval(() => [sessionStorage.getItem('silinx.github-token'), localStorage.getItem('silinx.github-token')]), [null, null]);
  await page.menu('File', 'Sign in with GitHub…');
  await page.waitDialog('Sign in with GitHub');
  await page.dialogButton('Cancel');
  await page.waitConsole(/The GitHub sign-in was cancelled\./);
  assert.deepEqual(warnings(page), []);
}, { url: () => 'about:blank', timeout: 240000 });

uiTest('#3196 the browser edition in Portuguese: the Git commands; Store Project in a GitHub Repository… on an empty repository, its first commit; the sign-in with a pasted token', E, async (page) => {
  gh.seed('pmalo/fresh');
  await boot(page);
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Fresh');
  await page.fill('.dlg-overlay .wiz-main select', 'gates-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board, chosen: the example's no longer set, #7930)
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Fresh' && document.querySelector('#hier .row'), [], { what: 'Fresh open' });
  // in Portuguese (the project reopened)
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await boot(page, { clientId: 'REPLACE-ME-with-the-client-ID-of-Silinx-GitHub-OAuth-App' });
  await page.waitFor(() => document.documentElement.lang === 'pt' && window.Silinx.project?.name === 'Fresh', [], { what: 'Portuguese, Fresh' });
  // (signed in already: this browser keeps the sign-in)
  await page.eval((t) => localStorage.setItem('silinx.github-token', t), gh.token);
  // not a repository yet: Registar e Enviar disabled
  await assert.rejects(ptMenu(page, 'Commit and Push…'), /menu item 'Ficheiro ▸ Commit and Push…' is disabled$/);
  await ptMenu(page, 'Store Project in a GitHub Repository…');
  await page.waitDialog('Guardar o Projeto num Repositório GitHub');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .form-grid label').textContent), 'Repositório do GitHub (um vazio: para onde vão os commits):');
  // (the browser edition's repository is GitHub's: its address required)
  await page.dialogButton('Inicializar');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-url-error').textContent), 'não é o endereço de um repositório do GitHub: (none)');
  await page.fill('.dlg-overlay .git-url', 'https://github.com/pmalo/fresh');
  await page.dialogButton('Inicializar');
  await page.waitNoDialog();
  await page.waitConsole(/Repository made for 'Fresh', its remote https:\/\/github\.com\/pmalo\/fresh\./);
  await page.waitFor(() => !!document.querySelector('#hier .git-mark'), [], { what: 'the marks' });
  assert.ok((await marks(page)).every((m) => / N$/.test(m)), (await marks(page)).join(' | '));
  // the first commit: the project's files and Silinx's .gitignore, on the empty repository
  await ptMenu(page, 'Commit and Push…');
  await page.waitDialog('Registar e Enviar (Commit e Push)');
  await page.fill('.dlg-overlay .git-message', 'Primeiro');
  await page.dialogButton('Registar e Enviar (Commit e Push)');
  await page.waitNoDialog();
  await page.waitConsole(/Committed [0-9a-f]{7} on main: \d+ file\(s\)\.[\s\S]*\nPushed main to pmalo\/fresh\./);
  await page.waitFor(() => !document.querySelector('#hier .git-mark'), [], { what: 'the marks gone' });
  assert.deepEqual(Object.keys(gh.filesAt('pmalo/fresh', 'main')).sort(), ['.gitignore', 'basys2/constraints/gates.ucf', 'basys2/sim/tb_gates.vhd', 'basys2/src/gates.sch.json', 'basys2/src/gates.vhd', 'bench.circ.json', 'silinx.json']);
  await ptMenu(page, 'Sign out of GitHub');
  await page.waitDialog('Terminar sessão no GitHub');
  await page.dialogButton('Terminar Sessão');
  await page.waitConsole(/Signed out of GitHub/);
  // no OAuth App nor relay set up (the placeholders): the sign-in is a pasted token, its steps and permissions said
  await ptMenu(page, 'Sign in with GitHub…');
  await page.waitDialog('Iniciar sessão no GitHub');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .git-token-steps li')].map((l) => l.textContent)), [
    'Abra a página do GitHub para um novo token: https://github.com/settings/personal-access-tokens/new',
    'Acesso aos repositórios: Only select repositories (os que vai abrir no Silinx).',
    'Permissões dos repositórios: Contents, Read and write (Metadata, Read-only, vem com ela).',
    'Permissões dos repositórios: Actions e Commit statuses, Read-only (para as Verificações do GitHub).',   // (#4237)
    'Permissões da conta: Gists, Read and write (para as ligações curtas de Partilhar Projeto).',
    'Gere o token, copie-o e cole-o aqui.']);
  assert.deepEqual(await page.eval(() => { const a = document.querySelector('.dlg-overlay .git-new-token'); return [a.target, a.rel, document.querySelector('.dlg-overlay .git-token').type]; }), ['_blank', 'noopener noreferrer', 'password']);
  // (not a token; one GitHub refuses: said beside the field, nothing kept)
  await page.fill('.dlg-overlay .git-token', 'not a token');
  await page.dialogButton('Iniciar Sessão');
  await page.waitFor(() => /^that is not a GitHub token/.test(document.querySelector('.dlg-overlay .git-token-error').textContent), [], { what: 'the token\'s error' });
  await page.fill('.dlg-overlay .git-token', 'github_pat_11AAAAAAA0_refusedrefusedrefused');
  await page.dialogButton('Iniciar Sessão');
  await page.waitFor(() => /^GitHub refused the sign-in \(Bad credentials\): GitHub refused this token/.test(document.querySelector('.dlg-overlay .git-token-error').textContent), [], { what: 'the refusal' });
  assert.deepEqual(await page.eval(() => [sessionStorage.getItem('silinx.github-token'), localStorage.getItem('silinx.github-token')]), [null, null]);
  // (#3356: Remember me, in Portuguese, ticked by default: kept in this browser)
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-remember').parentElement.textContent.trim()), 'Lembrar-me neste navegador (guardada depois de fechar este separador, onde todas as páginas do endereço deste sítio a podem ler)');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .git-remember').checked), true);
  await page.fill('.dlg-overlay .git-token', gh.token);
  await page.dialogButton('Iniciar Sessão');
  await page.waitNoDialog();
  await page.waitConsole(/Signed in to GitHub as student: the sign-in is kept in this browser \(Sign out of GitHub forgets it\)\./);
  assert.deepEqual(await page.eval(() => [sessionStorage.getItem('silinx.github-token'), localStorage.getItem('silinx.github-token')]), [null, gh.token]);
  assert.ok(!(await page.eval(() => window.__console())).includes(gh.token));
  assert.ok(!(await page.eval(() => window.__console())).includes('refusedrefused'));
  await page.eval(() => localStorage.removeItem('silinx.lang'));
  assert.deepEqual(warnings(page), []);
}, { url: () => 'about:blank', timeout: 180000 });

// (#3534) Sign in with GitHub… in the Collaboration tab (no project needed; the Start page's until #4619) and in the Design
// tree's project and device menus, with Store Project in a GitHub Repository… for a project with no repository: shown when not
// signed in, the File menu's dialog run from either (a cancel keeps them); gone from the menus once signed in (Sign out of
// GitHub: the Git submenu's and the tab's), back once signed out; in Portuguese. No warnings.
const collabLinks = (page) => page.eval(() => [...document.querySelectorAll('#collab-page .entry a')].filter((a) => a.getClientRects().length).map((a) => a.textContent));
const treeItems = async (page, row, item) => {
  await page.rightClick('#hier .row .lbl', { index: row });
  await page.waitForSelector('body > .menu-popup');
  const items = await page.eval(() => [...document.querySelectorAll('body > .menu-popup > .mi')].map((m) => m.querySelector('.lbl')?.textContent.trim() ?? m.textContent.trim()));
  if (item) await page.click('body > .menu-popup > .mi', { text: item }); else await page.closeMenus();
  return items;
};
uiTest('#3534 #4619 #5878 the browser edition: Sign in with GitHub… in the Collaboration tab and in the Design tree\'s project menu, until signed in; Portuguese', E, async (page) => {
  await boot(page, { clientId: 'REPLACE-ME-with-the-client-ID-of-Silinx-GitHub-OAuth-App' });
  await page.eval(() => { localStorage.removeItem('silinx.github-token'); sessionStorage.removeItem('silinx.github-token'); });
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'SignTree');
  await page.fill('.dlg-overlay .wiz-main select', 'gates-fpga', { index: 0 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'SignTree' && document.querySelectorAll('#hier .row .lbl').length >= 2, [], { what: 'SignTree open' });
  // the Collaboration tab's Git Repository box: Sign in with GitHub… first, Open from GitHub Repository…, Store Project in a
  // GitHub Repository… last (#4343, #4619)
  await page.leftTab('collab');
  await page.waitFor(() => [...document.querySelectorAll('#collab-page .entry a')].some((a) => a.textContent === 'Sign in with GitHub…'), [], { what: 'the tab\'s sign-in' });
  let links = await collabLinks(page);
  assert.deepEqual(links.slice(links.indexOf('Sign in with GitHub…'), links.indexOf('Sign in with GitHub…') + 3), ['Sign in with GitHub…', 'Open from GitHub Repository…', 'Store Project in a GitHub Repository…'], links.join(' | '));
  // its dialog, the File menu's; cancelled: still there
  await page.click('#collab-page .entry a', { text: 'Sign in with GitHub…' });
  await page.waitDialog('Sign in with GitHub');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.waitConsole(/The GitHub sign-in was cancelled\./);
  assert.ok((await collabLinks(page)).includes('Sign in with GitHub…'));
  // the project's row: Store Project in a GitHub Repository…, Sign in with GitHub…, then Git (the device's none: its own
  // menu, #5878)
  await page.leftTab('design');
  assert.ok(!(await treeItems(page, 1)).includes('Sign in with GitHub…'), 'the device\'s');
  for (const row of [0]) {
    const items = await treeItems(page, row);
    const at = items.indexOf('Store Project in a GitHub Repository…');
    assert.deepEqual(items.slice(at, at + 3), ['Store Project in a GitHub Repository…', 'Sign in with GitHub…', 'Git'], `row ${row}: ${items.join(' | ')}`);
  }
  // signed in from the project's row: gone from its menu; the tab's Sign out of GitHub
  await treeItems(page, 0, 'Sign in with GitHub…');
  await page.waitDialog('Sign in with GitHub');
  await page.fill('.dlg-overlay .git-token', gh.token);
  await page.dialogButton('Sign In');
  await page.waitNoDialog();
  await page.waitConsole(/Signed in to GitHub as student: the sign-in is kept in this browser/);
  for (const row of [0]) {
    const items = await treeItems(page, row);
    assert.ok(!items.includes('Sign in with GitHub…') && items.includes('Store Project in a GitHub Repository…'), `row ${row}: ${items.join(' | ')}`);
  }
  await page.leftTab('collab');
  await page.waitFor(() => [...document.querySelectorAll('#collab-page .entry a')].some((a) => a.textContent === 'Sign out of GitHub'), [], { what: 'the tab\'s sign-out' });
  links = await collabLinks(page);
  assert.ok(!links.includes('Sign in with GitHub…') && links.includes('Store Project in a GitHub Repository…'), links.join(' | '));
  // signed out (the Git submenu's): back, in Portuguese (the page loaded again)
  await page.menu('File', 'Sign out of GitHub');
  await page.waitDialog('Sign out of GitHub');
  await page.dialogButton('Sign Out');
  await page.waitConsole(/Signed out of GitHub/);
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await boot(page, { clientId: 'REPLACE-ME-with-the-client-ID-of-Silinx-GitHub-OAuth-App' });
  await page.waitFor(() => document.documentElement.lang === 'pt' && window.Silinx.project?.name === 'SignTree' && document.querySelectorAll('#hier .row .lbl').length >= 2, [], { what: 'Portuguese, SignTree' });
  await page.leftTab('design');   // (reloaded on the Collaboration tab, the one last shown)
  for (const row of [0]) {
    const items = await treeItems(page, row);
    assert.ok(items.includes('Guardar o Projeto num Repositório GitHub…') && items.includes('Iniciar sessão no GitHub…'), `row ${row}: ${items.join(' | ')}`);
  }
  await page.leftTab('collab');
  await page.waitFor(() => [...document.querySelectorAll('#collab-page .entry a')].some((a) => a.textContent === 'Iniciar sessão no GitHub…'), [], { what: 'the tab in Portuguese' });
  await page.eval(() => localStorage.removeItem('silinx.lang'));
  assert.deepEqual(warnings(page), []);
}, { url: () => 'about:blank', timeout: 180000 });

uiTest('#3194 GitHub Checks: no check yet, the hint after a push, a check queued, then its verdicts (a Classroom assignment\'s); in Portuguese', E, async (page) => {
  const REPO = 'course/counter4-ana';
  gh.seed(REPO, filesOf(BLINKY));
  await boot(page);
  await page.eval((t) => localStorage.setItem('silinx.github-token', t), gh.token);
  await openRepo(page, `https://github.com/${REPO}`);
  await page.waitFor(() => window.Silinx.project?.name === 'counter4-ana' && document.querySelector('#hier .row'), [], { what: 'counter4-ana open' });
  const short = (s) => s.slice(0, 7);
  await page.menu('File', 'GitHub Checks');
  await page.waitConsole(new RegExp(`GitHub's checks of 'counter4-ana'…\\nNo check on GitHub for commit ${short(gh.head(REPO))}: the repository has no workflow, or it has not started yet\\.`));
  // a commit pushed: where to see what GitHub's workflows say of it
  const counter = gh.filesAt(REPO, 'main')['src/counter.v'];
  await edit(page, 'src/counter.v', `${counter}// done\n`);
  await commit(page, 'Done');
  await page.waitConsole(/Pushed main to course\/counter4-ana\.\nGitHub runs the repository's checks on the push \(a Classroom assignment's visible tests\): Git ▸ GitHub Checks says their result\./);
  const sha = gh.head(REPO);
  gh.setChecks(REPO, sha, [{ name: 'grade', status: 'queued' }]);
  await page.menu('File', 'GitHub Checks');
  await page.waitConsole(new RegExp(`grade: queued \\(commit ${short(sha)}\\); Checks again shows its result\\.`));
  gh.setChecks(REPO, sha, [{ name: 'grade', status: 'completed', conclusion: 'failure', annotations: [
    { level: 'failure', title: 'Silinx: counter4', message: '10 / 40 points, Wrong Answer' },
    { level: 'failure', title: 'Silinx: count', message: 'WA Wrong Answer, 0 / 30: cycle 1 (vectors line 4): q is 0000, expected 0001' },
    { level: 'notice', title: 'Silinx: impl', message: 'AC Accepted, 10 / 10' }] }]);
  await page.menu('File', 'GitHub Checks');
  const verdicts = new RegExp(`ERROR: grade: failure \\(commit ${short(sha)}\\): https://github\\.com/course/counter4-ana/runs/\\d+\\nERROR:   Silinx: counter4: 10 / 40 points, Wrong Answer\\nERROR:   Silinx: count: WA Wrong Answer, 0 / 30: cycle 1 \\(vectors line 4\\): q is 0000, expected 0001\\n  Silinx: impl: AC Accepted, 10 / 10`);
  await page.waitConsole(verdicts);
  // in Portuguese: the menu's label (the console's lines are git's and GitHub's, in English)
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await boot(page);
  await page.waitFor(() => document.documentElement.lang === 'pt' && window.Silinx.project?.name === 'counter4-ana' && document.querySelector('#hier .row'), [], { what: 'Portuguese, counter4-ana' });
  await page.waitFor(() => !!window.SilinxApp.S.git, [], { what: 'the project\'s git status' });
  await ptMenu(page, 'GitHub Checks');
  await page.waitConsole(verdicts);
  await page.eval(() => localStorage.removeItem('silinx.lang'));
  // the token only in the Authorization header: never in a URL nor in the console
  assert.ok(gh.requests.filter((q) => q.url.includes('check-runs')).every((q) => q.headers.authorization === `Bearer ${gh.token}` && !q.url.includes(gh.token)));
  assert.ok(!page.console.some((c) => c.text.includes(gh.token)));
  assert.deepEqual(warnings(page), []);
}, { url: () => 'about:blank', timeout: 180000 });

// (#3968, #4619) the browser edition opened fresh, no project open, not signed in: the Start page in front, its project
// commands alone; the Collaboration tab beside it, its Git Repository box with no click: Sign in with GitHub… first, Open
// from GitHub Repository…, Store Project in a GitHub Repository… (disabled with no project) last (#4343); in Portuguese too.
// (A failed first ask of git: the server editions', test/ui/git-start.test.js.)
const startBox = (page) => page.eval(() => [...document.querySelector('#start-page .start-box').children]
  .filter((e) => e.matches('.entry, hr') && e.getClientRects().length).map((e) => (e.matches('hr') ? '—' : e.textContent)));
const repoBox = (page) => page.eval(() => [...[...document.querySelectorAll('#collab-page .start-box')].find((b) => b.classList.contains('collab-repo'))?.querySelectorAll('.entry a') || []]
  .map((a) => `${a.textContent}${a.classList.contains('disabled') ? ' (disabled)' : ''}`));
uiTest('#3968 #4619 the browser edition opened fresh: the Start page without GitHub commands, the Collaboration tab\'s, in order, with no click; Portuguese', E, async (page) => {
  await boot(page);
  await page.eval(() => { for (const s of [localStorage, sessionStorage]) s.removeItem('silinx.github-token'); window.SilinxApp.closeProject?.(); });
  await page.eval(() => localStorage.removeItem('silinx.lastProject'));
  for (const [lang, start, repo] of [
    ['en', ['New Project…', 'Open Project…', 'Import Project…'], ['Sign in with GitHub…', 'Open from GitHub Repository…', 'Store Project in a GitHub Repository… (disabled)']],
    ['pt', ['Novo Projeto…', 'Abrir Projeto…', 'Importar Projeto…'], ['Iniciar sessão no GitHub…', 'Abrir do Repositório GitHub…', 'Guardar o Projeto num Repositório GitHub… (disabled)']],
  ]) {
    await page.eval((l) => (l === 'pt' ? localStorage.setItem('silinx.lang', 'pt') : localStorage.removeItem('silinx.lang')), lang);
    await boot(page);
    assert.equal(await page.eval(() => !window.Silinx.project && !document.querySelector('.left-page[data-page=start]').hidden), true, `${lang}: the Start page in front, no project`);
    await page.waitFor(() => !!document.querySelector('#start-page .start-box'), [], { what: `${lang}: the Start page` });
    assert.deepEqual(await startBox(page), start, lang);
    // (the Collaboration tab's box drawn with no click, before the tab is chosen)
    await page.waitFor((last) => [...document.querySelectorAll('#collab-page .entry a')].some((a) => a.textContent === last), [repo.at(-1).replace(' (disabled)', '')], { what: `${lang}: the Collaboration tab's box` });
    assert.deepEqual(await repoBox(page), repo, lang);
  }
  await page.eval(() => localStorage.removeItem('silinx.lang'));
  assert.deepEqual(warnings(page), []);
}, { url: () => 'about:blank', timeout: 180000 });

// #9468: the open documents follow the branch here too; one of a file the branch does not have closed
uiTest('#9468 the browser edition: Switch Branch… and Merge Branch…: an open drawing and an open text file show the branch\'s content, with no question', E, async (page) => {
  const REPO = 'grupo/abertos';
  gh.seed(REPO, filesOf(path.join(ROOT, 'examples', 'traffic-fpga')));
  gh.repos.get(REPO).refs.set('rui', gh.head(REPO));
  gh.commitFiles(REPO, await ruisFiles(), { branch: 'rui', message: 'Rui' });
  await boot(page);
  await page.eval((t) => localStorage.setItem('silinx.github-token', t), gh.token);
  await openRepo(page, `https://github.com/${REPO}`);
  await page.waitFor(() => window.Silinx.project?.name === 'abertos' && document.querySelector('#hier .row'), [], { what: 'abertos open' });
  await documentsFollowBranch(page);
  assert.deepEqual(warnings(page), []);
  await page.eval(() => localStorage.removeItem('silinx.github-token'));
}, { url: () => 'about:blank', timeout: 150000 });

// #9524 regression: a file a pull deletes was told as changed: its document stayed open, with the text of a file gone
uiTest('#9524 the browser edition: Pull from GitHub: the open documents of the files it deletes closed, a text file\'s and a drawing\'s, the others left open', E, async (page) => {
  const REPO = 'grupo/apagados', TIMER = 'src/timer.vhd', FSM = 'src/traffic.fsm.json', TOP = 'src/top.vhd';
  gh.seed(REPO, filesOf(path.join(ROOT, 'examples', 'traffic-fpga')));
  await boot(page);
  await page.eval((t) => localStorage.setItem('silinx.github-token', t), gh.token);
  await openRepo(page, `https://github.com/${REPO}`);
  await page.waitFor(() => window.Silinx.project?.name === 'apagados' && document.querySelector('#hier .row'), [], { what: 'apagados open' });
  const open = () => page.eval((fs) => fs.filter((f) => window.SilinxApp.S.docs.some((d) => (d.path === f && d.editor) || (d.id === `fsm:${f}` && d.fsmEditor))), [TIMER, FSM, TOP]);
  for (const f of [TIMER, FSM, TOP]) {
    await page.eval((p) => window.SilinxApp.openFile(p), f);
    await page.waitFor((p) => window.Silinx.active?.path === p, [f], { what: `${f} open` });
  }
  assert.deepEqual(await open(), [TIMER, FSM, TOP]);
  gh.commitFiles(REPO, { [TIMER]: null, [FSM]: null, 'src/traffic.vhd': null }, { message: 'Theirs: the timer and the state diagram deleted', author: 'teammate' });
  await page.waitFor(() => document.querySelector('#collab-page .collab-branch')?.textContent === 'main', [], { what: 'the project on main' });
  await page.menu('File', 'Pull from GitHub');
  await page.waitConsole(/^Pulled into main: 3 file\(s\) changed\.$/m);
  await page.waitFor((fs) => !fs.some((f) => window.SilinxApp.S.docs.some((d) => d.path === f)), [[TIMER, FSM]], { what: 'the deleted files\' documents closed' });
  assert.deepEqual(await open(), [TOP]);
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false, 'no question');
  const lines = (await page.consoleText()).split('\n').map((l) => l.replace(/^\d\d:\d\d:\d\d /, ''));
  assert.deepEqual(lines.slice(lines.indexOf('Pulled into main: 3 file(s) changed.') + 1), [`  ${TIMER}`, `  ${FSM}`, '  src/traffic.vhd',
    `Changed by Pull from GitHub: ${TIMER} (deleted), ${FSM} (deleted), src/traffic.vhd (deleted).`, `${TIMER} was deleted by Pull from GitHub: closed.`, `${FSM} was deleted by Pull from GitHub: closed.`]);
  assert.deepEqual(warnings(page), []);
  await page.eval(() => localStorage.removeItem('silinx.github-token'));
}, { url: () => 'about:blank', timeout: 150000 });

// a line typed in a file while GitHub's files come (another file's held until it is typed, or saved too)
uiTest('#9524 the browser edition: a line typed in a file while the pull that deletes it runs: not saved yet, which to keep asked; saved, a conflict, nothing pulled', E, async (page) => {
  const TIMER = 'src/timer.vhd', SEVENSEG = 'src/sevenseg.v';
  await boot(page);
  await page.eval((t) => localStorage.setItem('silinx.github-token', t), gh.token);
  const doc = () => page.eval((f) => { const d = window.SilinxApp.S.docs.find((x) => x.path === f && x.editor); return d ? { dirty: !!d.dirty, typed: d.editor.getValue().startsWith('-- typed\n') } : null; }, TIMER);
  for (const saved of [false, true]) {
    const name = saved ? 'gravado' : 'escrito', REPO = `grupo/${name}`;
    gh.seed(REPO, filesOf(path.join(ROOT, 'examples', 'traffic-fpga')));
    await openRepo(page, `https://github.com/${REPO}`);
    await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row') && document.querySelector('#collab-page .collab-branch')?.textContent === 'main', [name], { what: `${name} open` });
    await page.eval((p) => window.SilinxApp.openFile(p), TIMER);
    await page.waitFor((p) => window.Silinx.active?.path === p, [TIMER], { what: 'the timer open' });
    gh.commitFiles(REPO, { [TIMER]: null, [SEVENSEG]: '// theirs\n' }, { message: 'Theirs', author: 'teammate' });
    await page.eval((f, save) => {
      const was = window.fetch;
      window.fetch = async (u, o) => {
        const r = await was(u, o);
        if (/\/git\/blobs\//.test(String(u?.url ?? u))) {
          window.fetch = was;
          const d = window.SilinxApp.S.docs.find((x) => x.path === f && x.editor);
          d.editor.setValue(`-- typed\n${d.editor.getValue()}`);
          if (save) await window.SilinxApp.saveAll();
          else clearTimeout(d._autosave);   // (its automatic save not come yet, however slow the computer)
        }
        return r;
      };
    }, TIMER, saved);
    await page.menu('File', 'Pull from GitHub');
    if (saved) {
      await page.waitConsole(/^ERROR: git pull: a conflict in src\/timer\.vhd: nothing was pulled, the project's files are as they were$/m);
      assert.deepEqual(await doc(), { dirty: false, typed: true }, 'the line kept');
      assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false);
    } else {
      await page.waitDialog('File Changed on Disk');
      assert.match(await page.eval(() => document.querySelector('.dlg-overlay').textContent), /src\/timer\.vhdThis file was deleted by Pull from GitHub, and it has changes in the editor not saved yet\./);
      await page.dialogButton('Keep the Editor\'s');
      await page.waitNoDialog();
      await page.waitConsole(/^src\/timer\.vhd: the editor's version kept, written again\.$/m);
      await page.waitFor((f) => window.SilinxApp.S.docs.find((x) => x.path === f)?.dirty === false, [TIMER], { what: 'the kept text saved' });
      assert.deepEqual(await doc(), { dirty: false, typed: true }, 'the line kept');
    }
  }
  assert.deepEqual(warnings(page), []);
  await page.eval(() => localStorage.removeItem('silinx.github-token'));
}, { url: () => 'about:blank', timeout: 150000 });
