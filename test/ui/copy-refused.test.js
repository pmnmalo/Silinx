// UI (#10853): a copy that the browser refuses says so in the console, once a click, and nothing says "copied": Symbol Info's
// HDL (its text selected), a part's link and a signal's path in SSim's Objects panel (in the line), a project's link and a relay's key (not in the
// line); an editor's Copy, said once and pasted all the same; in Portuguese; a copy the browser lets through says no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newDoc } from '../../core/schdoc.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const SCH = '.doc:not([hidden]) .sch-editor', CIRC = '.doc:not([hidden]) .circuit-editor';
const MAJ3 = fs.readFileSync(new URL('../fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
const NOT = 'WARNING: Not copied: the browser does not let this page use the clipboard. ';
const NAO = 'WARNING: Não copiado: o navegador não deixa esta página usar a área de transferência. ';

// the page's two ways to the clipboard refused, or let through (what was copied kept in window.__copied)
const clipboard = (page, lets) => page.eval((lets) => {
  document.execCommand = () => false;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    writeText: async (t) => { if (!lets) throw new DOMException('refused', 'NotAllowedError'); window.__copied = t; },
    readText: async () => { throw new DOMException('refused', 'NotAllowedError'); } } });
}, lets);
// the console's lines on copies since the last call
const lines = async (page, n) => {
  const read = () => page.eval(() => window.__console().split('\n').filter((l) => /copied|copiad/i.test(l)).slice(window.__seen || 0));
  await page.waitFor((n) => window.__console().split('\n').filter((l) => /copied|copiad/i.test(l)).length >= (window.__seen || 0) + n, [n], { what: `${n} line(s) on copies` });
  const got = await read();
  await page.eval((k) => { window.__seen = (window.__seen || 0) + k; }, got.length);
  return got;
};
const partLink = async (page) => {
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/maj3.silinx-part.json"] + .circ-pkg-more`).scrollIntoView({ block: 'center' }), CIRC);
  await page.click(`${CIRC} .circ-lib-part[data-part="parts/maj3.silinx-part.json"] + .circ-pkg-more`);
  await page.eval(() => [...document.querySelectorAll('.menu-popup .mi')].find((x) => x.dataset.label === 'Copy Part Link' || /Copy Part Link|Copiar Ligação/.test(x.textContent)).click());
};

uiTest('#10853 a copy refused by the browser: said in the console, its text selected or in the line, never "copied"; Portuguese', E, async (page) => {
  const doc = newDoc('info', 'vhdl');
  doc.symbols.push({ id: 'S1', type: 'fdce', x: 300, y: 200, rot: 0, mirror: false, name: 'U1', params: { init: '0' } });
  await makeProject(env, { name: 'CopyNo', files: { 'xc3s250e/src/info.sch.json': JSON.stringify(doc) } });
  await page.openProject('CopyNo');
  await page.eval(() => window.SilinxApp.openSch('xc3s250e/src/info.sch.json'));
  await page.waitFor((sel) => window.Silinx.active?.id === 'sch:xc3s250e/src/info.sch.json' && document.querySelector(`${sel} .se-symrow`), [SCH]);
  await clipboard(page, false);
  // Symbol Info: the HDL shown is selected
  await page.eval(async () => {
    const { openSymbolInfo } = await import('/js/symbol-info.js');
    const host = document.createElement('div');
    document.body.append(host);
    window.__info = openSymbolInfo({ container: host, type: 'fdce', params: {}, draw: () => '<svg></svg>' });
  });
  await page.waitForSelector('.se-symdoc [data-act=copy-hdl]');
  const copyHdl = () => page.eval(() => document.querySelector('.se-symdoc [data-act=copy-hdl]').click());
  await copyHdl();
  assert.deepEqual(await lines(page, 1), [`${NOT}Its text is selected: Ctrl+C (⌘C on a Mac) copies it.`]);
  const sel = await page.eval(() => [getSelection().toString().trim(), document.querySelector('.se-symdoc .sd-code').textContent.trim()]);
  assert.match(sel[1], /entity/);
  assert.equal(sel[0], sel[1], 'the HDL selected');
  // let through: the HDL copied, nothing said
  await clipboard(page, true);
  await copyHdl();
  assert.equal((await page.waitFor(() => window.__copied, [], { what: 'the HDL copied' })).trim(), sel[1]);
  assert.deepEqual(await lines(page, 0), []);
  await clipboard(page, false);
  await page.eval(() => window.__info.close());
  // SSim's Copy Path: the path in the line
  await page.eval(async () => {
    const { mountObjects } = await import('/js/isim-objects.js');
    const V = await import('/core/values.js');
    const host = document.createElement('div');
    host.innerHTML = __tt.html('<div class="isim-obj-scope"></div><table class="isim-objs"><tbody></tbody></table>');
    const inst = { name: 'u1', path: 'tb.u1', lang: 'vhdl', ports: [] };
    const q = { name: 'q', path: 'tb.u1.q', t: { kind: 'logic', w: 1, s: false, scalar: true }, val: V.fromInt(1, 1, false), wave: null, inst };
    inst.signals = [q];
    const no = () => {};
    mountObjects({ st: { curInst: inst, rows: [], selObj: new Set(), cursor: 0 }, sim: { valueAt: () => q.val }, $: (s) => host.querySelector(s), objBody: host.querySelector('tbody'),
      instSignals: () => [{ sig: q, port: null }], addSignals: no, rebuildFlat: no, updateVScroll: no, invalidate: no, showMenu: (x, y, items) => { window.__menu = items; },
      forceDialog: no, isForced: () => false, removeForces: no, onOpenSource: no, openSource: no }).renderObjects();
    host.querySelector('tbody tr').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    window.__path = (await import('/js/isim.js')).pathOf(q);
    window.__menu.find((i) => i.label === 'Copy Path').action();
  });
  assert.deepEqual(await lines(page, 1), [`${NOT}Its text: ${await page.eval(() => window.__path)}`]);
  // a project's link: not in the line, and not said copied
  await page.eval(() => { import('/js/link-copy.js').then((m) => m.copyLinkDialog({})); });
  await page.waitFor(() => (document.querySelector('.dlg-overlay .link-generate:not(:disabled)')?.click(), document.querySelector('.dlg-overlay .link-out')?.value) || null, [], { what: 'the link generated' });
  await page.click('.dlg-overlay .link-copy');
  assert.deepEqual(await lines(page, 1), [`${NOT}Paste in Silinx has it.`]);
  await page.dialogButton('Close');
  await page.waitNoDialog();
  // the relay's key: said not copied, the key itself in no line of the console
  await page.eval(() => { import('/js/relay-setup.js').then((m) => m.relaySetupDialog()); });
  await page.waitForSelector('.dlg-overlay button[data-action=copy-key]');
  const key = await page.eval(() => document.querySelector('.dlg-overlay input[data-field=relay-key]').value);
  assert.match(key, /^[\w-]{43}$/);
  await page.click('.dlg-overlay button[data-action=copy-key]');
  assert.deepEqual(await lines(page, 1), [`${NOT}Paste in Silinx has it.`]);
  assert.equal((await page.consoleText()).includes(key), false, 'the key in no line');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // an editor's Copy: said once, pasted all the same
  const twice = await page.eval(async () => {
    const { writeClip, readClip } = await import('/js/clipboard.js');
    await writeClip('text', 'one'); await writeClip('text', 'two');
    return readClip('text');
  });
  assert.equal(twice, 'two');
  assert.deepEqual(await lines(page, 1), [`${NOT}Paste in Silinx has it.`]);
});

uiTest('#10853 a part\'s link refused by the browser: in the line, not said copied; let through, said copied; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CopyPart', start: 'circuit', top: '', files: { 'src/pl.circ.json': JSON.stringify(newCircuit('pl', 'vhdl'), null, 2), 'parts/maj3.silinx-part.json': MAJ3 } });
  await page.setViewport(1440, 900);
  await page.openProject('CopyPart');
  await page.eval(() => window.SilinxApp.openFile('src/pl.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/maj3.silinx-part.json"]`), [CIRC], { what: 'the part in the panel' });
  await clipboard(page, false);
  await partLink(page);
  const [no, ...rest] = await lines(page, 1);
  assert.deepEqual(rest, []);
  assert.ok(no.startsWith(`${NOT}Its text: http://`) && /#part=[\w-]+$/.test(no), no);
  await clipboard(page, true);
  await partLink(page);
  const yes = await lines(page, 1);
  assert.equal(yes.length, 1);
  assert.match(yes[0], /^The link of the part maj3 \(MAJ3\), copied: http:\/\/\S+#part=[\w-]+$/);
  // Portuguese
  await clipboard(page, false);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); window.__seen = window.__console().split('\n').filter((l) => /copied|copiad/i.test(l)).length; });
  await page.eval(async () => {
    const { copyText } = await import('/js/clipboard.js');
    const field = document.createElement('input');
    document.body.append(field);
    await copyText('a', { show: true }); await copyText('b', { field }); await copyText('c');
  });
  assert.deepEqual((await lines(page, 3)).map((l) => l.replace(/^AVISO/, 'WARNING')), [`${NAO}O texto: a`, `${NAO}O texto está selecionado: Ctrl+C (⌘C num Mac) copia-o.`, `${NAO}Colar, no Silinx, tem-no.`]);
});
