// UI: a class followed (#9238, web/js/collab-class-page.js): Follow a Class… of the Collaboration tab opens …/#class in a
// tab of its own. There, the students' links pasted (Add Links…: a line that is no link, a project not shared any more, a
// wrong key), what following them means agreed to once, a row each: its state, its file, its activity, who is in it; the
// links in no text of the page, its address, its console nor its storage; a row opens the student's project in a tab of its
// own, whose address has no link either; the page reloaded resumes with no dialog; the student stops sharing; Try Again, New
// Link…, Remove; Save List… and Open List…. In Portuguese, and on a phone's screen (cards). A room its owner's page hosts,
// found at the tests' own meeting point (never the public trackers). The class's address given to a running Silinx. The exact
// console lines; no warnings but those asserted.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject, waitDownload, chromeOnly, Page } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= not a;\nend rtl;\n';
const FILE = 'xc3s250e/src/top.vhd';
const lines = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter(Boolean);
const warnings = async (page) => (await lines(page)).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l));
const rows = (page) => page.eval(() => [...document.querySelectorAll('#class-page tbody tr')].map((r) => [r.querySelector('.class-open').textContent, r.dataset.state, ...[...r.children].slice(1, 6).map((c) => c.textContent)]));
const waitRow = (page, name, state) => page.waitFor((n, s) => [...document.querySelectorAll('#class-page tbody tr')].some((r) => r.querySelector('.class-open').textContent === n && r.dataset.state === s), [name, state], { what: `${name} ${state}`, timeout: 30000 });
const status = (page) => page.eval(() => [...document.querySelectorAll('#class-page .doc-status .ds-f')].map((e) => e.textContent));
const tool = (page, name) => page.click(`#class-page [data-cmd=${name}]`);
// (the row's ⋮ menu, an item of it)
const command = async (page, name, item) => {
  await page.eval((n) => { const r = [...document.querySelectorAll('#class-page tbody tr')].find((x) => x.querySelector('.class-open').textContent === n); r.querySelector('.class-more').click(); }, name);
  await page.click('body > .menu-popup .mi', { text: item });
};
const openClass = async (page, q = 1) => { await page.goto(`${new URL(env.server.url).origin}/?c=${q}#class`); await page.waitFor(() => !!document.querySelector('#class-page'), [], { what: 'the class\'s page' }); };
// a student's page sharing a project of its own; its viewers' and editors' links
async function student(page, project, name, opts = {}) {
  await makeProject(env, { name: project, top: 'top', files: { [FILE]: TOP } });
  await page.openProject(project);
  await page.eval((f) => window.SilinxApp.openFile(f), FILE);
  return page.eval(async (n, o) => { const m = await import('/js/collab-share.js'); await m.startSharing(n, o); return [m.sharedLink(), m.editorsLink()]; }, name, opts);
}
// (the parts of a link that open the project: no text of a page has them)
const secrets = (link) => new URL(link).hash.replace(/^#\w+=/, '').split('&')[0].split('.');
// (no script of the harness's in a tab the page opened: its console read as there, once it is loaded)
const readable = (tab) => tab.eval(() => { window.__console = () => [...(document.getElementById('console-log')?.children || [])].map((l) => l.textContent).join('\n'); });
// the tab a page opened: attached to, as the harness's own
async function openedTab(page, what) {
  for (let i = 0; i < 100; i++) {
    const { targetInfos } = await env.cdp.send('Target.getTargets');
    const t = targetInfos.find((x) => x.type === 'page' && x.browserContextId === page.contextId && x.targetId !== page.targetId && x.url.includes(new URL(env.server.url).host));
    if (t) {
      const { sessionId } = await env.cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
      const tab = new Page(env, sessionId, t.targetId, page.contextId, page.downloadDir);
      tab.sibling = true;
      await tab.send('Runtime.enable'); await tab.send('Page.enable'); await tab.send('DOM.enable');
      return tab;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no tab opened: ${what}`);
}

uiTest('#9238 a class followed: links pasted, each student\'s row, a project opened, the page reloaded, the share ended; the links nowhere', E, async (page) => {
  const [view, edit] = await student(page, 'Traffic', 'Ana');
  const [room, key] = secrets(view);
  const at = new URL(view).origin;
  const cp = await env.newPage(null);
  try {
    await openClass(cp);
    assert.deepEqual(await cp.eval(() => [document.title, document.querySelector('.class-title').textContent, ...['#main', '#toolbar', '#top-actions', '#class-page', '#console-wrap'].map((s) => document.querySelector(s).getClientRects().length > 0)]),
      ['Silinx · Class', 'Silinx · Class', false, false, false, true, true]);
    assert.deepEqual(await status(cp), ['0 student(s)']);
    assert.equal(await cp.eval(() => document.querySelector('[data-cmd=save-list]').disabled), true);
    // the links: an editors' one, a room that is not there, a broken one; agreed to once
    await tool(cp, 'add-links');
    await cp.waitDialog('Add Links');
    await cp.fill('.dlg-overlay [data-field=links]', `Group 1, ${edit}\nGroup 2, ${at}/#view=${'r'.repeat(22)}.${key}\nGroup 3, no link\nGroup 4, https://other.example.org/#view=${'q'.repeat(22)}.${key}`);
    await cp.dialogButton('Follow');
    await cp.waitDialog('Follow a Class');
    assert.deepEqual(await cp.eval(() => [...document.querySelectorAll('.dlg-overlay .collab-dlg p')].map((p) => p.textContent)),
      ['You follow 2 student(s), read only. Each sees your name among who is in their project, and nothing of the others.']);
    await cp.fill('.dlg-overlay [data-field=name]', 'Prof');
    await cp.dialogButton('Follow');
    await waitRow(cp, 'Group 1', 'following');
    await waitRow(cp, 'Group 2', 'ended');
    assert.deepEqual((await rows(cp)).sort(), [
      ['Group 1', 'following', 'Traffic', `${FILE} : 1`, '–', '–', '1 + you'],
      ['Group 2', 'ended', '–', '–', '–', '–', 'not shared any more']]);
    assert.deepEqual(await status(cp), ['2 student(s)', '1 connected', '1 not shared']);
    // the student sees the teacher, a viewer only
    await page.waitConsole(/^Prof follows your project "Traffic"\.$/m);
    assert.deepEqual((await lines(page)).filter((l) => /^Prof /.test(l)), ['Prof follows your project "Traffic".']);
    // the student works: the last activity, what it was
    await page.eval(() => { const ed = window.Silinx.active.editor; ed.setCursor({ line: 9, ch: 0 }); ed.replaceSelection('  -- one\n'); });
    await cp.waitFor(() => /ago|just now/.test(document.querySelector('#class-page tr[data-state=following] [data-column="Last activity"]').textContent), [], { what: 'the last activity' });
    await cp.waitFor((f) => document.querySelector('#class-page tr[data-state=following] [data-column="File open"]').textContent.startsWith(`${f} : `), [FILE], { what: 'the student\'s line' });
    // no link in the page, its address, its console nor what the browser keeps
    const seen = (p = cp) => p.eval(() => [document.documentElement.outerHTML, location.href, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })].join('\n'));
    for (const s of [room, key, secrets(edit)[2]]) assert.ok(!(await seen()).includes(s), 'a link in the page');
    assert.deepEqual(cp.console.filter((c) => /view=|edit=/.test(c.text)), []);

    if (!chromeOnly) {
      // the row opens the project in a tab of its own: the follow dialog, no link in its address nor its storage
      await cp.click('#class-page tr[data-state=following] .class-open');
      const tab = await openedTab(cp, 'the student\'s project');
      await tab.waitDialog('Follow a Shared Project');
      assert.deepEqual(await tab.eval(() => [location.hash, history.length, window.opener === null, document.querySelector('.dlg-overlay [data-field=name]').value, Object.keys(sessionStorage).filter((k) => /collab/.test(k))]), ['', 1, true, 'Prof', []]);
      // (taken once; in no address the tab had, nor in what either page keeps, shows or says)
      await readable(tab);
      assert.equal(await tab.eval(async () => (await import('/js/collab-class-tab.js')).takeStudent()), null);
      const nowhere = async (when) => {
        const { entries } = await tab.send('Page.getNavigationHistory');
        const text = [await seen(tab), await seen(cp), await tab.consoleText(), JSON.stringify(entries), JSON.stringify([tab.console, cp.console])].join('\n');
        for (const s of [room, key]) assert.ok(!text.includes(s), `the link ${when}`);
        return entries.map((e) => new URL(e.url).hash);
      };
      assert.deepEqual(await nowhere('as the tab opens'), ['']);
      await tab.dialogButton('Follow');
      await tab.waitFor(() => window.Silinx?.project?.name === 'Traffic', [], { what: 'the student\'s project open', timeout: 30000 });
      await cp.waitFor(() => document.querySelector('#class-page tr[data-state=following] [data-column="In it"]').textContent === '2 + you', [], { what: 'the other follower in' });
      await nowhere('once followed');
      await tab.close();
    }

    assert.deepEqual((await lines(cp)).filter((l) => /Follow a class/.test(l)), [
      'WARNING: Follow a class: line 3: no link to follow.',
      'WARNING: Follow a class: Group 4: it is shared on the Silinx at other.example.org: open the class there.',
      'Follow a class: 1 editors\' link(s) followed read only.',
      'Follow a class: Group 2: this shared project is no longer shared (its owner stopped sharing it).']);
    // reloaded: followed again, no dialog, the list no longer kept
    await cp.navigated(() => cp.send('Page.reload', {}));
    await waitRow(cp, 'Group 1', 'following');
    await waitRow(cp, 'Group 2', 'ended');
    assert.equal(await cp.eval(() => !!document.querySelector('.dlg-overlay')), false);
    // (the page before the reload left the room: the user in it once)
    assert.deepEqual((await rows(cp)).find((r) => r[0] === 'Group 1').slice(-1), ['1 + you']);
    for (const s of [room, key]) assert.ok(!(await seen()).includes(s), 'a link kept after the reload');

    // Save List…: the viewers' links, the editors' key gone; Remove
    await tool(cp, 'save-list');
    const saved = fs.readFileSync(await waitDownload(cp, 'class.txt'), 'utf8');
    assert.deepEqual(saved.split('\n').map((l) => l.split(', ')[0]), ['Group 1', 'Group 2', '']);
    assert.ok(saved.includes(`#view=${room}.${key}`) && !saved.includes(secrets(edit)[2]));
    await command(cp, 'Group 2', 'Remove');
    await cp.waitFor(() => document.querySelectorAll('#class-page tbody tr').length === 1, [], { what: 'Group 2 removed' });

    // the student stops sharing: said, the row as it was; a new share, New Link…
    await page.eval(async () => (await import('/js/collab-share.js')).stopSharing());
    await waitRow(cp, 'Group 1', 'ended');
    assert.equal((await rows(cp))[0][2], 'Traffic');
    const again = await page.eval(async () => { const m = await import('/js/collab-share.js'); await m.startSharing('Ana'); return m.sharedLink(); });
    await cp.click('#class-page [data-cmd=try-again]');
    await waitRow(cp, 'Group 1', 'ended');
    await command(cp, 'Group 1', 'New Link…');
    await cp.waitDialog('New Link');
    await cp.fill('.dlg-overlay [data-field=link]', again);
    await cp.dialogButton('Follow');
    await waitRow(cp, 'Group 1', 'following');
    assert.equal((await rows(cp)).length, 1);
    assert.deepEqual(await warnings(cp), []);
    assert.deepEqual(await warnings(page), []);
    assert.deepEqual(cp.errors, []);
  } finally { await cp.close(); }
});

uiTest('#9238 the class\'s lines, in Portuguese; Open List…; a phone\'s cards, no wider than the screen', E, async (page) => {
  const [view] = await student(page, 'Lamps', 'Rui');
  const cp = await env.newPage(null);
  try {
    await openClass(cp);
    await cp.eval(() => localStorage.setItem('silinx.lang', 'pt'));
    await openClass(cp, 2);
    assert.deepEqual(await cp.eval(() => [document.title, ...[...document.querySelectorAll('#class-page .asm-btn span:last-child')].map((b) => b.textContent)]), ['Silinx · Turma', 'Adicionar Ligações…', 'Abrir Lista…', 'Guardar Lista…']);
    // a file picked: its text, as the browser gives it
    await cp.eval((text) => {
      HTMLInputElement.prototype.click = function () { const d = new DataTransfer(); d.items.add(new File([text], 'turma.txt', { type: 'text/plain' })); this.files = d.files; this.dispatchEvent(new Event('change')); };
      document.querySelector('[data-cmd=open-list]').click();
    }, `# the class\n${view}\nGroup 2, nothing\n`);
    await cp.waitDialog('Seguir uma Turma');
    assert.deepEqual(await cp.eval(() => [...document.querySelectorAll('.dlg-overlay .collab-dlg p')].map((p) => p.textContent)), ['Segue 1 aluno(s), só de leitura. Cada um vê o seu nome entre quem está no seu projeto, e nada dos outros.']);
    await cp.fill('.dlg-overlay [data-field=name]', 'Prof');
    await cp.dialogButton('Seguir');
    await waitRow(cp, 'Rui', 'following');   // (no name in the list: the project's owner's)
    assert.deepEqual(await rows(cp), [['Rui', 'following', 'Lamps', `${FILE} : 1`, '–', '–', '1 + você']]);
    assert.deepEqual(await status(cp), ['1 aluno(s)', '1 ligado(s)']);
    assert.deepEqual(await cp.eval(() => [...document.querySelectorAll('#class-page th')].map((t) => t.textContent)), ['Aluno', 'Projeto', 'Ficheiro aberto', 'Última atividade', 'Última execução', 'Presentes', '']);
    assert.deepEqual(await warnings(cp), ['WARNING: Follow a class: line 3: no link to follow.']);
    for (const [w, h] of [[820, 1180], [390, 800]]) {
      await cp.setViewport(w, h);
      await cp.waitFor((n) => innerWidth === n, [w], { what: `${w} px wide` });
      assert.deepEqual(await cp.eval(() => { const p = document.querySelector('#class-page .ex-page'), r = document.querySelector('.class-more').getBoundingClientRect(); return [p.scrollWidth <= p.clientWidth, document.querySelector('.class-dot').getBoundingClientRect().bottom > document.querySelector('.class-open').getBoundingClientRect().top, document.documentElement.scrollWidth <= innerWidth, r.right <= innerWidth && r.width > 0, getComputedStyle(document.querySelector('#class-page tbody tr')).display]; }),
        [true, true, true, true, w < 600 ? 'block' : 'table-row'], `${w} px`);
    }
    assert.deepEqual(cp.errors, []);
  } finally { await cp.close(); }
}, { skip: chromeOnly });

uiTest('#9238 a room its owner\'s page hosts, its public servers said; Follow a Class… of the Collaboration tab; #class given to a running Silinx', E, async (page) => {
  await page.eval(async () => {
    localStorage.setItem((await import('/js/collab-rtc.js')).STUN_KEY, '[]');
    localStorage.setItem((await import('/js/collab-meet.js')).MEETING_KEY, 'local');
  });
  const [view] = await student(page, 'Hosted', 'Eva', { via: 'host' });
  await page.eval(() => { location.hash = '#class'; });
  await page.waitConsole(/^Follow a class: it opens in a tab of its own: Follow a Class… in the Collaboration tab\.$/m);
  assert.deepEqual(await page.eval(() => [location.hash, window.Silinx.project.name]), ['', 'Hosted']);
  await page.leftTab('collab');
  await page.click('#collab-page .entry a', { text: 'Follow a Class…' });
  const cp = await openedTab(page, 'the class\'s page');
  try {
    await cp.waitFor(() => location.hash === '#class' && !!document.querySelector('#class-page'), [], { what: 'the class\'s page', timeout: 30000 });
    await readable(cp);
    await tool(cp, 'add-links');
    await cp.waitDialog('Add Links');
    await cp.fill('.dlg-overlay [data-field=links]', view);
    await cp.dialogButton('Follow');
    await cp.waitDialog('Follow a Class');
    await cp.dialogButton('Follow');
    await waitRow(cp, 'Eva', 'following');
    assert.deepEqual((await rows(cp))[0].slice(0, 3), ['Eva', 'following', 'Hosted']);
    await page.waitConsole(/^Guest follows your project "Hosted"\.$/m);
    assert.deepEqual(await warnings(cp), []);
    assert.deepEqual(await warnings(page), []);
    assert.deepEqual(cp.errors, []);
  } finally { await cp.close(); }
}, { skip: chromeOnly });
