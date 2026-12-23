// UI (#9997): the browser edition's project in a workspace folder on the disk (a fake folder: the real picker cannot be
// driven headless), the page refreshed and the browser's permission to the folder not given at once: asked again
// (`prompt`), answered late, or never. The work area says which project waits, in which folder and why, with one button,
// Reopen <project>: its click asks for the permission (nothing awaited before) and reopens the project where it was. In
// English and in Portuguese; gone once another project opens; refused, it stays. A project that a refresh does not find in
// the folder, a folder no longer remembered and a folder that cannot be listed: said. The console's warnings asserted.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, ROOT, chromeOnly } from './harness.js';
import { buildSite } from './site-lib.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp, { route: async (req, res) => {
    if (!req.url.startsWith('/__test/fs-access-fake.js')) return false;
    res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(await fs.readFile(path.join(ROOT, 'test/fixtures/fs-access-fake.js')));
    return true;
  } });
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

// the fake folder, kept in localStorage across refreshes, set by the page's __fs.* items: permission, grant, answerAfter (ms
// late; -1: never), noAnswer (the wait before that is said), handles (`gone`, `fail`), unlistable. __asked: for each request
// for the permission, whether the click was still being dispatched (nothing awaited before it)
const FAKE = (url) => `(() => {
  const get = (k) => localStorage.getItem('__fs.' + k);
  const open = async () => {
    const root = (await import(${JSON.stringify(url)})).fakeDirectory('Silinx-projects', { storage: localStorage, key: '__fakefs',
      permission: get('permission') || 'granted', grant: get('grant') || 'granted', answerAfter: Number(get('answerAfter')) || 0 });
    const ask = root.requestPermission;
    root.requestPermission = function (o) { window.__asked.push(!!window.__inClick); return ask.call(this, o); };
    if (get('unlistable')) root.entries = async function* () { throw new DOMException('the disk is away', 'NotReadableError'); };
    return root;
  };
  window.__asked = [];
  addEventListener('click', () => { window.__inClick = true; }, true);
  addEventListener('click', () => { window.__inClick = false; });
  if (get('noAnswer')) window.SILINX_FOLDER_NO_ANSWER = Number(get('noAnswer'));
  window.showDirectoryPicker = async () => open();
  window.SILINX_WORKSPACE_HANDLES = {
    load: async () => { if (get('handles') === 'fail') throw new Error('no database'); return get('remembered') && get('handles') !== 'gone' ? open() : null; },
    save: async () => { localStorage.setItem('__fs.remembered', '1'); },
  };
})();`;
const boot = async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices && window.Silinx.linksWatched, [], { what: 'site boot' });
};
const set = (page, o) => page.eval((x) => { for (const [k, v] of Object.entries(x)) { if (v === null) localStorage.removeItem(`__fs.${k}`); else localStorage.setItem(`__fs.${k}`, v); } }, o);
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln.warn, #console-log .ln.err')].map((l) => l.textContent));
const newProject = async (page, name) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n, [name]);
};
// what the work area shows with no project open: its lines and its buttons ([label, enabled]), those on the screen
const work = (page) => page.eval(() => {
  const e = document.getElementById('task-empty'), seen = (x) => x.getClientRects().length > 0;
  return !seen(e) ? null : { lines: [...e.querySelectorAll('p')].filter(seen).map((p) => p.textContent), buttons: [...e.querySelectorAll('button')].filter(seen).map((b) => [b.textContent, !b.disabled]) };
});
const waitWork = (page, text) => page.waitFor((x) => [...document.querySelectorAll('#task-empty p')].some((p) => p.getClientRects().length && p.textContent.includes(x)), [text], { what: `the work area: ${text}`, timeout: 20000 });
// a project in the folder, two of its files open, the first in front
const FRONT = 'file:basys2/src/top.vhd', BEHIND = 'file:basys2/constraints/top.ucf';
const setUp = async (page) => {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE(`${site.url}__test/fs-access-fake.js`) });
  await boot(page);
  await page.menu('File', 'Open Workspace Folder…');
  await page.waitConsole(/Projects are now kept in the folder 'Silinx-projects' on the disk/);
  await newProject(page, 'Kept');
  // (the wizard opens the new project's bench last: not in front of the files opened here)
  await page.waitFor(() => window.Silinx.active?.id === 'circ:bench.circ.json', [], { what: 'the new project\'s bench' });
  await page.eval(async (ids) => { for (const id of ids) await window.SilinxApp.openFile(id.slice(5)); }, [BEHIND, FRONT]);
  await page.waitFor((id) => window.Silinx.active?.id === id, [FRONT]);
};
const reopened = async (page) => {
  await page.waitFor((id) => window.Silinx.project?.name === 'Kept' && window.Silinx.active?.id === id, [FRONT], { what: 'reopened where it was', timeout: 20000 });
  assert.equal(await page.eval((id) => window.Silinx.docs.some((d) => d.id === id), BEHIND), true, 'its other document');
  assert.equal(await page.eval(() => document.querySelector('.folder-waiting')), null);
};
const OPEN = 'The project \'Kept\' was open, kept in the workspace folder \'Silinx-projects\'. It is not lost.';
const ASKED = [OPEN, 'The browser asks for its permission to that folder again: Reopen asks for it, then opens the project where it was.',
  'If the browser offers to allow the folder on every visit, choose that: a refresh does not ask again.'];
const LATE = [OPEN, 'Waiting for the browser\'s answer about its permission to that folder: the project opens where it was once it is given.'];
const SILENT = [OPEN, 'The browser has not answered about that folder for 1 s: quit it completely (Cmd+Q on a Mac, ⋮ ▸ Exit on Windows and Linux; closing its window is not enough) and open it again.'];
const BUTTON = [['Reopen Kept', true]];
const NEEDS = 'The workspace folder \'Silinx-projects\' needs the browser\'s permission again: Start page > Reopen Silinx-projects.';
const NO_ANSWER = 'WARNING: The browser has not answered about the workspace folder \'Silinx-projects\' for 1 s: quit it completely (Cmd+Q on a Mac, ⋮ ▸ Exit on Windows and Linux; closing its window is not enough) and open it again.';
const OPTS = { url: () => 'about:blank', skip: chromeOnly, timeout: 240000 };

uiTest('#9997 a refresh for which the browser asks for the folder\'s permission again: the work area says which project waits; refused, it stays; its button reopens it where it was', E, async (page) => {
  await setUp(page);
  await set(page, { permission: 'prompt', grant: 'denied' });
  await boot(page);
  await waitWork(page, 'It is not lost');
  assert.deepEqual(await work(page), { lines: ASKED, buttons: BUTTON });
  assert.deepEqual(await problems(page), [NEEDS]);
  // refused: said, the project still waits
  await page.click('.folder-waiting button');
  await page.waitConsole(/Open Workspace Folder: no permission to write in the folder 'Silinx-projects'/);
  await page.waitFor(() => !document.querySelector('.folder-waiting button').disabled);
  assert.deepEqual(await work(page), { lines: ASKED, buttons: BUTTON });
  assert.deepEqual(await page.eval(() => window.__asked), [true], 'asked within the click');
  // refreshed again, and allowed
  await set(page, { grant: null });
  await boot(page);
  await waitWork(page, 'It is not lost');
  await page.click('.folder-waiting button');
  await reopened(page);
  assert.deepEqual(await page.eval(() => window.__asked), [true]);
  assert.deepEqual(await problems(page), [NEEDS]);
  // closed: nothing waits any more
  await page.menu('File', 'Close Project');
  await page.waitFor(() => !window.Silinx.project);
  assert.deepEqual(await work(page), { lines: ['Open or create a project.'], buttons: [] });
}, OPTS);

uiTest('#9997 the browser\'s answer late: the work area waits for it; not granted, it says so; granted, the project reopens', E, async (page) => {
  await setUp(page);
  await set(page, { answerAfter: '6000' });
  await boot(page);
  await waitWork(page, 'Waiting for the browser');
  assert.deepEqual(await work(page), { lines: LATE, buttons: BUTTON });
  await reopened(page);
  assert.deepEqual(await problems(page), []);
  // late, and asked again
  await set(page, { permission: 'prompt' });
  await boot(page);
  await waitWork(page, 'Waiting for the browser');
  await waitWork(page, 'asks for its permission');
  assert.deepEqual(await work(page), { lines: ASKED, buttons: BUTTON });
  assert.deepEqual(await problems(page), [NEEDS]);
  // the button before the answer: the project back, and the late answer says nothing more
  await boot(page);
  await waitWork(page, 'Waiting for the browser');
  await page.click('.folder-waiting button');
  await reopened(page);
  await new Promise((ok) => setTimeout(ok, 6500));
  assert.deepEqual(await problems(page), []);
}, OPTS);

uiTest('#9997 no answer at all: the work area gives the remedy; another project opened, nothing waits any more', E, async (page) => {
  await setUp(page);
  await set(page, { answerAfter: '-1', noAnswer: '1000' });
  await boot(page);
  await waitWork(page, 'has not answered');
  assert.deepEqual(await work(page), { lines: SILENT, buttons: BUTTON });
  assert.deepEqual(await problems(page), [NO_ANSWER]);
  await newProject(page, 'Other');   // (in the browser's storage)
  await page.menu('File', 'Close Project');
  await page.waitFor(() => !window.Silinx.project);
  assert.deepEqual(await work(page), { lines: ['Open or create a project.'], buttons: [] });
}, OPTS);

uiTest('#9997 in Portuguese: asked again, late, no answer', E, async (page) => {
  await setUp(page);
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  const OPEN_PT = 'O projeto \'Kept\' estava aberto, guardado na pasta de trabalho \'Silinx-projects\'. Não se perdeu.', BTN = [['Reabrir Kept', true]];
  await set(page, { permission: 'prompt' });
  await boot(page);
  await waitWork(page, 'Não se perdeu');
  assert.deepEqual(await work(page), { lines: [OPEN_PT, 'O navegador pede de novo a permissão para essa pasta: Reabrir pede-a e depois abre o projeto onde estava.',
    'Se o navegador oferecer permitir a pasta em todas as visitas, escolha essa opção: um recarregamento não volta a pedir.'], buttons: BTN });
  assert.deepEqual(await problems(page), ['A pasta de trabalho \'Silinx-projects\' precisa de novo da permissão do navegador: Página inicial > Reabrir Silinx-projects.']);
  await set(page, { answerAfter: '-1', noAnswer: '3000' });
  await boot(page);
  await waitWork(page, 'À espera da resposta');
  assert.deepEqual(await work(page), { lines: [OPEN_PT, 'À espera da resposta do navegador sobre a permissão para essa pasta: o projeto abre onde estava assim que for dada.'], buttons: BTN });
  await waitWork(page, 'não respondeu');
  assert.deepEqual(await work(page), { lines: [OPEN_PT, 'O navegador não respondeu sobre essa pasta durante 3 s: feche-o por completo (Cmd+Q no Mac, ⋮ ▸ Sair no Windows e no Linux; fechar a janela não chega) e volte a abri-lo.'], buttons: BTN });
  await page.click('.folder-waiting button');
  await reopened(page);
}, OPTS);

uiTest('#9997 a refresh that does not find the project in the folder, or the folder: said, not an empty Start page alone', E, async (page) => {
  await setUp(page);
  // the folder cannot be listed
  await set(page, { unlistable: '1' });
  await boot(page);
  await page.waitConsole(/The projects cannot be listed/);
  assert.deepEqual(await problems(page), ['ERROR: The projects cannot be listed: the disk is away']);
  // the browser's record of the folder not read, then gone: said, the folder kept as the one in use in the first case
  const FORGOTTEN = 'WARNING: The browser no longer remembers the workspace folder in use before: File > Open Workspace Folder… opens it again.';
  await set(page, { unlistable: null, handles: 'fail' });
  await boot(page);
  await page.waitConsole(/no longer remembers/);
  assert.deepEqual(await problems(page), [FORGOTTEN]);
  await set(page, { handles: null });
  await boot(page);
  await reopened(page);
  assert.deepEqual(await problems(page), []);
  // the project's folder renamed outside Silinx
  await page.goto(`${site.url}__test/fs-access-fake.js`);
  await page.eval(() => { const t = JSON.parse(localStorage.getItem('__fakefs')); t.d.Moved = t.d.Kept; delete t.d.Kept; localStorage.setItem('__fakefs', JSON.stringify(t)); });
  await boot(page);
  await page.waitConsole(/does not have it any more/);
  assert.deepEqual(await problems(page), ['WARNING: The project \'Kept\' was not reopened: the folder \'Silinx-projects\' does not have it any more.']);
  await set(page, { handles: 'gone' });
  await boot(page);
  await page.waitConsole(/no longer remembers/);
  assert.deepEqual(await problems(page), [FORGOTTEN]);
  await boot(page);
  await page.waitConsole(/Browser edition: projects are stored in this browser/);
  assert.deepEqual(await problems(page), [], 'once');
}, OPTS);
