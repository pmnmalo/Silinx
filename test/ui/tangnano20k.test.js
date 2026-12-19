// UI (#6641): the Sipeed Tang Nano 20K. New Project's board list has it (its device, the GW2AR-18C, locked with it); the
// bench's Try it draws it as the real board (#8372: the board alone, as the bench draws it; its PCB's parts where they are:
// the USB-C on the left, S2 over S1 beside it, the GW2AR-18, LED0..LED5 in a row under it, the HDMI on the right), runs a
// design on it (S1 and its LED0; (SW0 on J5 the bench's logic switch wired to its pin)), its silkscreen in Portuguese as on the board; the
// Circuit editor places it, its pins on its drawing's pads; Part info in both languages. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { newCircuit } from '../../core/circuit.js';
import { tryOwnOnBench, boardArtOf, boardGeometry, boardArtTexts, clickOnBoard, wireHeaderSwitches, clickBenchPart } from './try-device.js';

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

uiTest('#6641 the bench\'s Try it: the Tang Nano 20K drawn as the real board; a design on it; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuTn20', board: 'tangnano20k', device: resolveBoard('tangnano20k').device, files: { 'src/tn.vhd': TN }, top: 'tn' });
  await page.openProject('EmuTn20');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page);
  const g = await boardGeometry(page, node), sel = await boardArtOf(page, node);
  await page.screenshot(`${env.shotDir}/tangnano20k-emulator.png`);
  const BH = 340;
  assert.deepEqual([g.W, g.H], [806, BH]);
  // (its own parts: LED0 and LED1, S1 and S2, its WS2812; no switch nor digit)
  assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part^="an"]', '.circ-bd-ws2812'].map((x) => document.querySelectorAll(`${s} ${x}`).length), sel), [2, 0, 2, 0, 1]);
  const ltr = (names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
  // the power by the USB-C; S2 over S1 left of it; LED0, LED1 in a row under the FPGA
  assert.ok(g.power.x < 130 && g.power.y > 0 && g.power.y < BH, JSON.stringify(g.power));
  assert.ok(g.btn0.x < 80 && Math.abs(g.btn0.x - g.btn1.x) < 1 && g.btn1.y < g.power.y && g.btn0.y > g.power.y);
  assert.ok(ltr(['led_n0', 'led_n1']) && Math.abs(g.led_n0.y - g.led_n1.y) < 1 && g.led_n0.y > 250 && g.led_n0.y < BH);
  const art = Object.keys(await boardArtTexts(page, node));
  for (const t of ['TANG NANO', '[20K]', 'GW2AR-LV18', 'USB-C', 'HDMI', 'S1', 'S2', 'J5', 'J6', 'LED5', 'WS2812', 'UPDATE', 'LCD']) assert.ok(art.includes(t), t);
  assert.deepEqual(art.filter((t) => /sipeed/i.test(t)), []);
  // the design: LD0 follows SW0; S1 held lights LED0 (led_n<0>, active low; the LEDs' numbers led's then led_n's)
  const settled = (want) => page.waitFor((n, w) => {
    const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
    return JSON.stringify(ed.sim().boards()[p.id]?.leds?.map((v) => Math.round(v))) === w;
  }, [node, JSON.stringify(want)], { what: `LEDs ${want}` });
  // (SW0 on J5: the bench's logic switch wired to its pin; S1 held on the board's drawing)
  const sw = await wireHeaderSwitches(env, page, node, ['sw<0>']), lit = await boardArtOf(page, node);
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await clickBenchPart(page, sw['sw<0>']);
  await settled([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const release = await clickOnBoard(page, lit, 'btn0', { hold: true });
  await settled([1, 0, 0, 0, 0, 0, 0, 0, 1, 0]);
  // (LED0 drawn lit)
  await page.waitFor((s) => document.querySelector(`${s} [data-part="led_n0"]`)?.classList.contains('circ-bd-on'), [lit], { what: 'LED0 drawn lit' });
  await release();
  await settled([1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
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
    return [...g.querySelectorAll('.circ-pin:not(.circ-io-pin)')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
  }, ED);
  assert.deepEqual(unmatched, []);
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.screenshot(`${env.shotDir}/tangnano20k-circuit.png`);
  const bodyAt = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-body`).getBoundingClientRect(); return { x: r.left + r.width * 0.45, y: r.top + r.height / 2 }; }, ED);
  await page.click(bodyAt);
  await page.waitFor((ed) => /^Its J5's and J6's pins/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'F1 selected, its note' });
  const info = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent,
    ...[...document.querySelectorAll(`${ed} .circ-selection .circ-info-pins tr`)].slice(0, 3).map((r) => [...r.cells].map((c) => c.textContent).join(' '))], ED);
  assert.deepEqual(await info(), ["Its J5's and J6's pins (J5_1…J5_20, J6_1…J6_20, each its FPGA's pin; J6_6, J6_7 and J6_15…J6_18 its LED0…LED5's): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
    '1 5V supply +5 V', '2 GND supply GND', "3 J5_3 the board's pin"]);
  await setLang(page, 'pt');
  await page.waitFor((ed) => /^Os pinos dos seus J5/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Os pinos dos seus J5 e J6 (J5_1…J5_20, J6_1…J6_20, cada um com o pino da FPGA; J6_6, J6_7 e J6_15…J6_18 os dos seus LED0…LED5): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
    '1 5V alimentação +5 V', '2 GND alimentação GND', '3 J5_3 pino da placa']);
  await setLang(page, 'en');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
