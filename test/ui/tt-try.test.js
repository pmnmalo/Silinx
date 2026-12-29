// UI (#9243): a truth table's and a Boolean algebra's Try it in their own editor. Its panel: the inputs' buttons, the
// outputs by the table's model (a don't care the value its expression gives, named), the row they come from, marked in the
// table; a cell clicked, a name changed and Undo while it runs: the outputs follow; Reset; Esc and ✕ end it; a table with
// errors is not tried, the console says why; a table read only is tried too; in Portuguese. No other message.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newTable } from '../../core/logic.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ED = '.doc:not([hidden]) .tt-editor', P = `${ED} .tt-try-panel`;
// (f's row 2 a don't care: 0 by its minimal SOP, a.b + b.c's)
const TABLE = { ...newTable('maj', ['a', 'b', 'c'], ['f', 'g']), table: { f: '00X10111', g: '01101001' } };
const open = async (page, path) => {
  await page.eval((f) => window.SilinxApp.openFile(f), path);
  await page.waitFor((f, ed) => window.Silinx.active?.path === f && document.querySelector(`${ed} .tt-try`), [path, ED], { what: path });
};
const look = (page) => page.eval((ed, p) => {
  const q = (s) => document.querySelector(`${p} ${s}`), dc = q('.tt-try-dc');
  return { ins: [...document.querySelectorAll(`${p} .fsm-bit`)].map((b) => `${b.textContent}${b.classList.contains('on') ? ' on' : ''}`), outs: q('.tt-try-outs').textContent, row: q('.tt-try-n').textContent,
    dc: dc.parentElement.getClientRects().length ? dc.textContent : null, marked: [...document.querySelectorAll(`${ed} tr.tt-now`)].map((r) => r.dataset.r) };
}, ED, P);
const shown = (page) => page.eval((ed, p) => [!document.querySelector(p).hidden, document.querySelector(`${ed} .tt-try`).classList.contains('active'), document.querySelectorAll(`${ed} tr.tt-now`).length], ED, P);
const bit = (page, name) => page.click(`${P} .fsm-bit[data-input="${name}"]`);
const diags = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)|Try it|Experimentar/.test(l));

uiTest('#9243 a Boolean algebra and a truth table tried in their editor: the inputs, the outputs, the row marked, a don\'t care; edited meanwhile; Reset, Esc, ✕', E, async (page) => {
  await makeProject(env, { name: 'TtTry', top: '', files: { 'xc3s250e/src/maj.bool.json': JSON.stringify(TABLE), 'xc3s250e/src/old.tt.json': JSON.stringify({ ...TABLE, name: 'old' }) } });
  await page.openProject('TtTry');
  for (const f of ['xc3s250e/src/maj.bool.json', 'xc3s250e/src/old.tt.json']) {
    await open(page, f);
    assert.deepEqual(await shown(page), [false, false, 0]);
    await page.click(`${ED} .tt-try`);
    assert.deepEqual(await look(page), { ins: ['a = 0', 'b = 0', 'c = 0'], outs: 'f=0  g=0', row: '0', dc: null, marked: ['0'] });
    await bit(page, 'c'); await bit(page, 'a');
    assert.deepEqual(await look(page), { ins: ['a = 1 on', 'b = 0', 'c = 1 on'], outs: 'f=1  g=0', row: '5', dc: null, marked: ['5'] });
    // the row 2, f's don't care: the value its schematic gives, named
    await page.click(`${P} .tt-try-reset`); await bit(page, 'b');
    const dc = await look(page);
    const made = await page.eval(async () => (await import('/core/logic.js')).madeColumns(window.Silinx.active.ttEditor.getModel()).f[2]);
    assert.deepEqual(dc, { ins: ['a = 0', 'b = 1 on', 'c = 0'], outs: `f=${made}  g=1`, row: '2', dc: 'f', marked: ['2'] });
    // edited meanwhile: the cell clicked (X → 0), then Undo; an input's name changed keeps the others' values
    await page.click(`${ED} .tt-cell[data-out=f][data-row="2"]`);
    assert.deepEqual(await look(page), { ...dc, outs: 'f=0  g=1', dc: null });
    await page.eval(() => window.Silinx.active.ttEditor.undo());
    assert.deepEqual(await look(page), dc);
    await page.fill(`${ED} .tt-inputs`, 'x, b, c'); await page.key('Enter');
    assert.deepEqual((await look(page)).ins, ['x = 0', 'b = 1 on', 'c = 0']);
    await page.eval(() => window.Silinx.active.ttEditor.undo());
    // Esc ends it, the row no longer marked; the toolbar's Try it again, then ✕
    await bit(page, 'c');
    await page.key('Escape');
    assert.deepEqual(await shown(page), [false, false, 0]);
    await page.click(`${ED} .tt-try`);
    assert.deepEqual((await look(page)).ins, ['a = 0', 'b = 0', 'c = 0']);
    await page.click(`${P} .try-close`);
    assert.deepEqual(await shown(page), [false, false, 0]);
  }
  assert.deepEqual(await diags(page), []);
});

uiTest('#9243 a table with errors is not tried, one read only is; a follower\'s state put; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TtTry2', start: 'circuit', top: '', files: { 'src/bad.bool.json': JSON.stringify(newTable('bad', ['a', 'a'], ['f'])), 'src/maj.bool.json': JSON.stringify(TABLE) } });
  await page.openProject('TtTry2');
  await open(page, 'src/bad.bool.json');
  const n0 = (await diags(page)).length;
  await page.click(`${ED} .tt-try`);
  assert.deepEqual(await shown(page), [false, false, 0]);
  assert.deepEqual((await diags(page)).slice(n0).map((l) => l.replace(/^ERROR: ?/, '')), ["Try it: bad: it cannot be tried: correct its errors first (the name 'a' is used twice)"]);
  await open(page, 'src/maj.bool.json');
  // the owner's Try it put on a follower's editor, then closed (web/js/collab-try.js)
  const st = await page.eval(() => { const ed = window.Silinx.active.ttEditor; ed.setTryState({ snap: { inputs: { a: 1, b: 1, zz: 1 }, steps: 4 } }); return ed.tryState(); });
  assert.deepEqual(st, { kind: 'tt', sum: { state: 'row 6', steps: 4, inputs: { a: '1', b: '1', c: '0' }, outputs: { f: '1', g: '0' } }, snap: { inputs: { a: 1, b: 1, c: 0 }, steps: 4 } });
  assert.deepEqual((await look(page)).marked, ['6']);
  assert.equal(await page.eval(() => { const ed = window.Silinx.active.ttEditor; ed.setTryState(null); return ed.tryState(); }), null);
  // read only: tried, nothing changed
  await page.eval(async (t) => {
    const { mountTtEditor } = await import('/js/truthtable.js');
    const host = document.createElement('div'); host.id = 'ro'; document.body.append(host);
    window.roEd = mountTtEditor(host, { model: t, readOnly: true });
  }, TABLE);
  assert.deepEqual(await page.eval(() => { const ok = window.roEd.tryIt(); document.querySelector('#ro .fsm-bit[data-input=a]').click(); const s = window.roEd.tryState().sum; window.roEd.destroy(); document.querySelector('#ro').remove(); return [ok, s.state]; }), [true, 'row 4']);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((ed) => document.querySelector(`${ed} .tt-try`).textContent === 'Experimentar', [ED], { what: 'Portuguese' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .tt-try`).title, ED), 'Experimentar a tabela: definir as entradas, ver as saídas e a linha de onde vêm');
  await page.click(`${ED} .tt-try`); await bit(page, 'b');
  await page.waitFor((p) => document.querySelector(`${p} .try-row:last-child > b`).textContent === 'Indiferentes:', [P], { what: 'its labels' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-row > b`)].map((b) => b.textContent), P), ['Entradas:', 'Saídas:', 'Linha:', 'Indiferentes:']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await page.click(`${P} .try-close`);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
