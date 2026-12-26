// UI (#6638): the UPduino v3. New Project's board list has it (its device, an iCE40UP5K-SG48, locked with it); the bench's
// Try it draws it as the real board (#8372: the board alone, as the bench draws it; its PCB's parts where they are, its RGB
// LED), runs a design on it (the RGB LED active low; the switches and buttons on J2 and J3 the bench's logic switches wired to their pins), its silkscreen
// in Portuguese as on the board; the Circuit editor places it across a breadboard's channel (a DIP-48, 0.7 inch), its pins on its drawing's,
// its 5V and GND powering the rails; Part info in both languages. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { reopened } from './bench-view.js';
import { resolveBoard } from '../../server/devices.js';
import { newCircuit } from '../../core/circuit.js';
import { tryOwnOnBench, boardArtOf, boardGeometry, boardArtTexts, clickOnBoard, wireHeaderSwitches, clickBenchPart } from './try-device.js';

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
    .map((o) => [o.value, o.textContent]).filter(([v]) => ['icebreaker', 'upduino', 'upduino-vga'].includes(v)));
  assert.deepEqual(listed, [['icebreaker', '1BitSquared iCEBreaker'], ['upduino', 'tinyVision.ai UPduino v3'], ['upduino-vga', 'tinyVision.ai UPduino v3 + VGA']]);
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

uiTest('#6638 the bench\'s Try it: the UPduino v3 drawn as the real board; a design on it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuUp', board: 'upduino', device: resolveBoard('upduino').device, files: { 'src/up.vhd': UP }, top: 'up' });
  await page.openProject('EmuUp');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page);
  const g = await boardGeometry(page, node), sel = await boardArtOf(page, node);
  await page.screenshot(`${env.shotDir}/upduino-emulator.png`);
  const BH = 334;
  assert.deepEqual([g.W, g.H], [930, BH]);
  // (its own parts: the RGB LED; no LED, switch nor button of its own besides)
  assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), sel), [3, 0, 0]);
  // the RGB LED D3 on the board's left, the power by the USB on its right
  assert.ok(['rgb_n0', 'rgb_n1', 'rgb_n2'].every((n) => g[n].x > 140 && g[n].x < 190 && g[n].y > 0 && g[n].y < BH), JSON.stringify(g.rgb_n0));
  assert.ok(g.power.x > 700 && g.power.y > 0 && g.power.y < BH);
  const art = Object.keys(await boardArtTexts(page, node));
  for (const t of ['UPduino 3.0', 'tinyvision.ai', 'iCE40UP5', 'FT232HQ', 'J2', 'J3', 'D3', 'D1', 'OSC', '12M', 'SS', 'R', 'G', 'B', 'VIO']) assert.ok(art.includes(t), t);
  // the design: LD0 follows SW0; BTN0..BTN2 held light the RGB LED's red, green, blue (rgb_n, active low), the LEDs' numbers
  // led's then rgb_n's
  const settled = (want) => page.waitFor((n, w) => {
    const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
    return JSON.stringify(ed.sim().boards()[p.id]?.leds?.map((v) => Math.round(v))) === w;
  }, [node, JSON.stringify(want)], { what: `LEDs ${want}` });
  // (SW0 and BTN0..BTN2 on J2 and J3: the bench's logic switches wired to their pins)
  const sw = await wireHeaderSwitches(env, page, node, ['sw<0>', 'btn<0>', 'btn<1>', 'btn<2>']);
  // (SW1..SW7 with nothing wired: 1, their pull-ups, active low on the header, #9752; the four wired read their switch, off 0)
  await settled([0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
  await clickBenchPart(page, sw['sw<0>']);
  await clickBenchPart(page, sw['btn<0>']);
  await settled([1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0]);
  await clickBenchPart(page, sw['btn<1>']);
  await clickBenchPart(page, sw['btn<2>']);
  await settled([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  await page.waitFor((s) => document.querySelectorAll(`${s} rect.circ-bd-led.circ-bd-on`).length === 3, [sel], { what: 'the RGB LED drawn lit' });
  const colours = await page.eval((s) => ['rgb_n0', 'rgb_n1', 'rgb_n2'].map((n) => document.querySelector(`${s} [data-part="${n}"]`).getAttribute('class').match(/circ-bd-(red|green|blue)\b/)?.[1]), sel);
  assert.deepEqual(colours, ['red', 'green', 'blue']);
  // in Portuguese: its silkscreen as on the board
  const en = await boardArtTexts(page, node);
  await setLang(page, 'pt');
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.deepEqual(await boardArtTexts(page, node), en);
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
  assert.deepEqual(upduinos(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts)), [{ id: 'F1', type: 'fpga-upduino', x: 0, y: 9, label: 'upduino', constraints: 'upduino/constraints/top.pcf', lang: 'vhdl', pinout: 2 }]);   // (a device placed takes its kind's language, #7192)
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
    return [...g.querySelectorAll('.circ-pin:not(.circ-io-pin)')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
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
  // tried, said (core/bench-build.js, as any FPGA node's); its power pins on the rails Check's above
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
  assert.deepEqual(await info(), ["A DIP-48 that straddles a breadboard's channel, its pins its headers' (J2_1…J2_24, J3_1…J3_24, each its FPGA's pin; VIO, RST, DONE, the flash's SS, SCK, SI, SO and the oscillator's 12M drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it). J3's pin 7 is GND and its pin 8 the 12 MHz output: the first boards' silkscreen has the two names exchanged.",
    '1 GND supply GND', "5 J2_5 the board's pin"]);
  await setLang(page, 'pt');
  await page.waitFor((ed) => /^Um DIP-48/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Um DIP-48 que fica sobre o canal de uma placa de ensaio, os seus pinos os dos seus headers (J2_1…J2_24, J3_1…J3_24, cada um com o pino da FPGA; VIO, RST, DONE, os SS, SCK, SI, SO da flash e o 12M do oscilador desenhados, não pinos): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar). O pino 7 do J3 é GND e o pino 8 a saída dos 12 MHz: a serigrafia das primeiras placas tem os dois nomes trocados.',
    '1 GND alimentação GND', '5 J2_5 pino da placa']);
  await setLang(page, 'en');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });

