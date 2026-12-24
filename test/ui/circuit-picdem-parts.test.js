// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#5506): a PICDEM 2 Plus's project, its .hex given: the red board on the bench with its own parts
// (web/js/circuit-draw-picdem.js), its LEDs D5 to D2, S1 to S3 and R16; Try it lights D3, D4 and D5 and says its buzzer's
// 1 kHz; S2 pressed on the drawing puts D4 out, S1 the reset; R16's − past the half puts D5 out, the TC74's + a degree more;
// stopped, its LEDs dark and its inputs gone. A PICDEM 4's the same (#10068): D8 and D10 lit, S3 held, a potentiometer turned. In Portuguese its tips are too. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { picdemHex, picdem4Hex } from '../pic24-pic16-lib.mjs';
import { processorProject } from '../../core/processor-board.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const ART = `${ED} .circ-board-art`;
const lit = (page) => page.eval((a) => [...document.querySelectorAll(`${a} .circ-bd-led.circ-bd-on`)].map((e) => e.dataset.part).sort(), ART);
const untilLit = (page, want, what) => page.waitFor((a, w) => [...document.querySelectorAll(`${a} .circ-bd-led.circ-bd-on`)].filter((e) => Number(e.getAttribute('fill-opacity')) > 0.9).map((e) => e.dataset.part).sort().join() === w, [ART, want], { what, timeout: 60000 });
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text);

async function openBench(page, name) {
  // (its bench as New Project makes it, the .hex given)
  const [bench, main] = processorProject({ name }, 'picdem2plus').writes, doc = JSON.parse(bench.text);
  doc.parts.find((p) => p.type === 'picdem2plus').firmware = 'pic16/a.hex';
  await makeProject(env, { name, start: 'single', files: { [bench.path]: `${JSON.stringify(doc, null, 2)}\n`, [main.path]: main.text, 'pic16/a.hex': picdemHex() } });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  await page.waitFor((a) => document.querySelectorAll(`${a} .circ-bd-led`).length === 4, [ART], { what: 'its LEDs drawn' });
}
const press = (page, sel, up = true, times = 1) => page.eval((ed, s, u, n) => { for (let i = 0; i < n; i++) {
  const b = document.querySelector(`${ed} ${s}`), r = b.getBoundingClientRect();
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0 }));
  if (u) document.querySelector(`${ed} svg.circ-canvas`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
} }, ED, sel, up, times);
const letGo = (page) => page.eval((ed) => { document.querySelector(`${ed} svg.circ-canvas`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }, ED);

uiTest('#5506 the PICDEM 2 Plus on the bench: its parts drawn; Try it shows its LEDs and its buzzer, S2 held, R16 and the temperature set on the drawing; stopped, dark', E, async (page) => {
  await openBench(page, 'Picdem');
  assert.deepEqual(await page.eval((a) => [document.querySelectorAll(`${a} .circ-bd-btn`).length, !!document.querySelector(`${a} .circ-p2p-arrow`), document.querySelectorAll(`${a} [data-input]`).length], ART), [3, true, 0]);
  assert.deepEqual(await lit(page), []);
  await page.click(`${ED} .circ-sim-btn`);
  await untilLit(page, 'D3,D4,D5', 'D3, D4 and D5 lit');
  await page.waitFor((a) => [...document.querySelectorAll(`${a} .circ-exp-val`)].some((t) => t.textContent === '1000 Hz'), [ART], { what: 'its buzzer\'s 1 kHz', timeout: 30000 });
  await press(page, '[data-input="bd-btn"][data-res="S2"]', false);
  await untilLit(page, 'D3,D5', 'D4 out while S2 is held');
  await letGo(page);
  await untilLit(page, 'D3,D4,D5', 'D4 lit again');
  await press(page, '[data-input="bd-nudge"][data-res="R16"][data-lever="-1"]');
  await press(page, '[data-input="bd-nudge"][data-res="TC74"][data-lever="1"]');
  await untilLit(page, 'D3,D4', 'D5 out, R16 under its half');
  await page.waitFor((a) => { const t = [...document.querySelectorAll(`${a} .circ-exp-val`)].map((x) => x.textContent); return t.includes('45 %') && t.includes('26 °C'); }, [ART], { what: 'R16 and the temperature set', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual([await lit(page), await page.eval((a) => document.querySelectorAll(`${a} [data-input]`).length, ART)], [[], 0]);
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

uiTest('#5506 its C built, a .hex given or not (#10325); nothing suggests that Silinx programs it: Program disabled with its reason; New Project\'s summary', E, async (page) => {
  const got = await page.eval(async () => {
    const { canBuild, unprogrammed, programRow } = await import('/js/bench-implement-tree.js'), { processorSummary } = await import('/js/processor-new.js');
    const n = { id: 'pic16', kind: 'mcu', board: 'picdem2plus', lang: 'c' }, given = { state: 'given', programmer: 'ipe', image: 'pic16/a.hex' }, row = programRow('pic16', 'x', unprogrammed(n, given));
    return { build: [n, { ...n, firmware: 'pic16/a.hex' }, { ...n, board: 'explorer-1632' }].map(canBuild), tips: [unprogrammed(n, undefined), row.title], row: [row.disabled, 'run' in row], summary: processorSummary('p', 'picdem2plus', null).split('\n').at(-1) };
  });
  const by = 'MPLAB IPE, a PICkit on the board\'s ICD connector';
  assert.deepEqual(got, { build: [true, true, true], tips: [`pic16: Silinx does not program its board: use ${by}`, `pic16: Silinx does not program its board: load pic16/a.hex with ${by}`],
    row: [true, false], summary: '  Starter:      pic16/main.c (its Build makes pic16/build/pic16.hex)' });
  assert.deepEqual(warnings(page), []);
}, { timeout: 120000 });

uiTest('#5506 the PICDEM 2 Plus\'s tips in Portuguese', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page, 'PicdemPt');
  const said = await page.eval((a) => [...document.querySelectorAll(`${a} title`)].map((t) => t.textContent), ART);
  assert.ok(said.some((t) => /^Botão S1/.test(t)) && said.some((t) => /^Potenciómetro R16/.test(t)), said.join(' | '));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(warnings(page), []);
}, { timeout: 240000 });

uiTest('#10068 the PICDEM 4 on the bench: its parts drawn; Try it lights D8 and D10, S3 held puts D8 out, R12 turned up lights D12; stopped, dark; its tips in Portuguese', E, async (page) => {
  const [bench, main] = processorProject({ name: 'Picdem4' }, 'picdem4').writes, doc = JSON.parse(bench.text);
  doc.parts.find((p) => p.type === 'picdem4').firmware = 'picdem4/a.hex';
  await makeProject(env, { name: 'Picdem4', start: 'single', files: { [bench.path]: `${JSON.stringify(doc, null, 2)}\n`, [main.path]: main.text, 'picdem4/a.hex': picdem4Hex() } });
  await page.openProject('Picdem4');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((a) => document.querySelectorAll(`${a} .circ-bd-led`).length === 8, [ART], { what: 'its LEDs drawn' });
  assert.deepEqual(await page.eval((a) => [document.querySelectorAll(`${a} .circ-bd-btn`).length, document.querySelectorAll(`${a} .circ-p2p-arrow`).length, document.querySelectorAll(`${a} [data-input]`).length], ART), [3, 4, 0]);
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((a) => document.querySelectorAll(`${a} [data-input="bd-nudge"]`).length === 8, [ART], { what: 'its potentiometers\' − and +' });
  await untilLit(page, 'D10,D8', 'D8 and D10 lit');
  const turned = (want) => page.waitFor((a, w) => [...document.querySelectorAll(`${a} .circ-p4d-val`)].map((e) => e.textContent).sort().join() === w, [ART, want], { what: `its potentiometers at ${want}` });
  // (R12 and R15 half way, as R33 and R34: turned down first, once it runs, their comparators at 0)
  await press(page, '[data-input="bd-nudge"][data-res="R12"][data-lever="-1"]');
  await press(page, '[data-input="bd-nudge"][data-res="R15"][data-lever="-1"]');
  await turned('45 %,45 %,50 %,50 %');
  await press(page, '[data-input="bd-btn"][data-res="S3"]', false);
  await untilLit(page, 'D10', 'D8 out while S3 is held');
  await letGo(page);
  // (two clicks at once, before the run's next state: both count, #10746)
  await press(page, '[data-input="bd-nudge"][data-res="R12"][data-lever="1"]', true, 2);
  await turned('45 %,50 %,50 %,55 %');
  await untilLit(page, 'D10,D12,D8', 'D12 lit, R12 above R33');
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual([await lit(page), await page.eval((a) => document.querySelectorAll(`${a} [data-input]`).length, ART)], [[], 0]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  const said = await page.eval((a) => [...document.querySelectorAll(`${a} title`)].map((t) => t.textContent), ART);
  for (const re of [/^Botão S2 \(MCLR/, /^Potenciómetro R33 \(RA0\)/, /^LCD 16x2: ainda não simulado/]) assert.ok(said.some((t) => re.test(t)), said.join(' | '));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

uiTest('#10068 the PICDEM 4\'s chip chosen in its Properties: the PIC16F88 on the drawing and in the document, then the board\'s own, not written; none to choose on a PICDEM 2 Plus; Portuguese', E, async (page) => {
  const SIDE = `${ED} .circ-selection`, CHIP = `${SIDE} .circ-node-in[data-prop=mcu]`;
  const open = async (name, board) => {
    const [bench, main] = processorProject({ name }, board).writes;
    await makeProject(env, { name, start: 'single', files: { [bench.path]: bench.text, [main.path]: main.text } });
    await page.openProject(name);
    await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
    await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'PD1' }));
    await page.waitFor((s) => !!document.querySelector(`${s} .circ-node-in[data-prop=firmware]`), [SIDE], { what: 'its properties' });
  };
  const written = () => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'PD1').mcu ?? null);
  const choose = async (chip) => {
    await page.eval((c, v) => { const el = document.querySelector(c); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, CHIP, chip);
    await page.waitFor((a, v) => [...document.querySelectorAll(`${a} text`)].some((t) => t.textContent === v), [ART, chip], { what: `${chip} drawn` });
  };
  await open('Picdem4Chip', 'picdem4');
  const field = () => page.eval((c) => { const el = document.querySelector(c); return [el.closest('.asm-field').querySelector('span').textContent, el.value, [...el.options].map((o) => o.textContent), el.title]; }, CHIP);
  const CHIPS = ['PIC16F628A', 'PIC16F627A', 'PIC16F648A', 'PIC16F88', 'PIC16F819', 'PIC16F818', 'PIC12F675', 'PIC12F629', 'PIC16F676', 'PIC16F630', 'PIC16F684'];
  assert.deepEqual([await field(), await written()], [['Chip', 'PIC16F628A', CHIPS, 'The chip in the board\'s socket: its program is built for it'], null]);
  await choose('PIC16F88');
  assert.deepEqual([(await field())[1], await written()], ['PIC16F88', 'PIC16F88']);
  // (Undo gives the board's own back, Redo the one chosen)
  for (const [way, chip, doc] of [['undo', 'PIC16F628A', null], ['redo', 'PIC16F88', 'PIC16F88']]) {
    await page.eval((w) => window.Silinx.active.circuitEditor[w](), way);
    await page.waitFor((a, v) => [...document.querySelectorAll(`${a} text`)].some((t) => t.textContent === v), [ART, chip], { what: `${chip} drawn after ${way}` });
    assert.equal(await written(), doc);
  }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((c) => /socket da placa/.test(document.querySelector(c)?.title), [CHIP], { what: 'Portuguese' });
  assert.deepEqual(await field(), ['Circuito integrado', 'PIC16F88', CHIPS, 'O chip no socket da placa: o seu programa é construído para ele']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await choose('PIC16F628A');
  assert.equal(await written(), null);
  await open('Picdem2Chip', 'picdem2plus');
  assert.equal(await page.eval((c) => document.querySelectorAll(c).length, CHIP), 0);
  assert.deepEqual(warnings(page), []);
}, { timeout: 180000 });
