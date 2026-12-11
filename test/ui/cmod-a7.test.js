// UI (#6636): the Digilent Cmod A7. New Project lists it (experimental, the 7-series'), its -15T chosen by its device; the
// Board Emulator draws it as the real board, a blue DIP module (its DIP pins, LD1 and LD2, the RGB LED LD0's three
// colours, active low, BTN0 and BTN1), a button lighting an LED; the circuit editor places it across a breadboard's channel,
// its 48 DIP pins in the holes, its VU lighting an LED, Check with no warning; in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';
import { resolveBoard } from '../../core/devices.js';
import { openBoardEmulator } from './board-emulator.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const consoleWarnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);

// a design of its own: BTN0 lights LD1, BTN1 LD2; the RGB LED's red, green and blue a counter's (its port the resource's name)
const CMOD = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cmod is
  port (clk : in std_logic; btn : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0); led0_rgb : out std_logic_vector(2 downto 0));
end cmod;
architecture rtl of cmod is
  signal q : unsigned(23 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then q <= q + 1; end if;
  end process;
  led <= btn;
  led0_rgb <= std_logic_vector(q(23 downto 21));
end rtl;
`;

const wizSelect = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].findIndex((s) => s.previousElementSibling?.textContent === l), label);
const wizFill = async (page, label, value) => page.fill('.dlg-overlay .wiz-main select', value, { index: await wizSelect(page, label) });
const boardOptions = (page, label) => page.eval((l) => [...[...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === l).nextElementSibling.options].map((o) => [o.value, o.textContent]), label);

uiTest('#6636 New Project: the Cmod A7 in the board list (experimental), its -15T by its device; in Portuguese too', E, async (page) => {
  for (const [lang, file, item, next, board] of [['pt', 'Ficheiro', 'Novo Projeto…', 'Seguinte >', 'Placa de Desenvolvimento:'], ['en', 'File', 'New Project…', 'Next >', 'Evaluation Development Board:']]) {
    await setLang(page, lang);
    await page.menu(file, item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-start=single] input');
    await page.dialogButton(next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    const opts = await boardOptions(page, board);
    // (after the Arty A7, the 7-series' Artix-7 boards)
    const i = opts.findIndex(([v]) => v === 'cmod-a7');
    assert.deepEqual([opts[i], opts[i - 1][0]], [['cmod-a7', 'Digilent Cmod A7 (experimental)'], 'arty-a7'], lang);
    if (lang === 'pt') { await page.dialogButton('Cancelar'); await page.waitNoDialog(); }
  }
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'CmodA7New');
  await wizFill(page, 'Evaluation Development Board:', 'cmod-a7');
  // (the board's device, its -35T the default; its -15T chosen by its part)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((s) => s.value)), ['artix7', 'xc7a35t', 'cpg236', '-1']);
  await wizFill(page, 'Device:', 'xc7a15t');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /\n {2}Board: {8}Digilent Cmod A7\n/);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'CmodA7New', [], { what: 'the project' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device.part, window.Silinx.project.device.package]), ['cmod-a7', 'xc7a15t', 'cpg236']);
  // (the -15T: AMD Vivado's alone; no warning)
  assert.deepEqual(await consoleWarnings(page), []);
  noWarnings(page);
});

/** The board's parts ([data-part]) in the board's own units: { W, H, name: { x, y } } (the centre). */
const geometry = (page) => page.eval(() => {
  const pcb = document.querySelector('.doc:not([hidden]) .emu-pcb'), r0 = pcb.getBoundingClientRect(), k = pcb.offsetWidth / r0.width;
  const g = { W: pcb.offsetWidth, H: pcb.offsetHeight };
  for (const el of pcb.querySelectorAll('[data-part]')) {
    const r = el.firstElementChild.getBoundingClientRect();
    g[el.dataset.part] = { x: (r.x + r.width / 2 - r0.x) * k, y: (r.y + r.height / 2 - r0.y) * k };
  }
  return g;
});

uiTest('#6636 the Board Emulator: the Cmod A7 drawn as the real board, its LEDs, its RGB LED and its buttons; BTN0 lights LD1; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuCmodA7', board: 'cmod-a7', device: resolveBoard('cmod-a7').device, files: { 'cmod_a7/src/cmod.vhd': CMOD }, top: 'cmod' });
  await page.openProject('EmuCmodA7');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('cmod_a7/src/cmod.vhd'));
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
  // (its 12 MHz, its period 83.33 ns rounded, #6670)
  assert.match(await page.eval(() => document.querySelector('.doc:not([hidden]) .emu-board-note').textContent), /· Clock clk: 12 MHz on the board$/);
  // its size (2.8" x 0.7", 360 px to the inch): LD1, LD2, the RGB LED's three, BTN0, BTN1, the power switch
  const g = await geometry(page);
  assert.deepEqual([g.W, g.H], [1016, 252]);
  assert.deepEqual(await page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn', '.emu-power'].map((s) => document.querySelectorAll(`.doc:not([hidden]) .emu-pcb ${s}`).length)), [5, 0, 2, 1]);
  // as on the board (its photo): the power switch by the micro USB (left end); BTN1 left of BTN0 near the right end, under
  // the board's name; LD2 left of LD1 under the RGB LED LD0, left of the buttons
  assert.ok(g.power.x < 130, JSON.stringify(g.power));
  assert.ok(Math.abs(g.btn0.y - g.btn1.y) < 1 && g.btn1.x < g.btn0.x && g.btn1.x > g.W * 0.7 && g.btn0.x < g.W * 0.9);
  assert.ok(Math.abs(g.led0.y - g.led1.y) < 1 && g.led1.x < g.led0.x && g.led1.x > g.W * 0.6 && g.led0.x < g.btn1.x);
  assert.ok(['red', 'green', 'blue'].every((c, i, a) => g[`ld0_${c}`].x > g.W * 0.6 && g[`ld0_${c}`].y < g.led0.y && (!i || g[`ld0_${a[i - 1]}`].x < g[`ld0_${c}`].x)));
  // the 48 DIP pins and the Pmod's 12 pads; the silkscreen's names
  assert.equal(await page.eval(() => document.querySelectorAll('.doc:not([hidden]) .emu-pcb-art circle[r="9"]').length), 48);
  const texts = await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-pcb-art text')].map((t) => t.textContent));
  for (const t of ['CMOD A7', 'DIGILENT INC.', 'XILINX', 'ARTIX-7', 'XC7A35T', 'FTDI', 'BTN0', 'BTN1', 'LD0', 'LD1', 'LD2', 'DONE', 'JA', 'VU', 'GND', '1', '24', '25', '48']) assert.ok(texts.includes(t), t);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-pcb .ca7-silk')].map((e) => e.textContent)), ['(B18)', '(A18)', '(A17)', '(C16)', '(C17 B16 B17)']);
  // BTN0 held: LD1 lit; let go: dark
  const lit = () => page.eval(() => window.Silinx.active.view.outputs.leds[0] > 0.5);
  const btn0 = await page.eval(() => { const r = document.querySelector('.doc:not([hidden]) .emu-pcb [data-part=btn0] .emu-btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  assert.equal(await lit(), false);
  await page.mouse('mouseMoved', btn0.x, btn0.y);
  await page.mouse('mousePressed', btn0.x, btn0.y);
  await page.waitFor(() => window.Silinx.active.view.outputs.leds[0] > 0.5, [], { what: 'LD1 lit' });
  await page.mouse('mouseReleased', btn0.x, btn0.y);
  await page.waitFor(() => !(window.Silinx.active.view.outputs.leds[0] > 0.5), [], { what: 'LD1 dark' });
  // in Portuguese: the buttons' tips translated, the silkscreen as on the board
  await setLang(page, 'pt');
  await page.waitFor(() => /carregue e mantenha/.test(document.querySelector('.doc:not([hidden]) .emu-pcb .emu-btn')?.title ?? ''), [], { what: 'the tips in Portuguese' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-pcb .ca7-silk')].map((e) => e.textContent)), ['(B18)', '(A18)', '(A17)', '(C16)', '(C17 B16 B17)']);
  await setLang(page, 'en');
  assert.deepEqual(await consoleWarnings(page), []);
  noWarnings(page);
}, { timeout: 180000 });

// a half breadboard with the Cmod A7 across its channel, its USB on the left, its pin 1 in c24: its VU (c1) on the top + rail,
// its GND (g1) on the − rail, an LED from + to −
const ED = '.doc:not([hidden]) .circuit-editor';
const base = newCircuit('cmod');
const CIRC = { ...base, parts: [...base.parts.filter((p) => p.type !== 'supply'), { id: 'F1', type: 'fpga-cmod-a7', x: 23, y: 2 }, { id: 'D1', type: 'led', x: 28, y: 0 }],
  wires: [...base.wires.filter((w) => !['w1', 'w2'].includes(w.id)),
    { id: 'p1', points: [[0, 2], [1, -4]], color: 'red' }, { id: 'p2', points: [[0, 8], [2, -3]], color: 'black' },
    { id: 'l1', points: [[28, -4], [28, 0]], color: 'red' }, { id: 'l2', points: [[29, 0], [29, -3]], color: 'black' }] };

uiTest('#6636 Circuit editor: the Cmod A7 across a breadboard\'s channel, drawn as the Board Emulator draws it, its 48 DIP pins; Check clean; Part info in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircCmodA7', top: '', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircCmodA7');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas .circ-board-art`).length === 1, [ED], { what: 'the board drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // its drawing: its name, its LEDs and buttons where the emulator puts them, its 48 pins
  assert.deepEqual(await page.eval((ed) => {
    const g = document.querySelector(`${ed} [data-id=F1]`), a = g.querySelector('.circ-board-art');
    return [[...a.querySelectorAll('text')].map((t) => t.textContent).includes('CMOD A7'), a.querySelectorAll('rect.circ-bd-led').length, a.querySelectorAll('.circ-bd-btn').length, g.querySelectorAll('.circ-pin').length];
  }, ED), [true, 2, 2, 48]);
  // its pins in the breadboard's holes: Check says nothing
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /Check/.test(l.textContent)), [], { what: 'the Check' });
  assert.deepEqual(await consoleWarnings(page), []);
  // its Part info, in English and in Portuguese
  await page.click(await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-art`).getBoundingClientRect(); return { x: r.left + r.width * 0.45, y: r.top + r.height * 0.5 }; }, ED));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'the Part info' });
  const note = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent, ED);
  assert.match(await note(), /^Its DIP pins \(PIO1…PIO48, each its FPGA's package pin; 15 and 16 its analog inputs, not simulated\) straddle a breadboard's channel/);
  await setLang(page, 'pt');
  await page.waitFor((ed) => /^Os seus pinos DIP \(PIO1/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.match(await note(), /atravessam o canal de uma placa de ensaio; os seus VU \(os 5 V do USB\) e GND alimentam a placa de ensaio/);
  await setLang(page, 'en');
  noWarnings(page);
}, { timeout: 180000 });
