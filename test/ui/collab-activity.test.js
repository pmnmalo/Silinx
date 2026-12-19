// UI: a viewer follows what the owner does, not only its files (#4002, part 1), two participants in one test:
// the owner's Design pane (the row selected, a row collapsed), its simulation (the viewer's page runs it
// again, its own, from the same files: the same SSim in front), its documents closed, its task (Simulate);
// the viewer's own click in the Design
// pane is browsing alone, the owner's selection then not followed, Follow <owner> follows it again; in Portuguese (the
// presence's labels). No warnings at either page.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const warnings = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l));
// a participant opens a link in a page of their own (pt: in Portuguese)
async function join(link, name, { pt = false } = {}) {
  const p = await env.newPage(env.server.url);
  await p.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  if (pt) await p.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await p.goto(`${new URL(link).origin}/?f=1${new URL(link).hash}`);
  await p.waitDialog(pt ? 'Seguir um Projeto Partilhado' : 'Follow a Shared Project');
  // (what a viewer follows, said by the window, #4002)
  assert.equal(await p.eval(() => document.querySelector('.dlg-overlay .collab-dlg p').textContent), pt
    ? 'Esta ligação segue um projeto que alguém partilha: vê os ficheiros e os desenhos à medida que mudam, só de leitura, e o que o seu dono faz (os seus documentos, vistas, simulações, o Experimentar e processos).'
    : 'This link follows a project someone shares: you see its files and drawings as they change, read only, and what its owner does (their documents, views, simulations, Try it and runs).');
  await p.fill('.dlg-overlay input[data-field=name]', name);
  await p.dialogButton(pt ? 'Seguir' : 'Follow');
  await p.waitFor(() => window.Silinx?.project?.name && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
  // (#6141: its project shown, the Start page gone: its name is set as its opening starts, before the page leaves the Start
  // page, which on a slow machine came after the owner's first activity)
  await p.waitFor(() => !document.getElementById('start-page')?.getClientRects().length && document.querySelector('#hier .row[data-key="project"]'), [], { what: 'the project shown', timeout: 30000 });
  // (#8076: its presses recorded, said when a test of it fails: where each landed, what was on top there)
  await p.eval(() => { window.__presses = []; document.addEventListener('pointerdown', (e) => { const t = e.target, top = document.elementFromPoint(e.clientX, e.clientY); window.__presses.push(`${Math.round(e.clientX)},${Math.round(e.clientY)} ${e.isTrusted ? 'trusted' : 'synthetic'} ${e.pointerType} button ${e.button} on ${t.tagName?.toLowerCase()}.${t.className || ''}${t.closest?.('#hier .row') ? ` (row ${t.closest('#hier .row').dataset.key})` : ' (no row)'}, on top ${top?.tagName?.toLowerCase()}.${top?.className || ''}`); }, true); });
  return p;
}
// (#8076, flaky: a follower's own press not taken for browsing alone, not reproduced since: its presses, its console's last
// lines and its presence said with the failure)
const explained = async (fp, e) => {
  const seen = await fp.eval(() => ({ presses: window.__presses, presence: document.querySelector('.collab-presence .collab-btn')?.textContent ?? null })).catch(() => ({}));
  e.message += `\n  the follower's presses: ${JSON.stringify(seen.presses)}; its presence: ${seen.presence}\n  its console's last lines:\n${(await fp.consoleText().catch(() => '')).split('\n').slice(-12).join('\n')}`;
  throw e;
};
const shareNow = (page) => page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.sharedLink(); });
// a module's row of the Design pane: its key (the first of that module's)
const rowKey = (page, mod) => page.waitFor((m) => document.querySelector(`#hier .row[data-module="${m}"]`)?.dataset.key || null, [mod], { what: `${mod}'s row` });
const selected = (page) => page.eval(() => [window.SilinxApp.S.selKey, document.querySelector('#hier .row.sel')?.dataset.key || null]);
const presence = (page) => page.eval(() => document.querySelector('.collab-presence .collab-btn')?.textContent);

uiTest('#4002 a viewer follows the owner\'s Design pane, simulation, documents and view or task; its own click is browsing alone; Follow Ana again', E, async (page) => {
  await makeProject(env, { name: 'GatesAct', template: 'gates-fpga' });
  await page.openProject('GatesAct');
  await page.leftTab('design');
  const link = await shareNow(page);
  const fp = await join(link, 'Rui');
  try {
    await fp.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design, as the owner' });
    // the owner selects a module: the viewer's Design pane selects it too (its Processes the module's)
    const key = await rowKey(page, 'gates');
    await page.click(`#hier .row[data-key="${key}"] .lbl`);
    await fp.waitFor((k) => window.SilinxApp.S.selKey === k && document.querySelector('#hier .row.sel')?.dataset.key === k && window.SilinxApp.S.sel?.module === 'gates', [key], { what: 'the owner\'s selection followed' });
    // the owner collapses the project's row: the viewer's too
    await page.click('#hier .row[data-key="project"] .twisty');
    await fp.waitFor(() => document.querySelector('#hier .row[data-key="project"] + ul')?.hidden === true, [], { what: 'the row collapsed' });
    await page.click('#hier .row[data-key="project"] .twisty');
    await fp.waitFor(() => document.querySelector('#hier .row[data-key="project"] + ul')?.hidden === false, [], { what: 'the row expanded' });
    // the viewer clicks a row of its own: browsing alone; the owner's next selection not followed
    await fp.click('#hier .row[data-key="project"] .lbl');
    await fp.waitConsole(/^Browsing alone: Ana is no longer followed \(Follow Ana, in the toolbar, follows them again\)\.$/m);
    assert.equal(await presence(fp), 'Follow Ana');
    await page.click('#hier .row[data-key="device"] .lbl');
    await new Promise((r) => setTimeout(r, 700));
    assert.deepEqual(await selected(fp), ['project', 'project'], 'not followed while browsing alone');
    // Follow Ana: the owner's selection again
    await fp.click('.collab-presence .collab-btn');
    await fp.waitForSelector('body > .menu-popup');
    await fp.click('body > .menu-popup .mi', { text: 'Follow Ana' });
    await fp.waitConsole(/^Following Ana: their documents, views and selection\.$/m);
    await fp.waitFor(() => window.SilinxApp.S.selKey === 'device', [], { what: 'the owner\'s selection again' });
    assert.equal(await presence(fp), 'Following Ana');
    // the owner simulates: the viewer's page runs the same simulation, its SSim in front
    await page.eval(() => window.SilinxApp.runSimulation('tb_gates'));
    await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_gates' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'the owner\'s SSim', timeout: 30000 });
    await fp.waitFor(() => window.Silinx.active?.id === 'isim:tb_gates' && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { what: 'the viewer\'s SSim', timeout: 30000 });
    // (the same simulation: its signals shown, its own console's lines, the time it ran to)
    const sim = (p) => p.eval(() => ({ rows: window.Silinx.active.view.state.rows.map((r) => r.sig?.path || r.name), log: [...document.querySelector('.doc:not([hidden]) .isim-console')?.children || []].map((e) => e.textContent), to: window.Silinx.active.view.state.runTarget }));
    const [mine, theirs] = [await sim(fp), await sim(page)];
    assert.ok(mine.rows.length >= 2 && mine.log.some((l) => /Simulation finished OK/.test(l)), JSON.stringify(mine));
    assert.deepEqual(mine, theirs);
    assert.match(await fp.consoleText(), /Simulation model ready: \d+ signals?, \d+ process(?:es)?\. Launching SSim view\./);
    // the owner closes it: closed at the viewer's
    await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('isim:tb_gates')));
    await fp.waitFor(() => !window.SilinxApp.findDoc('isim:tb_gates'), [], { what: 'the SSim closed' });
    // the owner's task
    await page.click('#task-switch .task-btn[data-task="sim"]');
    await fp.waitFor(() => document.getElementById('left')?.dataset.page === 'sim', [], { what: 'Simulate, as the owner' });
    assert.deepEqual(await warnings(fp), []);
    assert.deepEqual(await warnings(page), []);
    assert.deepEqual(fp.errors, []);
  } catch (e) { await explained(fp, e); } finally { await fp.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});

uiTest('#4002 in Portuguese: the viewer follows the owner\'s selection; its own click browses alone (Seguir Ana), Seguir Ana follows again', E, async (page) => {
  await makeProject(env, { name: 'GatesActPt', template: 'gates-fpga' });
  await page.openProject('GatesActPt');
  await page.leftTab('design');
  const link = await shareNow(page);
  const fp = await join(link, 'Rui', { pt: true });
  try {
    await fp.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design, as the owner' });
    const key = await rowKey(page, 'gates');
    await page.click(`#hier .row[data-key="${key}"] .lbl`);
    await fp.waitFor((k) => window.SilinxApp.S.selKey === k, [key], { what: 'the owner\'s selection followed' });
    assert.equal(await presence(fp), 'A seguir Ana');
    // (its Design pane drawn first, #7670: the selection followed is S's, which a slow viewer has before its tree)
    await fp.waitForSelector('#hier .row[data-key="project"] .lbl');
    await fp.click('#hier .row[data-key="project"] .lbl');
    await fp.waitFor(() => document.querySelector('.collab-presence .collab-btn')?.textContent === 'Seguir Ana', [], { what: 'browsing alone' });
    await fp.click('.collab-presence .collab-btn');
    await fp.waitForSelector('body > .menu-popup');
    assert.deepEqual(await fp.eval(() => [...document.querySelectorAll('body > .menu-popup .mi .lbl')].map((m) => m.textContent)), ['Ana', 'Rui', 'Seguir Ana', 'Deixar de Seguir']);
    await fp.click('body > .menu-popup .mi', { text: 'Seguir Ana' });
    await fp.waitFor((k) => window.SilinxApp.S.selKey === k && document.querySelector('.collab-presence .collab-btn')?.textContent === 'A seguir Ana', [key], { what: 'following again' });
    assert.deepEqual(await warnings(fp), []);
    assert.deepEqual(fp.errors, []);
  } catch (e) { await explained(fp, e); } finally { await fp.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});

// #5541: the owner's selection arriving while the viewer's button is down on a row of its own: the viewer's Design pane
// was drawn again under the press, so the release was on another element and no click came (CI: 'waiting for browsing
// alone'), the owner's selection followed. The press is the viewer's own action: browsing alone from it, the pane not
// drawn again, the click its row's.
uiTest('#5541 a viewer\'s press on a row while the owner selects another: browsing alone, its row selected, the owner\'s not followed', E, async (page) => {
  await makeProject(env, { name: 'GatesPress', template: 'gates-fpga' });
  await page.openProject('GatesPress');
  await page.leftTab('design');
  const link = await shareNow(page);
  const fp = await join(link, 'Rui');
  try {
    await fp.waitFor(() => document.documentElement.dataset.task === 'edit', [], { what: 'Design, as the owner' });
    const key = await rowKey(page, 'gates');
    await page.click(`#hier .row[data-key="${key}"] .lbl`);
    await fp.waitFor((k) => window.SilinxApp.S.selKey === k && document.querySelector('#hier .row.sel')?.dataset.key === k, [key], { what: 'the owner\'s selection followed' });
    // the viewer's button down on the project's row; the owner selects the device meanwhile; the button released
    const { x, y } = await fp.point('#hier .row[data-key="project"] .lbl');
    await fp.mouse('mouseMoved', x, y);
    await fp.mouse('mousePressed', x, y);
    await page.click('#hier .row[data-key="device"] .lbl');
    await new Promise((r) => setTimeout(r, 700));
    await fp.mouse('mouseReleased', x, y);
    await fp.waitConsole(/^Browsing alone: Ana is no longer followed \(Follow Ana, in the toolbar, follows them again\)\.$/m);
    assert.equal(await presence(fp), 'Follow Ana');
    assert.deepEqual(await selected(fp), ['project', 'project']);
    assert.deepEqual(await warnings(fp), []);
    assert.deepEqual(await warnings(page), []);
    assert.deepEqual(fp.errors, []);
  } catch (e) { await explained(fp, e); } finally { await fp.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});

// #8076: the owner's selection arriving before its row is on the follower's page (its project still opening, its Design
// pane still filling: CI, 'waiting for the owner\'s selection followed'): looked for again at the next look, selected
// once its row is there, its Processes the module's; not taken for put while it was not
uiTest('#8076 the owner\'s selection before its row is on the page: selected once the row is there', E, async (page) => {
  await makeProject(env, { name: 'GatesSelLate', template: 'gates-fpga' });
  const put = () => page.eval(async () => {
    const a = await import('/js/collab-activity.js'), c = await import('/core/collab-channels.js');
    const design = c.designActivity('device', new Map());
    window.__st ??= a.followState();
    await a.followActivity(window.__st, (ch) => (ch === 'design' ? design : null));
    return [window.SilinxApp.S.selKey ?? null, document.querySelector('#hier .row.sel')?.dataset.key ?? null, window.SilinxApp.S.sel ? Object.keys(window.SilinxApp.S.sel).sort().join() : null];
  });
  // (no project open yet: nothing to select)
  assert.equal(await page.eval(() => window.SilinxApp.S.project?.name ?? null), null);
  assert.deepEqual(await put(), [null, null, null]);
  // (its project open, its top module selected by the opening; the next look: the owner's row, the device's, selected as
  // the owner's click would)
  await page.openProject('GatesSelLate');
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.selKey), 'm:gates');
  assert.deepEqual(await put(), ['device', 'device', 'type']);
  // (the next look again: nothing more, nothing undone)
  assert.deepEqual(await put(), ['device', 'device', 'type']);
  assert.deepEqual(await warnings(page), []);
});

// #4865: the viewer's own click while the owner's document was still opening at the viewer's (its Design Summary, its
// summary.js held here by CDP's Fetch: a loaded machine): browsing alone, the document the viewer opens then stays in
// front, the owner's Design Summary opening behind it, not brought over it once it has opened
uiTest('#4865 a viewer browsing alone while the owner\'s Design Summary was opening: the viewer\'s own document stays in front', E, async (page) => {
  await makeProject(env, { name: 'GatesActLate', template: 'gates-fpga' });
  await page.openProject('GatesActLate');
  await page.eval(() => window.SilinxApp.openSummary());   // (not opened with the project since #8388)
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the owner\'s Design Summary in front' });
  // (the owner back on the Design tab, the Design Summary still in front: the Design Summary brings the Implementation tab
  // forward, #8840, which the viewer would follow)
  await page.leftTab('design');
  const link = await shareNow(page);
  const p = await env.newPage(env.server.url);
  const held = [];
  const off = p.cdp.on((m) => { if (m.sessionId === p.sessionId && m.method === 'Fetch.requestPaused') held.push(m.params.requestId); });
  try {
    await p.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
    await p.send('Network.enable');
    await p.send('Network.setCacheDisabled', { cacheDisabled: true });
    await p.send('Fetch.enable', { patterns: [{ urlPattern: '*/js/summary.js*', requestStage: 'Request' }] });
    await p.goto(`${new URL(link).origin}/?f=1${new URL(link).hash}`);
    await p.waitDialog('Follow a Shared Project');
    await p.fill('.dlg-overlay input[data-field=name]', 'Rui');
    await p.dialogButton('Follow');
    await p.waitFor(() => window.Silinx?.project?.name && window.Silinx.startupChecked, [], { what: 'the project open', timeout: 30000 });
    await p.waitFor(() => !!document.querySelector('#hier .row[data-key="project"] .lbl')?.getClientRects().length, [], { what: 'the Design pane' });
    // (asked for once the owner's Design Summary is followed: none opened with the project since #8388)
    for (let i = 0; i < 400 && !held.length; i++) await new Promise((r) => setTimeout(r, 25));
    assert.ok(held.length > 0, 'summary.js held');
    await p.click('#hier .row[data-key="project"] .lbl');
    await p.waitConsole(/^Browsing alone: Ana is no longer followed \(Follow Ana, in the toolbar, follows them again\)\.$/m);
    await p.eval(() => window.SilinxApp.openFile('basys2/src/gates.vhd'));
    await p.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/gates.vhd', [], { what: 'the viewer\'s own document' });
    off();
    await p.send('Fetch.disable');
    for (const id of held) await p.send('Fetch.continueRequest', { requestId: id }).catch(() => {});
    await p.waitFor(() => window.Silinx.docs.some((d) => d.id === 'summary'), [], { what: 'the owner\'s Design Summary opened' });
    // (the opening's end, and the page's next frames: what the follow did after it)
    await p.eval(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 400)))));
    assert.equal(await p.eval(() => window.Silinx.active?.id), 'file:basys2/src/gates.vhd', 'the viewer\'s document still in front');
    assert.equal(await presence(p), 'Follow Ana');
    assert.deepEqual(await warnings(p), []);
    assert.deepEqual(p.errors, []);
  } finally { off(); await p.close(); await page.eval(async () => (await import('/js/collab-share.js')).stopSharing()); }
});

// #8840: the document brought to the front chooses the side panel's tab; a viewer's tab is the owner's (#4002): the owner
// back on the Design tab with its Design Summary, then a test bench's source, in front; a viewer joining then has them in
// front on the Design tab, as the owner, not the tab the document would choose (the mirrored Design Summary brought the
// viewer's page to Implementation, the owner on Design)
uiTest('#8840 a viewer whose owner has the Design Summary or a test bench in front on the Design tab keeps the Design tab', E, async (page) => {
  await makeProject(env, { name: 'GatesTabs', template: 'gates-fpga' });
  await page.openProject('GatesTabs');
  const link = await shareNow(page);
  const front = async (fn, id, what) => {
    await page.eval(fn);
    await page.waitFor((x) => window.Silinx.active?.id === x, [id], { what });
    await page.leftTab('design');
    await page.waitFor((x) => window.Silinx.active?.id === x && document.getElementById('left')?.dataset.page === 'design', [id], { what: `${what}, on the Design tab` });
  };
  for (const [fn, id, what] of [[() => window.SilinxApp.openSummary(), 'summary', 'the Design Summary'],
    [() => window.SilinxApp.openFile('basys2/sim/tb_gates.vhd'), 'file:basys2/sim/tb_gates.vhd', 'the test bench']]) {
    await front(fn, id, what);
    const fp = await join(link, 'Rui');
    try {
      await fp.waitFor((x) => window.Silinx.active?.id === x, [id], { what: `${what} in front at the viewer's`, timeout: 30000 });
      // (the page's next frames: whatever the follow does after it)
      await fp.eval(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 400)))));
      assert.equal(await fp.eval(() => document.getElementById('left')?.dataset.page), 'design', `${what}: the viewer's tab`);
      assert.ok(await fp.eval(() => !!document.querySelector('#hier .row[data-key="project"] .lbl')?.getClientRects().length), 'the Design pane shown');
      assert.equal(await presence(fp), 'Following Ana');
      assert.deepEqual(await warnings(fp), []);
    } catch (e) { await explained(fp, e); } finally { await fp.close(); }
  }
  await page.eval(async () => (await import('/js/collab-share.js')).stopSharing());
  assert.deepEqual(await warnings(page), []);
});
