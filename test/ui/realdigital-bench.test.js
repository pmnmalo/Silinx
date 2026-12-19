// UI: RealDigital's Boolean Board and Urbana as the Circuit editor's parts (#6883): each placed from the library, drawn as the
// Board Emulator draws it, every pin of the part on a pad of its drawing (its Pmod+ headers' on the 0.1 inch grid); the
// part's info in English and in Portuguese; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ED = '.doc:not([hidden]) .circuit-editor';
const at = (page, x, y) => page.eval((ed, gx, gy) => {
  const m = document.querySelector(`${ed} .circ-world`).getScreenCTM();
  return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f };
}, ED, x, y);

/** The part `type` (its library tip `title`'s) placed at 20, 20 (under the bench's breadboard) in a new project's bench, its drawing loaded and fitted. */
async function placed(page, type, title, name) {
  await makeProject(env, { name, top: '', files: { 'bench.circ.json': JSON.stringify(newCircuit('rd'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const lib = `${ED} .circ-lib-part[data-part="${type}"]`;
  await page.waitFor((s) => document.querySelector(s), [lib], { what: 'the Boards' });
  assert.equal(await page.eval((s) => document.querySelector(s).title, lib), `${title}: click it, then the drawing (Esc: done)`);
  await page.eval((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), lib);
  await page.click(lib);
  await page.click(await at(page, 20, 20));
  await page.waitFor((t) => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === t), [type], { what: `${type} placed` });
  await page.key('Escape');
  // (named at once by its board's folder, its node's label, #7998)
  await page.waitFor((t) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type === t)?.label, [type], { what: 'its label' });
  assert.deepEqual((await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts)).filter((p) => p.type === type), [{ id: 'F1', type, x: 20, y: 20, label: type.replace(/^fpga-/, '').replace(/-/g, '_'), lang: 'vhdl' }]);   // (a device placed takes its kind's language, #7192)
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1] .circ-board-art`), [ED], { what: 'its drawing' });
  // (the bench saved with its device: its folder and constraints file made, the bench opened again as it ends, a selection made
  // before it lost, web/js/bench-shape-ui.js; its command waited for, #5230)
  await page.waitConsole(/: on its bench now: /);
  await page.waitFor(() => !window.Silinx.actions, [], { what: 'the device placed' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
}
// the part's pins not on a pad of its drawing (a pad: a small circle or square of it, under the pin's middle)
const offPads = (page) => page.eval((ed) => {
  const g = document.querySelector(`${ed} [data-id=F1]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
  const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin:not(.circ-io-pin)')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED);
const texts = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=F1] .circ-board-art text`)].map((t) => t.textContent), ED);
const noWarnings = async (page) => assert.deepEqual((await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).filter((l) => /^(ERROR|WARNING)/.test(l)), []);

// each part: its library tip, its pins' count, words of its drawing; its info's start in English and Portuguese
const BOARDS = [
  ['fpga-boolean', 'RealDigital Boolean Board', 48, ['Boolean', 'PMODA', 'PMODB', 'PMODC', 'PMODD', 'SW16', '3V3', 'GND'], /^Its Pmod\+ headers' Pmods JA, JB \(its left edge\)/, /^Os Pmods JA, JB \(no seu lado esquerdo\)/],
  ['fpga-urbana', 'RealDigital Urbana', 30, ['Urbana', 'PMODA', 'PMODB', 'JSTICK', '3V3', 'GND'], /^Its Pmod\+ header's Pmods JA and JB \(JA1…JB12/, /^Os Pmods JA e JB do seu conector Pmod\+/],
];
for (const [type, title, pins, words, en, pt] of BOARDS) {
  uiTest(`#6883 Circuit editor: the ${title}, drawn as the Board Emulator draws it, every pin on a pad; Part info; Portuguese`, E, async (page) => {
    await placed(page, type, title, `Bench-${type}`);
    assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} [data-id=F1] .circ-pin:not(.circ-io-pin)`).length, ED), pins);
    const t = await texts(page);
    assert.deepEqual(words.filter((w) => !t.includes(w)), []);
    assert.deepEqual(await offPads(page), []);
    await page.screenshot(`${env.shotDir}/${type}-circuit.png`);
    // its Part info, in English and in Portuguese
    const bodyAt = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-body`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 }; }, ED);
    await page.click(bodyAt);
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'F1 selected' });
    const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED);
    assert.match(await note(), en);
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    await page.waitFor((ed, s) => new RegExp(s).test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED, pt.source], { what: 'Portuguese' });
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    await noWarnings(page);
  });
}
