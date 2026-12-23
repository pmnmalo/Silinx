// UI: Share Project…'s three ways on the Silinx site (#4640, #4634: web/js/share-how.js, web/js/share-via.js):
// the Share: row's A copy, Live peer to peer (no relay), Live via your Cloudflare relay (#4670: that
// order, the arrow key's too), each with its note, no other row of choices; File ▸ Share Project… opening A copy, and
// Live's window while shared (#4669); Live's window opened peer to peer with no Cloudflare relay set up; the
// Cloudflare one chosen from A copy's window: none set up said below the row (where to set one up, Set Up a Cloudflare
// Relay… opening the guide), Start Sharing disabled; peer to peer chosen in the same window (not reopened), its
// explanation; the relay set up while the window is open (as the Collaboration tab's Relay box does): its address shown
// with Change…, its key nowhere, Start Sharing through it (the page meeting its followers at the relay), the other way
// locked while shared; the Live way chosen remembered for Share Live…; the window's size the same throughout (#4617);
// Live (either way) to A copy with no frame between, one window in every frame (#4676: test/ui/share-frames.js);
// in Portuguese. The
// relay is the real Worker (packages/silinx-relay-cloudflare) on the Workers shim (test/workers-shim.js), among the
// site's relays. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { framesOf, checkFrames, shareAbout, sameLines } from './share-frames.js';
import { buildSite } from './site-lib.js';
import { serveWorker } from '../workers-shim.js';
import worker, { RelayRoom } from '../../packages/silinx-relay-cloudflare/src/worker.js';

const KEY = 'a-relay-key-of-24-characters-or-more';
let env, site, relay;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  relay = await serveWorker({ worker, env: { RELAY_KEY: KEY, ORIGINS: 'https://pmnmalo.github.io' }, objects: { ROOMS: ctx => new RelayRoom(ctx, {}) } });
  site = await buildSite(env.tmp, { relays: [relay.url] });
  if (!site.skip) relay.env.ORIGINS = `https://pmnmalo.github.io ${new URL(site.url).origin}`;
});
after(async () => { site?.close?.(); await relay?.close(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

const loaded = async (page) => {
  await page.goto(`${site.url}index.html`);
  await page.booted({ startup: true, what: 'site boot', timeout: 60000 });
};
// (no relay set, no way remembered, no STUN server: this computer's own addresses; the meeting point this browser's)
const boot = async (page, pt = false) => {
  await loaded(page);
  await page.eval((p) => {
    for (const k of ['collab.relay', 'collab.via']) { localStorage.removeItem(`silinx.${k}`); localStorage.removeItem(`silinx.dev.${k}`); }
    for (const k of ['silinx.collab.stun', 'silinx.dev.collab.stun']) localStorage.setItem(k, '[]');
    for (const k of ['silinx.collab.meeting', 'silinx.dev.collab.meeting']) localStorage.setItem(k, 'local');   // (never the public trackers)
    localStorage.setItem('silinx.collab.name', 'Ana');
    if (p) localStorage.setItem('silinx.lang', 'pt');
  }, pt);
  if (pt) await loaded(page);   // (the language read when the page loads)
};
const newProject = async (page, name, pt = false) => {
  // (the menu hidden in the Silinx interface: its item by its English label)
  await page.menu(pt ? 'Ficheiro' : 'File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main .kind-cards'), [], { what: 'the New Project Wizard' });
  await page.click('.dlg-overlay .dlg-buttons button', { index: 1 });   // (Next >: its kind, With an FPGA, #5041)
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main input[type=text]'), [], { what: 'its name' });
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', 'gates-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });   // (its board: after Start from, the same page, #6143)
  await page.click('.dlg-overlay .dlg-buttons button', { index: 1 });   // (Next >)
  await page.click('.dlg-overlay .dlg-buttons button.primary');          // (Finish)
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && window.Silinx.project.top, [name]);
  // (its tabs in the place of the Start page's, the Design page in front: a click meant for the Collaboration tab landed on
  // the Design tab, which comes where it was, #4640)
  await page.waitFor(() => !document.documentElement.hasAttribute('data-no-project') && document.getElementById('left').dataset.page === 'design', [], { what: 'the project\'s tabs' });
};
const open = async (page, pt = false) => {
  await page.menu(pt ? 'Ficheiro' : 'File', pt ? 'Partilhar Projeto…' : 'Share Project…').catch(() => page.menu(pt ? 'Ficheiro' : 'File', 'Share Project…'));
  await page.waitDialog(pt ? 'Partilhar Projeto' : 'Share Project');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay input[name=share-how]:checked'), [], { what: 'the Share row' });
};
// Share Live… (the Collaboration tab's): Live's window, its way the one last chosen (#4669: File ▸ Share Project… opens A
// copy while nothing is shared)
const openLive = async (page, pt = false) => {
  await page.leftTab('collab');
  await page.click('#collab-page .entry a', { text: pt ? 'Partilhar em Direto…' : 'Share Live…' });
  await page.waitDialog(pt ? 'Partilhar Projeto' : 'Share Project');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .collab-dlg .share-via'), [], { what: 'Live\'s window' });
};
const live = () => document.querySelector('.dlg-overlay .collab-dlg .share-via');
// a way of the Share: row chosen: A copy and Live swap the window; Live's other way keeps it
const choose = async (page, how) => {
  await page.click(`.dlg-overlay input[data-field="how-${how}"]`);
  await page.waitFor((x) => document.querySelectorAll('.dlg-overlay').length === 1 && document.querySelector(`.dlg-overlay input[data-field="how-${x}"]`)?.checked && (x === 'copy' ? !document.querySelector('.dlg-overlay .collab-dlg') : !!document.querySelector('.dlg-overlay .collab-dlg .share-via')), [how], { what: `${how} chosen` });
};
const windowBox = (page) => page.eval(() => { const r = [...document.querySelectorAll('.dlg-overlay .dlg')].pop().getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v)); });
// the Share: row (its label, each choice and its note), the one chosen, the way's sentence shown below it (#4712), the
// relay's part, Start Sharing's state; no other row of radios
const ways = (page) => page.eval(() => {
  const q = (s) => document.querySelector(`.dlg-overlay ${s}`);
  const shown = (e) => !!e && !e.closest('[hidden]');
  return {
    row: [q('.share-how > label').textContent, ...[...document.querySelectorAll('.dlg-overlay .share-how-choices > label')].map((l) => [l.firstElementChild.nextElementSibling.textContent, l.querySelector('.share-how-note').textContent])],
    how: q('input[name=share-how]:checked')?.value,
    about: [...document.querySelectorAll('.dlg-overlay .share-about > p')].filter((p) => getComputedStyle(p).visibility !== 'hidden').map((p) => p.textContent),
    relay: shown(q('.share-via-status')) && getComputedStyle(q('.share-via-status')).visibility !== 'hidden' ? [...q('.share-via-status').children].map((e) => e.textContent) : null,
    start: !q('.dlg-buttons button.primary').disabled,
    radios: [...new Set([...document.querySelectorAll('.dlg-overlay input[type=radio]')].map((r) => r.name))],
  };
});
// (#4714) the relay set's row: Live's way's part, right below Your name (its label, box and error line); the buttons' top
// (the same for either way: nothing moves below the row, #4676)
const relayRow = (page) => page.eval(() => {
  const via = document.querySelector('.dlg-overlay .share-via'), st = via.querySelector('.share-via-status');
  const label = [...document.querySelectorAll('.dlg-overlay .collab-dlg > label')].find((l) => l.nextElementSibling?.classList.contains('collab-name-box'));
  const box = document.querySelector('.dlg-overlay .collab-name-box');
  return { last: via.lastElementChild === st, name: label.textContent, after: via.previousElementSibling?.classList.contains('collab-name-error'), below: st.getBoundingClientRect().top >= box.getBoundingClientRect().bottom - 1, buttonsTop: Math.round(document.querySelector('.dlg-overlay .dlg-buttons').getBoundingClientRect().top) };
});
// (#4712: the Share: row the window's first, the way's sentence below it; every way's sentence as many lines)
const twins = async (page, what) => { assert.ok((await shareAbout(page)).first, `${what}: the Share: row first`); await sameLines(page, what); };
const warnings = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l));

const ROW = ['Share:', ['A copy', 'A link with the project in it'], ['Live peer to peer (no relay)', 'Others follow it as you work, with no setup'], ['Live via your Cloudflare relay', 'Others follow it as you work, on any network']];
const RELAY = 'Others follow the project live, read only: its files and drawings as they change, and what you do. They meet you at your own relay on Cloudflare, set up once in the Collaboration tab. It works on any network, schools included, on the free plan.';
const PEER = 'Others follow the project live, read only: its files and drawings as they change, and what you do. They connect straight to your browser through the public meeting point, with no setup. Some school and office networks block these connections.';
const PEER_PT = 'Outros seguem o projeto em direto, só de leitura: os ficheiros e desenhos à medida que mudam, e o que faz. Ligam-se diretamente ao seu navegador pelo ponto de encontro público, sem configuração. Algumas redes de escolas e empresas bloqueiam estas ligações.';
const RELAY_PT = 'Outros seguem o projeto em direto, só de leitura: os ficheiros e desenhos à medida que mudam, e o que faz. Encontram-no num retransmissor seu no Cloudflare, configurado uma vez no separador Colaboração. Funciona em qualquer rede, escolas incluídas, no plano gratuito.';
const NONE = ['No Cloudflare relay is set up yet: set one up first, here or in the Collaboration tab ▸ Cloudflare Relay.', 'Set Up a Cloudflare Relay…'];
const SET = (a, k) => { localStorage.setItem('silinx.collab.relay', JSON.stringify({ address: a, key: k })); dispatchEvent(new CustomEvent('silinx:relay-changed')); };

uiTest('#4640 Share Project…: A copy | Live via your Cloudflare relay | Live peer to peer in one row, Live\'s way explained below it; none set up: said, Start Sharing disabled; one set up: its address, Change…, shared through it, the other way locked; remembered; the window\'s size kept', E, async (page) => {
  await boot(page);
  await newProject(page, 'via');
  // File ▸ Share Project…: A copy, nothing shared (#4669); the row's three ways in their order, the keyboard's too (#4670)
  await open(page);
  assert.deepEqual([(await ways(page)).row, (await ways(page)).how], [ROW, 'copy']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay input[name=share-how]')].map((r) => r.dataset.field)), ['how-copy', 'how-live-peer', 'how-live-relay']);
  // (the arrow key: the next way, peer to peer: Live's window)
  await page.eval(() => document.querySelector('.dlg-overlay input[data-field=how-copy]').focus());
  await page.key('ArrowRight');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay').length === 1 && !!document.querySelector('.dlg-overlay .collab-dlg .share-via') && document.querySelector('.dlg-overlay input[data-field="how-live-peer"]')?.checked, [], { what: 'Live peer to peer by the arrow key' });
  // Live's window, peer to peer: one row of choices, its way explained below; the intro and the two ways' explanations
  // the same number of lines as their twins, A copy's intro and the other way's (#4676), on a phone too
  await twins(page, 'Live peer to peer');
  await page.setViewport(375, 812);
  try { await twins(page, 'Live peer to peer, 375 px'); } finally { await page.setViewport(1400, 900); }
  const box = await windowBox(page), sizes = [];
  const step = async (name) => sizes.push([name, await windowBox(page)]);
  assert.deepEqual(await ways(page), { row: ROW, how: 'live-peer', about: [PEER], relay: null, start: true, radios: ['share-how'] });
  // A copy: the same row, nothing chosen of Live's; switched with no frame between (#4676: one window in every frame)
  checkFrames(await framesOf(page, 'how-copy', 'copy'), 'live', 'copy', 'Live peer to peer to A copy');
  await step('a copy');
  assert.equal((await ways(page)).how, 'copy');
  assert.deepEqual((await ways(page)).row, ROW);
  // the Cloudflare relay from A copy's window: none set up, said, the guide offered, Start Sharing disabled
  await choose(page, 'live-relay'); await step('Cloudflare, none set up');
  const rowRelay = await relayRow(page);
  assert.deepEqual([rowRelay.last, rowRelay.name, rowRelay.after, rowRelay.below], [true, 'Your name, as they see it:', true, true]);
  assert.deepEqual(await ways(page), { row: ROW, how: 'live-relay', about: [RELAY], relay: NONE, start: false, radios: ['share-how'] });
  await page.click('.dlg-overlay [data-action=relay-setup]');
  await page.waitDialog('Set Up a Cloudflare Relay');
  await page.dialogButton('Cancel');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay').length === 1, [], { what: 'the guide closed' });
  assert.equal((await ways(page)).start, false);
  // peer to peer in the same window (not reopened: the name typed kept)
  await page.fill('.dlg-overlay input[data-field=name]', 'Ana Live');
  await choose(page, 'live-peer'); await step('peer to peer');
  assert.equal((await relayRow(page)).buttonsTop, rowRelay.buttonsTop, 'the buttons where they were, peer to peer');
  assert.deepEqual(await ways(page), { row: ROW, how: 'live-peer', about: [PEER], relay: null, start: true, radios: ['share-how'] });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay input[data-field=name]').value), 'Ana Live');
  // a relay set up meanwhile (the Collaboration tab's Relay box): its address, Change…; its key nowhere
  await choose(page, 'live-relay');
  await page.eval(SET, relay.url, KEY);
  const host = new URL(relay.url).host;
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .share-via-at'), [], { what: 'the relay shown' });
  assert.deepEqual(await ways(page), { row: ROW, how: 'live-relay', about: [RELAY], relay: ['Your relay:', host, 'Change…'], start: true, radios: ['share-how'] });
  await twins(page, 'Live via the Cloudflare relay');
  assert.equal(await page.eval((k) => document.querySelector('.dlg-overlay .dlg').innerHTML.includes(k), KEY), false, 'the key nowhere in the window');
  await step('Cloudflare, set up');
  // Start Sharing through it: the page meets its followers at the relay; the other way locked, the explanation hidden
  await page.dialogButton('Start Sharing');
  await page.waitFor(() => !document.querySelector('.dlg-overlay .collab-links').hidden, [], { what: 'shared' });
  await step('shared');
  // (#4669: while shared, File ▸ Share Project… opens Live's window, the way in use: its links, Stop Sharing)
  await page.dialogButton('Close');
  await page.waitNoDialog();
  await open(page);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .collab-dlg') && !document.querySelector('.dlg-overlay .collab-links').hidden, [], { what: 'Live\'s window while shared' });
  assert.deepEqual([(await ways(page)).how, await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons button')].map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`))], ['live-relay', ['Start Sharing (off)', 'Stop Sharing', 'Close']]);
  await step('shared, opened again');
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .share-via').hidden, ...['copy', 'live-relay', 'live-peer'].map((x) => document.querySelector(`.dlg-overlay input[data-field="how-${x}"]`).disabled)]), [true, false, false, true]);
  await page.waitConsole(new RegExp(`^This page hosts the shared project: its followers meet it at the relay at ${host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, then connect to it directly when they can, through the relay otherwise; it sees no file\\. It lasts while this page is open\\.$`, 'm'));
  await page.dialogButton('Stop Sharing');
  await page.waitFor(() => document.querySelector('.dlg-overlay .collab-links').hidden, [], { what: 'stopped' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay input[data-field="how-live-peer"]').disabled), false, 'unlocked once stopped');
  // (#4676: from the Cloudflare relay's window to A copy, no frame between)
  checkFrames(await framesOf(page, 'how-copy', 'copy'), 'live', 'copy', 'Live via the Cloudflare relay to A copy');
  await step('a copy, from the relay\'s');
  assert.deepEqual(sizes, sizes.map(([n]) => [n, box]));
  await page.dialogButton('Close');
  await page.waitNoDialog();
  // remembered for Share Live… (the Collaboration tab's): the Cloudflare relay; peer to peer once shared that way, even
  // with a relay set up; File ▸ Share Project… still A copy (#4669)
  await open(page);
  assert.equal((await ways(page)).how, 'copy');
  await page.dialogButton('Close');
  await page.waitNoDialog();
  await openLive(page);
  assert.equal((await ways(page)).how, 'live-relay');
  await choose(page, 'live-peer');
  await page.dialogButton('Start Sharing');
  await page.waitFor(() => !document.querySelector('.dlg-overlay .collab-links').hidden, [], { what: 'shared peer to peer' });
  await page.waitConsole(/^This page hosts the shared project: its followers find it at the meeting point when they open the link; it lasts while this page is open\.$/m);
  await page.dialogButton('Stop Sharing');
  await page.waitFor(() => document.querySelector('.dlg-overlay .collab-links').hidden, [], { what: 'stopped' });
  await page.dialogButton('Close');
  await page.waitNoDialog();
  await openLive(page);
  assert.equal((await ways(page)).how, 'live-peer');
  await page.dialogButton('Close');
  await page.waitNoDialog();
  assert.ok(!(await page.consoleText()).includes(KEY), 'the key in no console line');
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.errors, []);
}, { url: () => 'about:blank', timeout: 180000 });

uiTest('#4640 in Portuguese: the Share row\'s three ways, their notes and the ways\' sentences translated; none set up, said; one set up, its address and Alterar…', E, async (page) => {
  await boot(page, true);
  await newProject(page, 'via-pt', true);
  await openLive(page, true);
  const ROW_PT = ['Partilhar:', ['Uma cópia', 'Uma ligação com o projeto lá dentro'], ['Em direto ponto a ponto (sem retransmissor)', 'Os outros seguem-no enquanto trabalha, sem configuração'], ['Em direto pelo seu retransmissor Cloudflare', 'Os outros seguem-no enquanto trabalha, em qualquer rede']];
  assert.deepEqual(await ways(page), { row: ROW_PT, how: 'live-peer', about: [PEER_PT], relay: null, start: true, radios: ['share-how'] });
  await twins(page, 'Portuguese, peer to peer');
  await choose(page, 'live-relay');
  assert.deepEqual(await ways(page), { row: ROW_PT, how: 'live-relay', about: [RELAY_PT], relay: ['Ainda não há nenhum retransmissor Cloudflare configurado: configure um primeiro, aqui ou no separador Colaboração ▸ Retransmissor Cloudflare.', 'Configurar um Retransmissor Cloudflare…'], start: false, radios: ['share-how'] });
  await twins(page, 'Portuguese, the relay');
  await page.setViewport(375, 812);
  try { await twins(page, 'Portuguese, the relay, 375 px'); } finally { await page.setViewport(1400, 900); }
  await page.eval(SET, relay.url, KEY);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .share-via-at'), [], { what: 'the relay shown' });
  assert.deepEqual((await ways(page)).relay, ['O seu retransmissor:', new URL(relay.url).host, 'Alterar…']);
  await page.dialogButton('Fechar');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.errors, []);
}, { url: () => 'about:blank', timeout: 120000 });
