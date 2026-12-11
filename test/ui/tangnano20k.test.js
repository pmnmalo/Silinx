// UI (#6641): the Sipeed Tang Nano 20K. New Project's board list has it (its device, the GW2AR-18C, locked with it); the Board
// Emulator draws it as the real board (its PCB's parts where they are: the USB-C on the left, S2 over S1 beside it, the
// GW2AR-18, LED0..LED5 in a row under it, the HDMI on the right; J5's breadboard with LD0..LD7 and SW0..SW6 over their pins,
// J6's with SW7, BTN2, BTN3 under theirs and the display), runs a design on it (S1, S2 and its LED0, LED1), in English and in
// Portuguese; the Circuit editor places it, its pins on its drawing's pads; Part info in both languages. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { newCircuit } from '../../core/circuit.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { openBoardEmulator } from './board-emulator.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
const boardSelect = "[...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Evaluation Development Board:').nextElementSibling";

const TN = `library ieee; use ieee.std_logic_1164.all;
entity tn is
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0); led_n : out std_logic_vector(1 downto 0);
        seg : out std_logic_vector(6 downto 0); dp : out std_logic; an : out std_logic_vector(3 downto 0));
end tn;
architecture rtl of tn is
begin
  led <= sw;
  led_n <= not btn(1 downto 0);
  seg <= "1000000";   -- 0
  dp <= '1';
  an <= "1110";
end rtl;
`;

uiTest('#6641 New Project: the Tang Nano 20K in the board list, its device the GW2AR-18C, made with no warning', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.click('.dlg-overlay .kind-card[data-start=single] input');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
  const listed = await page.eval((sel) => [...eval(sel).options].map((o) => [o.value, o.textContent]).filter(([v]) => /^tangnano/.test(v)), boardSelect);
  assert.deepEqual(listed, [['tangnano9k', 'Sipeed Tang Nano 9K'], ['tangnano9k-vga', 'Sipeed Tang Nano 9K + VGA'], ['tangnano20k', 'Sipeed Tang Nano 20K'], ['tangnano4k', 'Sipeed Tang Nano 4K'], ['tangnano4k-vga', 'Sipeed Tang Nano 4K + VGA'], ['tangnano1k', 'Sipeed Tang Nano 1K'], ['tangnano1k-vga', 'Sipeed Tang Nano 1K + VGA']]);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Tn20New');
  await page.eval((sel) => { const s = eval(sel); s.value = 'tangnano20k'; s.dispatchEvent(new Event('change', { bubbles: true })); }, boardSelect);
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Board: {8}Sipeed Tang Nano 20K\n/);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Tn20New', [], { what: 'the project' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['tangnano20k', { family: 'gowin', part: 'gw2ar-18c', package: 'qn88', speed: '-8' }]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
});

uiTest('#6641 the Board Emulator: the Tang Nano 20K drawn as the real board, its breadboards on J5 and J6; a design on it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuTn20', board: 'tangnano20k', device: resolveBoard('tangnano20k').device, files: { 'src/tn.vhd': TN }, top: 'tn' });
  await page.openProject('EmuTn20');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/tn.vhd'));
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
  const g = await page.eval(() => {
    const pcb = document.querySelector('.emu-pcb'), r0 = pcb.getBoundingClientRect(), k = pcb.offsetWidth / r0.width;
    const out = { W: pcb.offsetWidth, H: pcb.offsetHeight };
    for (const el of pcb.querySelectorAll('[data-part]')) { const r = el.firstElementChild.getBoundingClientRect(); out[el.dataset.part] = { x: (r.x + r.width / 2 - r0.x) * k, y: (r.y + r.height / 2 - r0.y) * k }; }
    return out;
  });
  await page.screenshot(`${env.shotDir}/tangnano20k-emulator.png`);
  const T = 190, BH = 340;
  assert.deepEqual([g.W, g.H], [806, T + BH + 230]);
  assert.deepEqual(await page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn', 'svg[viewBox="0 0 44 64"]'].map((s) => document.querySelectorAll(`.emu-pcb ${s}`).length)), [10, 8, 4, 4]);
  const ltr = (names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
  // the power switch by the USB-C; S2 over S1 left of it; LED0, LED1 in a row under the FPGA
  assert.ok(g.power.x < 130 && g.power.y > T && g.power.y < T + BH, JSON.stringify(g.power));
  assert.ok(g.btn0.x < 80 && Math.abs(g.btn0.x - g.btn1.x) < 1 && g.btn1.y < g.power.y && g.btn0.y > g.power.y);
  assert.ok(ltr(['led_n0', 'led_n1']) && Math.abs(g.led_n0.y - g.led_n1.y) < 1 && g.led_n0.y > T + 250 && g.led_n0.y < T + BH);
  // J5's breadboard over the board: LD0..LD7 left to right, then SW0..SW6; J6's under it: SW7, BTN2, BTN3, the display AN3..AN0
  const leds = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => `led${k}`), sws = [0, 1, 2, 3, 4, 5, 6].map((k) => `sw${k}`);
  assert.ok(ltr([...leds, ...sws]) && [...leds, ...sws].every((n) => g[n].y < T), JSON.stringify([g.led0, g.sw0]));
  assert.ok(ltr(['sw7', 'btn2', 'btn3', 'an3', 'an2', 'an1', 'an0']) && ['sw7', 'btn2', 'btn3', 'an0'].every((n) => g[n].y > T + BH));
  const art = await page.eval(() => [...document.querySelectorAll('.emu-pcb-art text')].map((t) => t.textContent));
  for (const t of ['TANG NANO', '[20K]', 'GW2AR-LV18', 'USB-C', 'HDMI', 'S1', 'S2', 'J5', 'J6', 'LED5', 'WS2812', 'UPDATE', 'LCD', 'BREADBOARD', 'CA(73)', 'DP(25)']) assert.ok(art.includes(t), t);
  assert.deepEqual(art.filter((t) => /sipeed/i.test(t)), []);
  // the design: LD0 follows SW0; S1 held lights LED0 (led_n<0>, active low; the LEDs' numbers led's then led_n's)
  const settled = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.active.view.outputs.leds.map((v) => Math.round(v))) === w, [JSON.stringify(want)], { what: `LEDs ${want}` });
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="sw0"] .emu-sw');
  await page.click('[data-part="btn0"] .emu-btn', { modifiers: 8 });
  await settled([1, 0, 0, 0, 0, 0, 0, 0, 1, 0]);
  // in Portuguese: its controls' tips translated, its silkscreen as on the board
  await page.eval(TEXTS);
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await page.eval(() => [...document.querySelectorAll('.emu-pcb .tn20-silk')].map((e) => e.textContent));
  assert.deepEqual(silk, ['LD7', 'LD6', 'LD5', 'LD4', 'LD3', 'LD2', 'LD1', 'LD0', 'SW7', 'SW6', 'SW5', 'SW4', 'SW3', 'SW2', 'SW1', 'SW0', 'BTN3', 'BTN2', 'AN3', 'AN2', 'AN1', 'AN0']);
  await setLang(page, 'pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/]), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-pcb .tn20-silk')].map((e) => e.textContent)), silk);
  await setLang(page, 'en');
  noWarnings(page);
});

const ED = '.doc:not([hidden]) .circuit-editor';
const at = (page, x, y) => page.eval((ed, gx, gy) => {
  const m = document.querySelector(`${ed} .circ-world`).getScreenCTM();
  return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f };
}, ED, x, y);

uiTest('#6641 Circuit editor: the Tang Nano 20K drawn as the Board Emulator draws it, every pin on a pad; Part info; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircTn20', top: '', files: { 'bench.circ.json': JSON.stringify(newCircuit('tn'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircTn20');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const lib = `${ED} .circ-lib-part[data-part="fpga-tangnano20k"]`;
  await page.waitFor((s) => document.querySelector(s), [lib], { what: 'the Boards' });
  assert.equal(await page.eval((s) => document.querySelector(s).title, lib), 'Sipeed Tang Nano 20K: click it, then the drawing (Esc: done)');
  await page.eval((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), lib);
  await page.click(lib);
  await page.click(await at(page, 2, 2));
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'fpga-tangnano20k'), [], { what: 'the Tang Nano 20K placed' });
  await page.key('Escape');
  // (its bench saved and the project read again with it, its drawing redrawn, before it is clicked, as the 1K's and 4K's, #8025)
  await page.waitFor(() => !window.SilinxApp.findDoc?.('circ:bench.circ.json')?.dirty && window.Silinx.project?.onBench?.some((d) => d.id === 'F1'), [], { what: 'the bench saved, its device read' });
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1] .circ-board-art`), [ED], { what: 'its drawing' });
  assert.ok(await page.eval((ed) => [...document.querySelectorAll(`${ed} [data-id=F1] .circ-board-art text`)].some((t) => t.textContent === '[20K]'), ED));
  const unmatched = await page.eval((ed) => {
    const g = document.querySelector(`${ed} [data-id=F1]`);
    const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
    const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
    const pads = [...g.querySelectorAll('.circ-board-art circle')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
    return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
  }, ED);
  assert.deepEqual(unmatched, []);
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/tangnano20k-circuit.png`);
  const bodyAt = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-body`).getBoundingClientRect(); return { x: r.left + r.width * 0.45, y: r.top + r.height / 2 }; }, ED);
  await page.click(bodyAt);
  await page.waitFor((ed) => /^Its J5's and J6's pins/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'F1 selected, its note' });
  const info = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent,
    ...[...document.querySelectorAll(`${ed} .circ-selection .circ-info-pins tr`)].slice(0, 3).map((r) => [...r.cells].map((c) => c.textContent).join(' '))], ED);
  assert.deepEqual(await info(), ["Its J5's and J6's pins (J5_1…J5_20, J6_1…J6_20, each its FPGA's pin; J6_6, J6_7 and J6_15…J6_18 its LED0…LED5's): its 5V, 3V3 and GND power the breadboard; its other pins are its design's, in a System (alone, they drive nothing).",
    '1 5V supply +5 V', '2 GND supply GND', "3 J5_3 the board's pin"]);
  await setLang(page, 'pt');
  await page.waitFor((ed) => /^Os pinos dos seus J5/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Os pinos dos seus J5 e J6 (J5_1…J5_20, J6_1…J6_20, cada um com o pino da FPGA; J6_6, J6_7 e J6_15…J6_18 os dos seus LED0…LED5): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto, num Sistema (sozinha, não conduzem nada).',
    '1 5V alimentação +5 V', '2 GND alimentação GND', '3 J5_3 pino da placa']);
  await setLang(page, 'en');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
