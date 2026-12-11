// UI (#6638): the UPduino v3. New Project's board list has it (its device, an iCE40UP5K-SG48, locked with it); the Board
// Emulator draws it as the real board (its PCB's parts where they are, its RGB LED, J2's breadboard with LD0..LD7 over their
// pins, J3's with SW0..SW7 and BTN0..BTN3 under theirs), runs a design on it (the RGB LED active low), in English and in
// Portuguese; the Circuit editor places it across a breadboard's channel (a DIP-48, 0.7 inch), its pins on its drawing's,
// its 5V and GND powering the rails; Part info in both languages. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { reopened } from './bench-view.js';
import { resolveBoard } from '../../server/devices.js';
import { newCircuit } from '../../core/circuit.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { openBoardEmulator } from './board-emulator.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// (a model's UPduinos as placed)
const upduinos = (parts) => parts.filter((p) => p.type === 'fpga-upduino');
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);

const UP = `library ieee; use ieee.std_logic_1164.all;
entity up is
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0); rgb_n : out std_logic_vector(2 downto 0));
end up;
architecture rtl of up is
begin
  led <= sw;
  rgb_n <= not btn(2 downto 0);
end rtl;
`;

uiTest('#6638 New Project: the UPduino v3 in the board list, its device the iCE40UP5K-SG48, made with no warning', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.click('.dlg-overlay .kind-card[data-start=single] input');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
  const board = () => page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Evaluation Development Board:').nextElementSibling);
  const listed = await page.eval(() => [...[...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Evaluation Development Board:').nextElementSibling.options]
    .map((o) => [o.value, o.textContent]).filter(([v]) => v === 'upduino' || v === 'icebreaker'));
  assert.deepEqual(listed, [['icebreaker', '1BitSquared iCEBreaker'], ['upduino', 'tinyVision.ai UPduino v3']]);
  assert.ok(await board());
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'UpNew');
  await page.eval(() => { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((l) => l.textContent === 'Evaluation Development Board:').nextElementSibling; s.value = 'upduino'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Board: {8}tinyVision\.ai UPduino v3\n/);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'UpNew', [], { what: 'the project' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['upduino', { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' }]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
});

uiTest('#6638 the Board Emulator: the UPduino v3 drawn as the real board, its breadboards on J2 and J3; a design on it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuUp', board: 'upduino', device: resolveBoard('upduino').device, files: { 'src/up.vhd': UP }, top: 'up' });
  await page.openProject('EmuUp');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/up.vhd'));
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
  const g = await page.eval(() => {
    const pcb = document.querySelector('.emu-pcb'), r0 = pcb.getBoundingClientRect(), k = pcb.offsetWidth / r0.width;
    const out = { W: pcb.offsetWidth, H: pcb.offsetHeight };
    for (const el of pcb.querySelectorAll('[data-part]')) { const r = el.firstElementChild.getBoundingClientRect(); out[el.dataset.part] = { x: (r.x + r.width / 2 - r0.x) * k, y: (r.y + r.height / 2 - r0.y) * k }; }
    return out;
  });
  await page.screenshot(`${env.shotDir}/upduino-emulator.png`);
  const T = 150, BH = 334;
  assert.deepEqual([g.W, g.H], [930, T + BH + 236]);
  assert.deepEqual(await page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn'].map((s) => document.querySelectorAll(`.emu-pcb ${s}`).length)), [11, 8, 4]);
  // LD0..LD7 over the board, right to left as their pins on J2 (23, 25, … from its pin 11); SW0..SW7 and BTN0..BTN3 under it
  const rtl = (names) => names.every((n, i) => !i || g[names[i - 1]].x > g[n].x);
  assert.ok(rtl([0, 1, 2, 3, 4, 5, 6, 7].map((k) => `led${k}`)) && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => g[`led${k}`].y < T), JSON.stringify(g.led0));
  assert.ok(rtl([0, 1, 2, 3, 4, 5, 6, 7].map((k) => `sw${k}`)) && rtl(['btn0', 'btn1', 'btn2', 'btn3']) && g.btn3.x > g.sw0.x);
  assert.ok([...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `sw${k}`), 'btn0', 'btn3'].every((n) => g[n].y > T + BH));
  // the RGB LED D3 on the board's left, the power switch by the USB on its right
  assert.ok(['rgb_n0', 'rgb_n1', 'rgb_n2'].every((n) => g[n].x > 140 && g[n].x < 190 && g[n].y > T && g[n].y < T + BH));
  assert.ok(g.power.x > 700 && g.power.y > T && g.power.y < T + BH);
  const art = await page.eval(() => [...document.querySelectorAll('.emu-pcb-art text')].map((t) => t.textContent));
  for (const t of ['UPduino 3.0', 'tinyvision.ai', 'iCE40UP5', 'FT232HQ', 'J2', 'J3', 'D3', 'D1', 'OSC', '12M', 'SS', 'R', 'G', 'B', 'VIO', 'BREADBOARD']) assert.ok(art.includes(t), t);
  // the design: LD0 follows SW0; BTN0 held lights the RGB LED's red (rgb_n<0>, active low), the LEDs' numbers led's then rgb_n's
  const settled = (want) => page.waitFor((w) => JSON.stringify(window.Silinx.active.view.outputs.leds.map((v) => Math.round(v))) === w, [JSON.stringify(want)], { what: `LEDs ${want}` });
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await page.click('[data-part="sw0"] .emu-sw');
  await page.click('[data-part="btn0"] .emu-btn', { modifiers: 8 });
  await settled([1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
  const colours = await page.eval(() => ['rgb_n0', 'rgb_n1', 'rgb_n2'].map((n) => document.querySelector(`[data-part="${n}"] .emu-led`).dataset.colour));
  assert.deepEqual(colours, ['red', 'green', 'blue']);
  // in Portuguese: its controls' tips translated, its silkscreen as on the board
  await page.eval(TEXTS);
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await page.eval(() => [...document.querySelectorAll('.emu-pcb .upd-silk')].map((e) => e.textContent));
  assert.deepEqual(silk, ['LD7', 'LD6', 'LD5', 'LD4', 'LD3', 'LD2', 'LD1', 'LD0', 'SW7', 'SW6', 'SW5', 'SW4', 'SW3', 'SW2', 'SW1', 'SW0', 'BTN3', 'BTN2', 'BTN1', 'BTN0']);
  await setLang(page, 'pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/]), []);
  assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), pt.filter((t) => t.startsWith('@')).slice(0, 3).join());
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-pcb .upd-silk')].map((e) => e.textContent)), silk);
  await setLang(page, 'en');
  noWarnings(page);
});

const ED = '.doc:not([hidden]) .circuit-editor';
const at = (page, x, y) => page.eval((ed, gx, gy) => {
  const m = document.querySelector(`${ed} .circ-world`).getScreenCTM();
  return { x: m.a * gx * 20 + m.e, y: m.d * gy * 20 + m.f };
}, ED, x, y);
async function draw(page, n, ...pts) {
  await page.click(`${ED} .circ-tool`, { text: 'Wire' });
  for (const [x, y] of pts) await page.click(await at(page, x, y));
  await page.waitFor((k) => window.Silinx.active.circuitEditor.getModel().wires.length === k, [n], { what: `${n} wires` });
}

uiTest('#6638 Circuit editor: the UPduino v3 across a breadboard\'s channel, drawn as the Board Emulator draws it, its 5V and GND on the rails; Part info; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircUp', top: '', files: { 'bench.circ.json': JSON.stringify(newCircuit('up'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircUp');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="fpga-upduino"]`), [ED], { what: 'the Boards' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="fpga-upduino"]`).title, ED), 'tinyVision.ai UPduino v3: click it, then the drawing (Esc: done)');
  // its place (J3's pin 24) in row h, J2 in row c: 0.7 inch across the channel, as a Pico
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="fpga-upduino"]`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="fpga-upduino"]`);
  await reopened(page, async () => page.click(await at(page, 0, 9)));
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'fpga-upduino'), [], { what: 'the UPduino placed' });
  await page.key('Escape');
  assert.deepEqual(upduinos(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts)), [{ id: 'F1', type: 'fpga-upduino', x: 0, y: 9, label: 'upduino', constraints: 'upduino/constraints/top.pcf', lang: 'vhdl' }]);   // (a device placed takes its kind's language, #7192)
  // (the circuit's first device: a single device, its settings on its part, its folder its label's, format 6, #7925)
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1] .circ-board-art`), [ED], { what: 'its drawing' });
  // its drawing: the board's name, its RGB LED's three, the emulator's power switch; every pin of the part on a pad
  const look = await page.eval((ed) => {
    const a = document.querySelector(`${ed} [data-id=F1] .circ-board-art`);
    return [[...a.querySelectorAll('text')].some((t) => t.textContent === 'UPduino 3.0'), a.querySelectorAll('rect.circ-bd-led').length, a.querySelectorAll('.circ-bd-sw').length];
  }, ED);
  assert.deepEqual(look, [true, 3, 1]);
  const unmatched = await page.eval((ed) => {
    const g = document.querySelector(`${ed} [data-id=F1]`);
    const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
    const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
    const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
    return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
  }, ED);
  assert.deepEqual(unmatched, []);
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/upduino-circuit.png`);
  // its 5V (J2's pin 8, c17) to the top + rail, its GND (J2's pin 10, c15) to the top − rail, from row b
  await draw(page, 5, [16, 1], [16, -4]);
  await draw(page, 6, [14, 1], [14, -3]);
  await page.click(`${ED} [data-act=select]`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: 'Check' });
  assert.deepEqual([...await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))].filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  // Try it: the circuit's first device its project's single device (format 6, #7925), its FPGA with no top module yet: not
  // tried, said (core/system-build.js, as any FPGA node's); its power pins on the rails Check's above
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((t) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === t), ['ERROR: Try it: bench: upduino: no top module (Set as Top Module on one of its modules)'], { what: 'its refusal' });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'not trying it' });
  // its Part info, in English and in Portuguese
  const bodyAt = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-body`).getBoundingClientRect(); return { x: r.left + r.width * 0.45, y: r.top + r.height / 2 }; }, ED);
  await page.click(bodyAt);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'F1 selected' });
  const info = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent,
    ...[...document.querySelectorAll(`${ed} .circ-selection .circ-info-pins tr`)].slice(0, 2).map((r) => [...r.cells].map((c) => c.textContent).join(' '))], ED);
  assert.deepEqual(await info(), ["A DIP-48 that straddles a breadboard's channel, its pins its headers' (J2_1…J2_24, J3_1…J3_24, each its FPGA's pin; VIO, RST, DONE, the flash's SS, SCK, SI, SO and the oscillator's 12M drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's, in a System (alone, they drive nothing).",
    '1 GND supply GND', "5 J2_5 the board's pin"]);
  await setLang(page, 'pt');
  await page.waitFor((ed) => /^Um DIP-48/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Um DIP-48 que fica sobre o canal de uma placa de ensaio, os seus pinos os dos seus headers (J2_1…J2_24, J3_1…J3_24, cada um com o pino da FPGA; VIO, RST, DONE, os SS, SCK, SI, SO da flash e o 12M do oscilador desenhados, não pinos): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto, num Sistema (sozinha, não conduzem nada).',
    '1 GND alimentação GND', '5 J2_5 pino da placa']);
  await setLang(page, 'en');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });

