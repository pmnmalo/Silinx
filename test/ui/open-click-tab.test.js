// UI (#9915): a tab of the side panel clicked while a project is still opening (its tabs already shown, its documents not
// reopened yet) stays in front once it is open, and the project's documents are reopened as they were; with no click, the
// project opens in Design (#1171). Its tabs are in their places from the beginning of the opening, so that a click falls on
// the tab aimed at (#10093). A design's link opens its project by the same rule (#10131). A tab clicked before that, while
// the project before is left, loses none of its documents (#11270). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DOCS = ['file:basys2/src/top.vhd', 'fsm:basys2/src/traffic.fsm.json'];

// the project opened, `tab` clicked as soon as its Design rows are drawn, before its documents are reopened: the page in
// front and the documents once it is open
const opened = (page, name, tab) => page.eval(async (n, t) => {
  let clicked = !t;
  const click = () => {
    if (clicked) return;
    if (window.Silinx.project?.name !== n || !document.querySelector('#hier .row')) { setTimeout(click, 0); return; }
    clicked = true;
    document.querySelector(`#left-tabs .tab[data-page="${t}"]`).click();
  };
  setTimeout(click, 0);
  await window.SilinxApp.openProject(n);
  return { clicked, page: document.getElementById('left').dataset.page, docs: window.Silinx.docs.map((d) => d.id) };
}, name, tab);

// the two projects, TabA with a source and a state diagram open, TabB in front
async function twoProjects(page, a, b) {
  for (const name of [a, b]) await makeProject(env, { name, template: 'traffic-fpga' });
  await page.openProject(a);
  await page.eval(async () => { await window.SilinxApp.openFile('basys2/src/top.vhd'); await window.SilinxApp.openFsm('basys2/src/traffic.fsm.json'); });
  await page.openProject(b);
}

uiTest('#9915 a tab clicked as a project opens stays in front; none clicked, Design', E, async (page) => {
  await twoProjects(page, 'TabA', 'TabB');
  for (const tab of ['impl', 'files', null]) {
    const r = await opened(page, 'TabA', tab);
    assert.deepEqual([r.clicked, r.page], [true, tab ?? 'design'], `clicked: ${tab}`);
    await page.openProject('TabB');
  }
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});

uiTest('#9915 a tab clicked as a project opens: its documents reopened as they were, after a reload too', E, async (page) => {
  await twoProjects(page, 'DocsA', 'DocsB');
  const r = await opened(page, 'DocsA', 'impl');
  assert.deepEqual([r.clicked, r.docs], [true, DOCS]);
  await page.reload();
  await page.waitFor(() => window.Silinx.project?.name === 'DocsA' && !document.documentElement.hasAttribute('data-starting'), [], { what: 'the project reopened' });
  assert.deepEqual(await page.eval(() => window.Silinx.docs.map((d) => d.id)), DOCS);
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});

// the server's answer for the project `name` held (its documents closed, the project before still the open one), a tab of
// the side panel clicked then, the answer given, or an error (`fails`): the opening's end
const clickedLeaving = (page, name, tab, { fails = false } = {}) => page.eval(async (n, t, bad) => {
  const orig = window.fetch;
  let asked, letGo;
  const held = new Promise((r) => { asked = r; }), gate = new Promise((r) => { letGo = r; });
  window.fetch = async (u, o) => {
    if (!new RegExp(`/api/projects/${n}$`).test(String(u))) return orig(u, o);
    asked(); await gate;
    return bad ? new Response(JSON.stringify({ error: 'not read' }), { status: 500, headers: { 'Content-Type': 'application/json' } }) : orig(u, o);
  };
  const before = window.Silinx.project.name, opening = window.SilinxApp.openProject(n);
  try {
    await held;
    const then = [window.Silinx.project.name === before, window.Silinx.docs.length];
    document.querySelector(`#left-tabs .tab[data-page="${t}"]`).click();
    letGo(); await opening;
    return then;
  } finally { window.fetch = orig; }
}, name, tab, fails);

uiTest('#11270 a tab clicked while a project is left: its documents are reopened the next time it opens', E, async (page) => {
  await twoProjects(page, 'LeftA', 'LeftB');
  await page.openProject('LeftA');
  assert.deepEqual(await clickedLeaving(page, 'LeftB', 'files'), [true, 0]);
  assert.equal(await page.eval(() => window.Silinx.project.name), 'LeftB');
  assert.deepEqual((await opened(page, 'LeftA', null)).docs, DOCS);
  // (the same project opened again)
  assert.deepEqual(await clickedLeaving(page, 'LeftA', 'impl'), [true, 0]);
  assert.deepEqual(await page.eval(() => window.Silinx.docs.map((d) => d.id)), DOCS);
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});

uiTest('#11270 an opening that fails: the view of the project that stays open is kept again as it changes', E, async (page) => {
  await twoProjects(page, 'FailA', 'FailB');
  await page.openProject('FailA');
  assert.deepEqual(await clickedLeaving(page, 'FailB', 'files', { fails: true }), [true, 0]);
  assert.equal(await page.eval(() => window.Silinx.project.name), 'FailA');
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^\s*(ERROR|WARNING)/.test(l)), ['ERROR: Open Project: not read']);
  await page.eval(() => window.SilinxApp.openFile('basys2/src/top.vhd'));
  await page.openProject('FailB');
  assert.deepEqual((await opened(page, 'FailA', null)).docs, [DOCS[0]]);
});

// the opening of `name` by `go`, held at its request for its sources (hold), until window.__letGo(); (#10093) the tabs'
// places then, and once it is open, then a click where the Collaboration tab was (places)
const PLACES = () => [...document.querySelectorAll('#left-tabs .tab')].filter((t) => t.getClientRects().length)
  .map((t) => `${t.dataset.page}${t.classList.contains('active') ? '*' : ''} ${Math.round(t.getBoundingClientRect().left)}`);
async function hold(page, name, go) {
  await page.eval(() => {
    const orig = window.fetch;
    window.__held = false;
    const gate = new Promise((r) => { window.__letGo = () => { window.fetch = orig; r(); }; });
    window.fetch = async (u, o) => { if (/\/api\/projects\/[^/]+\/sources$/.test(String(u))) { window.__held = true; await gate; } return orig(u, o); };
  });
  await go();
  await page.waitFor((n) => window.__held && window.Silinx.project?.name === n, [name], { what: `${name}: its opening held` });
}
async function places(page, name, go) {
  await hold(page, name, go);
  const held = await page.eval(PLACES), at = await page.eval(() => {
    const b = document.querySelector('#left-tabs .tab[data-page="collab"]').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await page.eval(async () => {
    window.__pages = [];
    window.__seen = new MutationObserver(() => window.__pages.push(document.getElementById('left').dataset.page));
    window.__seen.observe(document.getElementById('left'), { attributes: true, attributeFilter: ['data-page'] });
    window.__letGo();
    await (await import('/js/project.js')).projectSettled();
    await new Promise((r) => setTimeout(r, 0));
    window.__seen.disconnect();
  });
  const open = await page.eval(PLACES), pages = await page.eval(() => window.__pages.filter((p) => p !== 'design'));
  await page.click(at);
  return { held, open, pages, clicked: await page.eval(() => document.getElementById('left').dataset.page) };
}

uiTest('#10093 the side panel\'s tabs in their places from the beginning of a project\'s opening: from the Start page, and from another project', E, async (page) => {
  await twoProjects(page, 'PlaceA', 'PlaceB');
  const check = (r, what) => {
    assert.deepEqual(r.held, r.open, `${what}: its tabs did not move`);
    assert.deepEqual(r.open.map((t) => t.split(' ')[0]), ['design*', 'sim', 'impl', 'files', 'collab'], what);
    assert.deepEqual([r.pages, r.clicked], [[], 'collab'], `${what}: no other page on the way; the click on the tab aimed at`);
  };
  // from another project, its Collaboration tab in front; the one opened left on Files
  await page.leftTab('files');
  check(await places(page, 'PlaceA', () => page.eval(() => { window.SilinxApp.openProject('PlaceA'); })), 'from another project');
  check(await places(page, 'PlaceB', () => page.eval(() => { window.SilinxApp.openProject('PlaceB'); })), 'left on Files');
  // from the Start page, by its recent projects
  await page.eval(() => window.SilinxApp.closeProject());
  await page.waitForSelector('#start-page [data-recent=PlaceA] a');
  check(await places(page, 'PlaceA', () => page.click('#start-page [data-recent=PlaceA] a')), 'from the Start page');
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});

uiTest('#10093 an opening from the Start page that fails once its tabs are there: said, the Start page and its tabs again; the next one opens', E, async (page) => {
  await makeProject(env, { name: 'PlaceC', template: 'gates-fpga' });
  await page.openProject('PlaceC');
  await page.eval(() => window.SilinxApp.closeProject());
  const recent = '#start-page [data-recent=PlaceC] a';
  await page.waitForSelector(recent);
  const start = await page.eval(PLACES);
  assert.deepEqual(start.map((t) => t.split(' ')[0]), ['start*', 'collab']);
  // its requests for the sources refused, the page in front then noted
  await page.eval(() => {
    const orig = window.fetch;
    window.__restore = () => { window.fetch = orig; };
    window.fetch = async (u, o) => {
      if (!/\/api\/projects\/[^/]+\/sources$/.test(String(u))) return orig(u, o);
      window.__front = document.getElementById('left').dataset.page;
      return new Response(JSON.stringify({ error: 'the disk is gone' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
    };
  });
  await page.click(recent);
  await page.waitConsole(/^ERROR: Open Project: the disk is gone/m);
  await page.eval(async () => { await (await import('/js/project.js')).projectSettled(); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); });
  assert.equal(await page.eval(() => window.__front), 'design', 'refused once Design was in front');
  assert.deepEqual(await page.eval(() => [window.Silinx.project, document.getElementById('left').dataset.page, document.documentElement.hasAttribute('data-no-project')]), [null, 'start', true]);
  assert.deepEqual(await page.eval(PLACES), start);
  await page.eval(() => window.__restore());
  await page.click(recent);
  await page.waitFor(() => window.Silinx.project?.name === 'PlaceC' && document.querySelector('#hier .row'), [], { what: 'PlaceC open' });
  await page.eval(async () => { await (await import('/js/project.js')).projectSettled(); });
  assert.equal(await page.eval(() => document.getElementById('left').dataset.page), 'design');
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^\s*(ERROR|WARNING)/.test(l)).map((l) => l.trim()), ['ERROR: Open Project: the disk is gone']);
});

// (#9915) an opening held, let go and over: the page in front, its tab's
const letGo = (page) => page.eval(async () => {
  window.__letGo();
  await (await import('/js/project.js')).projectSettled();
  await window.__opened;
  await new Promise((r) => setTimeout(r, 0));
});
const front = (page) => page.eval(() => [document.getElementById('left').dataset.page, document.querySelector('#left-tabs .tab.active')?.dataset.page]);
const byApp = (page, name) => hold(page, name, () => page.eval((n) => { window.__opened = window.SilinxApp.openProject(n); }, name));
const tab = (p) => `#left-tabs .tab[data-page="${p}"]`;

uiTest('#9915 as a project opens: the last tab chosen stays, with the keyboard too; one a command shows does not; for that opening alone', E, async (page) => {
  for (const name of ['LastA', 'LastB']) await makeProject(env, { name, template: 'gates-fpga' });
  await page.openProject('LastA');
  await byApp(page, 'LastB');
  await page.click(tab('files'));
  await page.eval((s) => document.querySelector(s).focus(), tab('collab'));
  await page.key('Enter');
  await letGo(page);
  assert.deepEqual(await front(page), ['collab', 'collab']);
  // the next one, none clicked: Design, a tab shown by a command on the way or not
  await byApp(page, 'LastA');
  await letGo(page);
  assert.deepEqual(await front(page), ['design', 'design']);
  await byApp(page, 'LastB');
  await page.eval(() => window.SilinxApp.showLeftPage('files'));
  await letGo(page);
  assert.deepEqual(await front(page), ['design', 'design']);
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});

uiTest('#10131 a tab clicked as a design\'s link opens its project stays in front; none clicked, Design', E, async (page) => {
  await page.waitFor(() => window.Silinx.linksWatched, [], { what: 'the links watched' });
  const link = (example) => () => page.eval((x) => { window.Silinx.linkOpened = false; location.hash = `open=example:${x}`; }, example);
  const over = async () => { await page.eval(() => window.__letGo()); await page.waitFor(() => window.Silinx.linkOpened, [], { what: 'the link opened', timeout: 60000 }); };
  await hold(page, 'gates-fpga', link('gates-fpga'));
  await page.click(tab('files'));
  await over();
  assert.deepEqual(await front(page), ['files', 'files']);
  await hold(page, 'traffic-fpga', link('traffic-fpga'));
  await over();
  assert.deepEqual(await front(page), ['design', 'design']);
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});
