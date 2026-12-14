// UI: the Colorlight i5 in its extension board (#6640): New Project's board list offers it (its LFE5U-25F in CABGA381, in
// English and in Portuguese); the Board Emulator's drawing of it (#5636): the extension board drawn as the real one (its
// size, its headers P1..P6 where they are, the HDMI connector on its top edge, the USB-C on its bottom one, the button PWR,
// the i5 module in its slot), its LEDs LD0..LD7 on P5 and the modules on its headers (the switches, the buttons) on the
// breadboard under it, each control what is at its centre; the switches lighting the LEDs at its LPF's pins, the module's
// LED D2 (active low) lit at '0'; the drawing in Portuguese (the controls' tips translated, the silkscreen as on the
// board); no warning. The Circuit editor's Colorlight i5 (#6899): beside a breadboard, drawn as the Board Emulator draws
// it, every pin on a pad, its 5V and GND on the rails, Check and Try it; Part info in English and Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { reopened } from './bench-view.js';
import { resolveBoard } from '../../server/devices.js';
import { newCircuit } from '../../core/circuit.js';
import { tryOwnOnBench, boardArtOf, boardGeometry, boardArtTexts, setBenchInput } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the switches on LD0..LD7, BTN0 on the module's D2 (led_n: lit at '0', so BTN0 pressed lights it)
const I5 = `library ieee; use ieee.std_logic_1164.all;
entity i5 is
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0); led_n : out std_logic);
end i5;
architecture rtl of i5 is
begin
  led <= sw;
  led_n <= not btn(0);
end rtl;
`;

/** The project tried on the bench's drawing: its board's node. */
async function tryOn(page, name) {
  await makeProject(env, { name, board: 'colorlight-i5', device: resolveBoard('colorlight-i5').device, files: { 'src/i5.vhd': I5 }, top: 'i5' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  return tryOwnOnBench(page);
}
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
// (the board 101 x 76 mm at 13 pixels a millimetre)
const W = 1313, H = 988;

uiTest('#6640 the Colorlight i5 drawn as the real board on the bench: its headers, connectors and module where they are, its LED D2', E, async (page) => {
  const node = await tryOn(page, 'Emu-i5-real');
  const g = await boardGeometry(page, node), sel = await boardArtOf(page, node);
  assert.deepEqual([g.W, g.H], [W, H]);
  assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), sel), [1, 0, 0]);
  // its power by the USB-C (bottom edge)
  assert.ok(g.power.y > H * 0.75 && g.power.y < H && g.power.x > 500 && g.power.x < 590, JSON.stringify(g.power));
  // the module's LED D2 on the module (by V7.0), upright on the board, its name with its pin
  const xs = await boardArtTexts(page, node);
  assert.ok(Math.abs(g.led_n0.x - xs['V7.0'][0]) < 40 && g.led_n0.y > xs['V7.0'][1] && g.led_n0.y < H / 2, JSON.stringify(g.led_n0));
  assert.ok(await page.eval((s) => [...document.querySelectorAll(`${s} .circ-bd-silk`)].some((t) => t.textContent === 'D2(U16)'), sel), 'D2(U16)');
  // the headers where they are: P3 and P2 along the top edge, P5 and P6 along the bottom one, P4 left and P1 right; the
  // HDMI connector between P3 and P2, the USB-C between P5 and P6, the button PWR left of P6's name; the module's parts
  for (const t of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'HDMI1', 'PWR', 'V7.0', '9A6CA', 'LATTICE', 'LFE5U-25F', 'SDRAM', 'B50612D', 'GD25Q16', '25MHz', 'SOT-89', 'Colorlight i5'])
    assert.ok(t in xs, t);
  assert.ok(xs.P3[0] < xs.HDMI1[0] && xs.HDMI1[0] < xs.P2[0] && Math.max(xs.P3[1], xs.P2[1]) < H / 5 && Math.min(xs.P5[1], xs.P6[1]) > H * 0.8);
  assert.ok(xs.P4[0] < W / 10 && xs.P1[0] > W * 0.9 && xs.P5[0] < xs.PWR[0] && xs.PWR[0] < xs.P6[0]);
  assert.ok(xs.SDRAM[0] < xs.LATTICE[0] && xs.LATTICE[0] < xs.B50612D[0]);
  noWarnings(page);
});

uiTest('#6640 the Colorlight i5 tried on the bench: its LPF\'s pins, the switches on LD0..LD7, BTN0 lighting the module\'s D2 (active low)', E, async (page) => {
  const node = await tryOn(page, 'Emu-i5-run');
  const sel = await boardArtOf(page, node);
  const settled = (want) => page.waitFor((n, w) => {
    const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
    return JSON.stringify(ed.sim().boards()[p.id]?.leds?.slice(0, 9).map((v) => Math.round(v))) === w;
  }, [node, JSON.stringify(want)], { what: `LEDs ${want}` });
  await settled([0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await setBenchInput(page, node, 'sw', 2, true);
  await settled([0, 0, 1, 0, 0, 0, 0, 0, 0]);
  await setBenchInput(page, node, 'btn', 0, true);
  await settled([0, 0, 1, 0, 0, 0, 0, 0, 1]);
  await page.waitFor((s) => document.querySelector(`${s} [data-part="led_n0"]`)?.classList.contains('circ-bd-on'), [sel], { what: 'D2 drawn lit' });
  noWarnings(page);
});

uiTest('#6640 the Colorlight i5 in Portuguese: its drawing\'s silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const node = await tryOn(page, 'Emu-pt-i5');
  await setLang('en');
  const en = await boardArtTexts(page, node);
  await setLang('pt');
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.deepEqual(await boardArtTexts(page, node), en);
  await setLang('en');
  noWarnings(page);
});

const NP = {
  en: { file: 'File', item: 'New Project…', next: 'Next >', finish: 'Finish', board: 'Evaluation Development Board:' },
  pt: { file: 'Ficheiro', item: 'Novo Projeto…', next: 'Seguinte >', finish: 'Concluir', board: 'Placa de Desenvolvimento:' },
};
uiTest('#6640 New Project offers the Colorlight i5: its LFE5U-25F in CABGA381, the device\'s fields locked; in English and in Portuguese, no warnings', E, async (page) => {
  for (const [lang, l] of Object.entries(NP)) {
    await page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, lang);
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-start=single] input');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', `I5_${lang}`);
    const got = await page.eval((label) => {
      const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === label)?.nextElementSibling;
      if (!s) return null;
      const options = [...s.options].filter((o) => /^colorlight/.test(o.value)).map((o) => [o.value, o.textContent]);
      s.value = 'colorlight-i5'; s.dispatchEvent(new Event('change', { bubbles: true }));
      return { options, device: [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((x) => [x.value, x.disabled]) };
    }, l.board);
    assert.ok(got, `${lang}: ${l.board}`);
    assert.deepEqual(got.options, [['colorlight-i5', 'Colorlight i5']], lang);
    assert.deepEqual(got.device, [['ecp5', true], ['lfe5u-25f', true], ['cabga381', true], ['-6', true]], lang);
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Colorlight i5\n/, lang);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor((n) => window.Silinx.project?.name === n, [`I5_${lang}`], { what: 'the project' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['colorlight-i5', { family: 'ecp5', part: 'lfe5u-25f', package: 'cabga381', speed: '-6' }], lang);
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.consoleText()).split('\n').filter((x) => /WARNING|ERROR/.test(x)), []);
});

// the Circuit editor (#6899)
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

uiTest('#6899 Circuit editor: the Colorlight i5 under a breadboard, drawn as the Board Emulator draws it, every pin on a pad, its 5V and GND on the rails; Part info; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircI5', top: '', files: { 'bench.circ.json': JSON.stringify(newCircuit('i5'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircI5');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const lib = `${ED} .circ-lib-part[data-part="fpga-colorlight-i5"]`;
  await page.waitFor((s) => document.querySelector(s), [lib], { what: 'the Boards' });
  assert.equal(await page.eval((s) => document.querySelector(s).title, lib), 'Colorlight i5: click it, then the drawing (Esc: done)');
  // its place (P2's pin 1) at 20, 18: P3 and P2 3 rows under the breadboard's bottom + rail, its body under it
  await page.eval((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), lib);
  await page.click(lib);
  await reopened(page, async () => page.click(await at(page, 20, 18)));
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'fpga-colorlight-i5'), [], { what: 'the Colorlight i5 placed' });
  await page.key('Escape');
  assert.deepEqual((await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts)).filter((p) => p.type === 'fpga-colorlight-i5'), [{ id: 'F1', type: 'fpga-colorlight-i5', x: 20, y: 18, label: 'colorlight_i5', constraints: 'colorlight_i5/constraints/top.lpf', lang: 'vhdl' }]);   // (a device placed takes its kind's language, #7192)
  // (the circuit's first device: a single device, its settings on its part, its folder its label's, format 6, #7925)
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=F1] .circ-board-art`), [ED], { what: 'its drawing' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // its drawing: the ECP5's marking, the module's LED D2, the emulator's power switch; every pin of the part on a pad
  const look = await page.eval((ed) => {
    const a = document.querySelector(`${ed} [data-id=F1] .circ-board-art`);
    return [[...a.querySelectorAll('text')].some((t) => t.textContent === 'LFE5U-25F'), [...a.querySelectorAll('text')].some((t) => t.textContent === 'HDMI1'), a.querySelectorAll('rect.circ-bd-led').length, a.querySelectorAll('.circ-bd-sw').length];
  }, ED);
  assert.deepEqual(look, [true, true, 1, 1]);
  const unmatched = await page.eval((ed) => {
    const g = document.querySelector(`${ed} [data-id=F1]`);
    const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
    const pitch = g.querySelector('.circ-pin').getBoundingClientRect().width / 6 * 20;
    const pads = [...g.querySelectorAll('.circ-board-art circle, .circ-board-art rect')].map(mid).filter(([, , w, h]) => w < pitch * 0.8 && h < pitch * 0.8);
    return [...g.querySelectorAll('.circ-pin')].map((p, i) => [i + 1, mid(p)]).filter(([, [x, y]]) => !pads.some(([a, b]) => Math.abs(a - x) < 1 && Math.abs(b - y) < 1)).map(([n]) => n);
  }, ED);
  assert.deepEqual(unmatched, []);
  await page.screenshot(`${env.shotDir}/colorlight-i5-circuit.png`);
  // its 5V (P2's pin 16, on its inner row, 13, 19) to the bottom + rail by the gap between P3 and P2 (column 4); a GND (P3's
  // pin 21, on its outer row, -13, 18) to the bottom − rail round the breadboard's left end
  await draw(page, 5, [13, 19], [13, 20], [4, 20], [4, 15]);
  await draw(page, 6, [-13, 18], [-13, 17], [-1, 17], [-1, 14], [0, 14]);
  await page.click(`${ED} [data-act=select]`);
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: 'Check' });
  assert.deepEqual([...await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))].filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  // Try it: the circuit's first device its project's single device (format 6, #7925), its FPGA with no top module yet: not
  // tried, said (core/bench-build.js, as any FPGA node's); its power pins on the rails Check's above
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((t) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === t), ['ERROR: Try it: bench: colorlight_i5: no top module (Set as Top Module on one of its modules)'], { what: 'its refusal' });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'not trying it' });
  // its Part info, in English and in Portuguese
  const bodyAt = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-id=F1] .circ-board-body`).getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.45 }; }, ED);
  await page.click(bodyAt);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-info .circ-note`), [ED], { what: 'F1 selected' });
  const info = () => page.eval((ed) => [document.querySelector(`${ed} .circ-selection .circ-info .circ-note`).textContent,
    ...[...document.querySelectorAll(`${ed} .circ-selection .circ-info-pins tr`)].slice(3, 5).map((r) => [...r.cells].map((c) => c.textContent).join(' '))], ED);
  assert.deepEqual(await info(), ["Its extension board's headers P2…P6 (2 x 15, P2_1…P6_30 as a ribbon cable's, pin 1 the square pad; each its FPGA's ball; P1, the Ethernet's, drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).",
    '4 GND supply GND', "5 P2_5 the board's pin"]);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  await page.waitFor((ed) => /^Os conectores P2…P6/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
  assert.deepEqual(await info(), ['Os conectores P2…P6 da sua placa de extensão (2 x 15, P2_1…P6_30 como os de um cabo plano, o pino 1 o quadrado; cada um com a esfera da FPGA; P1, o da Ethernet, desenhado, não pinos): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
    '4 GND alimentação GND', '5 P2_5 pino da placa']);
  await setLang('en');
  noWarnings(page);
}, { timeout: 120000 });
