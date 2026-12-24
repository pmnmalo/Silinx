// UI (#6645): the ESP32-C3-DevKitM-1 and the ESP32-S3-DevKitC-1. In the Circuit editor, each drawn as the System
// Emulator draws it (web/js/emulator-esp32-devkit.js: its name, its module's marking, its RGB LED's silkscreen), each pin
// of its part on a pad of its drawing, its Check's warning, its Part info in English and in Portuguese; New Project's
// ESP32 type offering the three ESP32 boards (the DevKitC's examples not on the C3's, its own), an ESP32-C3-DevKitM-1's Board
// project made in Portuguese, its console's line, its node's row. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { partsView } from './bench-view.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const CIRC = { ...newCircuit('boards'), parts: [{ id: 'E1', type: 'esp32-c3-devkitm', x: 0, y: 0 }, { id: 'E2', type: 'esp32-s3-devkitc', x: 0, y: 16 }], wires: [] };
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// each pin of a board's part with no pad of its drawing under it (a pad smaller than a pitch, its middle within a pixel)
const unmatched = (page, id) => page.eval((ed, pid) => {
  const g = document.querySelector(`${ed} [data-id=${pid}]`);
  const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
  const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
  const pads = [...g.querySelectorAll('.circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
  return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
}, ED, id);
// a board's drawing's texts: its name, its module's marking, its RGB LED's
const texts = (page, id) => page.eval((ed, pid) => [...document.querySelectorAll(`${ed} [data-id=${pid}] .circ-board-art text`)].map((t) => t.textContent)
  .filter((t) => /DevKit|MINI|WROOM|RGB/.test(t)), ED, id);
const INFO = {
  en: "Its two headers' pins, J1 and J3, 0.9 inch apart (it straddles a breadboard's channel), the board's GPIOs (GPIO0…GPIO10, GPIO20, GPIO21; GPIO20 and GPIO21 its UART0's RX and TX; GPIO18 and GPIO19 its USB's, and RST, not simulated): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).",
  pt: 'Os pinos dos seus dois conectores, J1 e J3, a 0,9 polegadas um do outro (atravessa o canal de uma placa de ensaio), os GPIO da placa (GPIO0…GPIO10, GPIO20, GPIO21; GPIO20 e GPIO21 o RX e o TX da sua UART0; GPIO18 e GPIO19 os da sua USB, e o RST, não simulados): os seus 5V, 3V3 e GND alimentam a placa de ensaio, as suas E/S a 3,3 V; os seus outros pinos são os do seu programa MicroPython quando a bancada é experimentada (Experimentar).',
};

uiTest('#6645 Circuit editor: the ESP32-C3\'s and ESP32-S3\'s DevKits drawn, their pins on their pads; Check; Part info in English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EspC3S3', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('EspC3S3');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await partsView(page);   // (several boards: a multi-device project's bench, format 6, #7925)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 2, [ED], { what: 'the boards drawn' });
  await page.click(`${ED} [data-act=fit]`).catch(() => page.eval(() => window.Silinx.active.circuitEditor.fit()));
  await page.screenshot(`${env.shotDir}/esp32-c3-s3.png`);
  assert.deepEqual(await texts(page, 'E1'), ['ESP32-C3-MINI-1', 'RGB@IO8', 'ESP32-C3-DevKitM-1']);
  assert.deepEqual(await texts(page, 'E2'), ['ESP32-S3-WROOM-1', 'RGB@IO38', 'ESP32-S3-DevKitC-1']);
  for (const id of ['E1', 'E2']) assert.deepEqual(await unmatched(page, id), [], `${id}: its pins on its drawing's`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => /E2 \(ESP32-S3-DevKitC-1\) joins nothing/.test(window.__console()), [], { what: 'the Check' });
  assert.deepEqual((await warnings(page)).filter((l) => /joins nothing/.test(l)), ['WARNING: E1 (ESP32-C3-DevKitM-1) joins nothing', 'WARNING: E2 (ESP32-S3-DevKitC-1) joins nothing']);
  // (the C3's Part info: selected by a click on its drawing)
  const at = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=E1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }; }, ED);
  await page.click(at);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'E1 selected' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent, ED);
  assert.equal(await note(), INFO.en);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await page.waitFor((ed) => /^Os pinos/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
    assert.equal(await note(), INFO.pt);
    // (the silkscreen is data: as it is)
    assert.deepEqual(await texts(page, 'E1'), ['ESP32-C3-MINI-1', 'RGB@IO8', 'ESP32-C3-DevKitM-1']);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual((await warnings(page)).filter((l) => !/joins nothing/.test(l)), []);
});

uiTest('#6645 New Project in Portuguese: the ESP32 type\'s three boards, the DevKitC\'s examples not on the C3\'s, its own; an ESP32-C3-DevKitM-1\'s single device project, its line, its node\'s row', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…').catch(() => page.menu('Ficheiro', 'New Project…'));
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
    await page.fill('.dlg-overlay .board-type', 'esp32');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto', [], { what: 'Criar Novo Projeto' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'EspC3Pt');
    const offered = await page.eval(() => [...[...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Placa de Desenvolvimento:').nextElementSibling.options].filter((o) => !o.hidden).map((o) => [o.value, o.textContent]));
    assert.deepEqual(offered.map(([v]) => v), ['esp32-devkitc', 'esp32-c3-devkitm', 'esp32-s3-devkitc', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1']);
    const index = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Placa de Desenvolvimento:').nextElementSibling));
    // (the ESP32 DevKitC's examples offered on it, the C3's own on the C3's: each bench wired to its board's pins)
    const examples = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay option')].filter((o) => /-esp32$/.test(o.value) && o.value !== 'nano-esp32' && !o.hidden).map((o) => o.value));
    assert.deepEqual(await examples(), ['blinky-esp32', 'traffic-esp32', 'stopwatch-esp32', 'clock-esp32', 'lock-esp32', 'uart-esp32']);
    await page.fill('.dlg-overlay .wiz-main select', 'esp32-c3-devkitm', { index });
    assert.deepEqual(await examples(), []);
    const own = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay option')].filter((o) => /-esp32c3$/.test(o.value) && o.value !== 'xiao-esp32c3' && !o.hidden).map((o) => o.value));
    assert.deepEqual(await own(), ['blinky-esp32c3', 'traffic-esp32c3', 'stopwatch-esp32c3', 'clock-esp32c3', 'lock-esp32c3', 'uart-esp32c3']);
    await page.dialogButton('Seguinte >');
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'EspC3Pt' && [...document.querySelectorAll('#hier .row .lbl')].some((e) => e.textContent === 'esp32c3'), [], { what: 'EspC3Pt open' });
    await page.waitFor(() => /Projeto de dispositivo único 'EspC3Pt' criado para a ESP32-C3-DevKitM-1: o seu firmware esp32c3\/main\.py, que faz piscar o seu LED\./.test(window.__console()), [], { what: 'its line' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await warnings(page), []);
});
