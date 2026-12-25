// UI: the Tang Primer Docks as the Circuit editor's parts (#6902): the 20K's and the 25K's, and their + VGA boards, each
// placed from the library, drawn as the Board Emulator draws it, every pin of the part on a pad of its drawing (its Pmods'
// and the 25K's header J3 on the 0.1 inch grid); a + VGA board's VGA board over its two headers' pins, its connector and
// name once; the part's info in English and in Portuguese; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { reopened } from './bench-view.js';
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
  await makeProject(env, { name, top: '', files: { 'bench.circ.json': JSON.stringify(newCircuit('dock'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const lib = `${ED} .circ-lib-part[data-part="${type}"]`;
  await page.waitFor((s) => document.querySelector(s), [lib], { what: 'the Boards' });
  assert.equal(await page.eval((s) => document.querySelector(s).title, lib), `${title}: click it, then the drawing (Esc: done)`);
  await page.eval((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), lib);
  await page.click(lib);
  await reopened(page, async () => page.click(await at(page, 20, 20)));
  await page.waitFor((t) => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === t), [type], { what: `${type} placed` });
  await page.key('Escape');
  assert.deepEqual((await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts)).filter((p) => p.type === type), [{ id: 'F1', type, x: 20, y: 20, label: type.slice(5).replace(/-/g, '_'), constraints: `${type.slice(5).replace(/-/g, '_')}/constraints/top.cst`, lang: 'vhdl', ...(type.startsWith('fpga-tangprimer20k') ? { pinout: 2 } : {}) }]);   // (a device placed takes its kind's language, #7192; the 20K's Pmods moved, its places marked, #10727)
  // (the circuit's first device: a single device, its settings on its part, its folder its label's, format 6, #7925)
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1] .circ-board-art`), [ED], { what: 'its drawing' });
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

// each part: its library tip, its pins' count, words of its drawing, its VGA boards' count; its info's start in English and Portuguese
const DOCKS = [
  ['fpga-tangprimer20k', 'Sipeed Tang Primer 20K', 48, ['GW2A-LV18', 'DISPLAY', 'GPIO', 'S0', 'LED0'], 0, /^Its Dock's four Pmods \(PMOD0_1…PMOD3_12/, /^Os quatro Pmods da sua Dock/],
  ['fpga-tangprimer20k-vga', 'Sipeed Tang Primer 20K + VGA', 32, ['GW2A-LV18', 'DISPLAY'], 2, /^Its VGA board over Pmod 2's pins 7…10 and Pmod 3/, /^A sua placa VGA sobre os pinos 7…10 do Pmod 2/],
  ['fpga-tangprimer25k', 'Sipeed Tang Primer 25K', 74, ['GW5A-LV25', 'READY', 'DONE', 'S1', '39', '40'], 0, /^Its Dock's 40-pin header J3 \(J3_1…J3_40/, /^O conector de 40 pinos J3 da sua Dock/],
  ['fpga-tangprimer25k-vga', 'Sipeed Tang Primer 25K + VGA', 64, ['GW5A-LV25', 'READY'], 2, /^Its VGA board over J6's pins 7…10 and J3's 1…6/, /^A sua placa VGA sobre os pinos 7…10 do J6/],
];
for (const [type, title, pins, words, vgas, en, pt] of DOCKS) {
  uiTest(`#6902 Circuit editor: the ${title}, drawn as the Board Emulator draws it, every pin on a pad${vgas ? ', its VGA board over both headers' : ''}; Part info; Portuguese`, E, async (page) => {
    await placed(page, type, title, `Bench-${type}`);
    assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} [data-id=F1] .circ-pin:not(.circ-io-pin)`).length, ED), pins);
    const t = await texts(page);
    assert.deepEqual(words.filter((w) => !t.includes(w)), []);
    assert.deepEqual(await offPads(page), []);
    // (a + VGA board's: a board over each of its two headers' pins, its DB-15 and name on one)
    assert.deepEqual(await page.eval((ed) => { const g = document.querySelector(`${ed} [data-id=F1]`);
      return [g.querySelectorAll('.circ-vga-board').length, [...g.querySelectorAll('.circ-vga-name')].map((x) => x.textContent), g.querySelectorAll('.circ-vga-db15').length]; }, ED),
    vgas ? [2, ['VGA'], 1] : [0, [], 0]);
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
