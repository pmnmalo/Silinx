// UI: Lattice's iCEstick (#6637): New Project's board list offers it (its HX1K in TQ144, in English and in Portuguese); its
// drawing on the bench's Try it (#5636, #8372: the board alone, as the bench draws it): a USB stick drawn as the real
// board (its size, parts and silkscreen; LED D1..D4 red around D5 green), its LEDs lit
// by the design at its PCF's pins (its switches and buttons on its headers: the bench's logic switches wired to their pins), the drawing's silkscreen
// in Portuguese as on the board; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { tryOwnOnBench, boardArtOf, boardGeometry, boardArtTexts, benchLeds, wireHeaderSwitches, clickBenchPart } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the buttons on LED1..LED4, SW0 on LED5
const STICK = `library ieee; use ieee.std_logic_1164.all;
entity stick is
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(4 downto 0));
end stick;
architecture rtl of stick is
begin
  led <= sw(0) & btn;
end rtl;
`;

/** The project on `board` tried on the bench's drawing: its board's node. */
async function tryOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/stick.vhd': STICK }, top: 'stick' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  return tryOwnOnBench(page);
}
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const range = (n, f) => Array.from({ length: n }, (_, k) => f(k));
const MAKERS = /lattice|ftdi|micron|vishay|digilent/i;
const settled = (page, node, want) => page.waitFor((n, w) => {
  const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n);
  return JSON.stringify(ed.sim().boards()[p.id]?.leds?.slice(0, 5).map((v) => Math.round(v))) === w;
}, [node, JSON.stringify(want)], { what: `LEDs ${want}` });

// each board: its drawing's size (the stick alone), its five LEDs, no switch, button nor digit of its own (the + VGA's
// module on its Pmod J2 not drawn on the bench: the VGA boards of core/circuit-boards.js's VGA_BOARDS have it, #8372)
for (const [board, vga] of [['icestick', 0], ['icestick-vga', 0]]) {
  uiTest(`#6637 the ${board} drawn on the bench: its PCB, its LEDs`, E, async (page) => {
    const node = await tryOn(page, board, `Emu-${board}`);
    const g = await boardGeometry(page, node), art = await boardArtOf(page, node);
    assert.deepEqual([g.W, g.H], [1000, 236]);
    assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part^="an"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), art), [5, 0, 0, 0]);
    assert.equal(await page.eval((s) => document.querySelector(s).parentElement.querySelectorAll('.circ-vga').length, art), vga);
    noWarnings(page);
  });
}

uiTest('#6637 the iCEstick drawn as the real board on the bench: a USB stick, its parts where they are, its LEDs\' colours', E, async (page) => {
  const node = await tryOn(page, 'icestick', 'Emu-stick-real');
  const g = await boardGeometry(page, node), BH = 236;
  assert.deepEqual([g.W, g.H], [1000, BH]);
  // its power, on the USB plug (left end)
  assert.ok(g.power.x < 200 && g.power.y > 0 && g.power.y < BH, JSON.stringify(g.power));
  // LED D5 (led4) in the middle of D1..D4, as on the board: D1 over, D2 right, D3 under, D4 left of it; upright
  const [d1, d2, d3, d4, d5] = range(5, (k) => g[`led${k}`]);
  assert.ok(d2.x > d5.x && d4.x < d5.x && Math.abs(d2.y - d5.y) < 1 && Math.abs(d4.y - d5.y) < 1, 'D2, D4 beside D5');
  assert.ok(d1.y < d5.y && d3.y > d5.y && Math.abs(d1.x - d5.x) < 1 && Math.abs(d3.x - d5.x) < 1, 'D1, D3 over and under D5');
  assert.ok([d1, d2, d3, d4, d5].every((d) => d.y > 0 && d.y < BH && d.x > 750 && d.x < 880 && d.h > d.w));
  // the LEDs' colours: D1..D4 red, D5 green (lit to be seen: SW0 and the buttons on: the bench's switches on their pins)
  const sw = await wireHeaderSwitches(env, page, node, ['sw<0>', 'btn<0>', 'btn<1>', 'btn<2>', 'btn<3>']);
  for (const id of Object.values(sw)) await clickBenchPart(page, id);
  await settled(page, node, [1, 1, 1, 1, 1]);
  const art = await boardArtOf(page, node);
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on`).length === 5, [art], { what: 'the five LEDs drawn lit' });
  assert.deepEqual(await page.eval((s) => [0, 1, 2, 3, 4].map((k) => document.querySelector(`${s} [data-part="led${k}"]`).getAttribute('class').match(/circ-bd-(red|green|blue|yellow|orange|white)\b/)?.[1]), art),
    ['red', 'red', 'red', 'red', 'green']);
  const xs = await boardArtTexts(page, node);
  for (const t of ['iCE40HX1K', 'TQ144', 'FT2232H', 'FLASH', 'U1', 'U2', 'U3', 'U4', 'U6', 'X1', 'J1', 'J2', 'J3', 'J4', 'D1', 'D5', 'D6', '119-112,GND,3.3V', '44,45,47,48,56,60-62,GND,3.3V', 'TP1 3.3V'])
    assert.ok(t in xs, t);
  assert.ok(xs.J4[0] < xs.FT2232H[0] && xs.FT2232H[0] < xs.iCE40HX1K[0] && xs.iCE40HX1K[0] < xs.D1[0] && xs.D1[0] < xs.J2[0] && xs.J2[0] < xs.U4[0] && xs.J1[1] < xs.J3[1]);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t) && t !== 'FT2232H'), []);
  noWarnings(page);
});

uiTest('#6637 the iCEstick tried on the bench: its PCF\'s pins, the buttons on LED1..LED4, SW0 on LED5', E, async (page) => {
  const node = await tryOn(page, 'icestick', 'Emu-stick-run');
  // (its switches and buttons on its headers: the bench's logic switches wired to their pins, J1's and J3's)
  const sw = await wireHeaderSwitches(env, page, node, ['sw<0>', 'btn<2>']);
  // (BTN0, BTN1 and BTN3 with nothing wired: 1, their pull-ups, active low on the header, #9752; the two wired read their switch, off 0)
  await settled(page, node, [1, 1, 0, 1, 0]);
  await clickBenchPart(page, sw['btn<2>']);
  await settled(page, node, [1, 1, 1, 1, 0]);
  await clickBenchPart(page, sw['sw<0>']);
  await settled(page, node, [1, 1, 1, 1, 1]);
  assert.deepEqual((await benchLeds(page, node)).slice(0, 5), [1, 1, 1, 1, 1]);
  noWarnings(page);
});

uiTest('#6637 the iCEstick in Portuguese: its drawing\'s silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const node = await tryOn(page, 'icestick', 'Emu-pt-icestick');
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
uiTest('#6637 New Project offers the iCEstick: its HX1K in TQ144, the device\'s fields locked; in English and in Portuguese, no warnings', E, async (page) => {
  for (const [lang, l] of Object.entries(NP)) {
    await page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, lang);
    await page.menu(l.file, l.item);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
    await page.click('.dlg-overlay .kind-card[data-start=single] input');
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
    await page.fill('.dlg-overlay .wiz-main input[type=text]', `Stick_${lang}`);
    const got = await page.eval((label) => {
      const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find((x) => x.textContent === label)?.nextElementSibling;
      if (!s) return null;
      const options = [...s.options].filter((o) => /^icestick/.test(o.value)).map((o) => [o.value, o.textContent]);
      s.value = 'icestick'; s.dispatchEvent(new Event('change', { bubbles: true }));
      return { options, device: [...document.querySelectorAll('.dlg-overlay .wiz-pairs select')].map((x) => [x.value, x.disabled]) };
    }, l.board);
    assert.ok(got, `${lang}: ${l.board}`);
    assert.deepEqual(got.options, [['icestick', 'Lattice iCEstick'], ['icestick-vga', 'Lattice iCEstick + VGA']], lang);
    assert.deepEqual(got.device, [['ice40', true], ['ice40hx1k', true], ['tq144', true], ['', true]], lang);
    await page.dialogButton(l.next);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent), /Lattice iCEstick\n/, lang);
    await page.dialogButton(l.finish);
    await page.waitNoDialog();
    await page.waitFor((n) => window.Silinx.project?.name === n, [`Stick_${lang}`], { what: 'the project' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device]), ['icestick', { family: 'ice40', part: 'ice40hx1k', package: 'tq144', speed: '' }], lang);
  }
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual((await page.consoleText()).split('\n').filter((x) => /WARNING|ERROR/.test(x)), []);
});
