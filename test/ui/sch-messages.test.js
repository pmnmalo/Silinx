// UI (#8599): the Schematic editor's messages are the console's, never a box over its canvas (docs/UI-GUIDELINES.md,
// Messages): a wire that would short two named nets and a net name that is not one are refused with an ERROR line of
// the console, `ERROR: <file>: <message>`, listed in its Errors tab, which comes to the front; in English and in
// Portuguese. (Before #8599 they flashed a few seconds in the editor's .se-hint box and were gone.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { schSaid } from './sch-console.js';
import { newDoc } from '../../core/schdoc.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .sch-editor';
const P = (x, y) => ({ x, y });
const inv = (id, name, x, y) => ({ id, type: 'inv', x, y, rot: 0, mirror: false, name, params: { width: 1 } });

const TEXT = {
  en: {
    short: "The wire would short net 's' and net 't': two named nets cannot be joined. Rename one of them first (the same name connects them).",
    bad: "Invalid net name 'a b'",
    reserved: "'signal' is a reserved word of VHDL: choose another name.",
  },
  pt: {
    short: "O fio poria em curto a rede 's' e a rede 't': duas redes com nome não podem ser unidas. Mude primeiro o nome de uma delas (o mesmo nome liga-as).",
    bad: "Nome de rede inválido 'a b'",
    reserved: "'signal' é uma palavra reservada de VHDL: escolha outro nome.",
  },
};

uiTest('#8599 schematic: a short and an invalid or reserved net name are ERROR lines of the console and its Errors tab, nothing over the canvas (English, Portuguese)', E, async (page) => {
  // a -> U1 -> W2 named s, its end at (220, 100); W3 named t -> U2 -> y; W4 (unnamed) free at the bottom
  const doc = newDoc('msgs', 'vhdl');
  doc.symbols.push(inv('S1', 'U1', 80, 90), inv('S2', 'U2', 80, 290));
  doc.ports.push({ id: 'P1', name: 'a', dir: 'in', width: 1, x: 60, y: 100 }, { id: 'P2', name: 'y', dir: 'out', width: 1, x: 220, y: 300 });
  doc.wires.push({ id: 'W1', points: [P(60, 100), P(80, 100)] }, { id: 'W2', points: [P(160, 100), P(220, 100)] },
    { id: 'W3', points: [P(40, 300), P(80, 300)] }, { id: 'W5', points: [P(160, 300), P(220, 300)] },
    { id: 'W4', points: [P(300, 400), P(400, 400)] });
  doc.labels.push({ id: 'L1', x: 200, y: 100, net: 's' }, { id: 'L3', x: 60, y: 300, net: 't' });
  await makeProject(env, { name: 'SchMsgPj', files: { 'xc3s250e/src/msgs.sch.json': JSON.stringify(doc) } });
  await page.openProject('SchMsgPj');
  await page.eval(() => window.SilinxApp.openSch('xc3s250e/src/msgs.sch.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} svg .sym`).length === 2, [ED], { what: 'drawn' });
  const at = (x, y) => page.eval((ed, px, py) => { const l = document.querySelector(`${ed} svg [data-kind=wire] .whit`); const p = l.ownerSVGElement.createSVGPoint(); p.x = px; p.y = py; const q = p.matrixTransform(l.getScreenCTM()); return { x: q.x, y: q.y }; }, ED, x, y);
  const getDoc = () => page.eval(() => window.Silinx.active.schEditor.getDoc());
  const doc0 = JSON.stringify(await getDoc());
  const draw = async (pts) => { await page.click(`${ED} .se-btn[data-act=wire]`); for (const [x, y] of pts) await page.click(await at(x, y)); await page.key('Escape'); };
  // the Add Net Name tool, the name typed in its box, a click on W4
  const nameW4 = async (name) => {
    await page.click(`${ED} .se-btn[data-act=net]`);
    await page.eval((ed, n) => { const i = [...document.querySelectorAll(`${ed} .se-optin`)].find((e) => e.getClientRects().length); i.value = n; i.dispatchEvent(new Event('input', { bubbles: true })); }, ED, name);
    await page.click(await at(350, 400));
    await page.key('Escape');
  };
  const errorRows = () => page.eval(() => [...document.querySelectorAll('#console-errors .diag')].map((d) => d.textContent));
  const front = () => page.eval(() => [...document.querySelectorAll('#console-body .console-page')].find((p) => !p.hidden)?.dataset.page);
  const said = await schSaid(page);
  for (const lang of ['en', 'pt']) {
    await page.eval(async (l) => (await import('/js/i18n.js')).setLanguage(l), lang);
    const T = TEXT[lang];
    // from W2's end (s) to W3's start (t): refused
    await draw([[220, 100], [240, 100], [240, 200], [20, 200], [20, 300], [40, 300]]);
    await said(T.short, 'ERROR');
    assert.equal(await front(), 'errors', `${lang}: the Errors tab in front`);
    assert.ok((await errorRows()).some((r) => r.includes(T.short)), `${lang}: the short in the Errors tab`);
    await page.click('#console-tabs .tab[data-page=console]');
    // a name that is no net name, a reserved word: refused
    await nameW4('a b');
    await said(T.bad, 'ERROR');
    assert.ok((await errorRows()).some((r) => r.includes(T.bad)), `${lang}: the invalid name in the Errors tab`);
    await nameW4('signal');
    await said(T.reserved, 'ERROR');
    assert.ok((await errorRows()).some((r) => r.includes(T.reserved)), `${lang}: the reserved name in the Errors tab`);
    assert.equal(JSON.stringify(await getDoc()), doc0, `${lang}: the schematic as it was`);
    // nothing written over the canvas
    assert.equal(await page.eval((ed) => [...document.querySelectorAll(`${ed} .se-canvas > :not(svg)`)].filter((e) => e.getClientRects().length && e.textContent.trim()).length, ED), 0, `${lang}: no message over the canvas`);
  }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
});
