// UI: the Board Emulator's drawings of the MachXO2's and MachXO3's boards (#6184, #5636): the STEP-MXO2 V1.1 and Lattice's
// MachXO3LF Starter Kit drawn as the real boards (their sizes, parts and silkscreen; the board's own LEDs, switches and
// buttons where they are; the breadboard's, each on its pin's side), their controls each what is at its centre, the
// drawings in Portuguese (the controls' tips translated, the silkscreen as on the board); no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { openBoardEmulator } from './board-emulator.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// a counter on the breadboard's 8 LEDs
const BLINK = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity blink is
  port (clk : in std_logic; led : out std_logic_vector(7 downto 0));
end blink;
architecture rtl of blink is
  signal q : unsigned(31 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then q <= q + 1; end if;
  end process;
  led <= std_logic_vector(q(31 downto 24));
end rtl;
`;

async function emulatorOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/blink.vhd': BLINK }, top: 'blink' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/blink.vhd'));
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
}
/** The board's parts ([data-part]) in the board's own units: { W, H, name: { x, y, w, h } } (x, y: the centre). */
const geometry = (page) => page.eval(() => {
  const pcb = document.querySelector('.emu-pcb'), r0 = pcb.getBoundingClientRect(), k = pcb.offsetWidth / r0.width;
  const g = { W: pcb.offsetWidth, H: pcb.offsetHeight };
  for (const el of pcb.querySelectorAll('[data-part]')) {
    const r = el.firstElementChild.getBoundingClientRect();
    g[el.dataset.part] = { x: (r.x + r.width / 2 - r0.x) * k, y: (r.y + r.height / 2 - r0.y) * k, w: r.width * k, h: r.height * k };
  }
  return g;
});
const artTexts = (page) => page.eval(() => Object.fromEntries([...document.querySelectorAll('.emu-pcb-art text')].map((t) => [t.textContent, [+t.getAttribute('x'), +t.getAttribute('y')]])));
const silkOf = (page, cls) => page.eval((c) => [...document.querySelectorAll(`.emu-pcb .${c}`)].map((e) => e.textContent), cls);
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
const topToBottom = (g, names) => names.every((n, i) => !i || g[names[i - 1]].y < g[n].y);
const range = (n, f) => Array.from({ length: n }, (_, k) => f(k));

// each board: its drawing's size, its LEDs, switches, buttons and digits
for (const [board, size, parts] of [['step-mxo2', [1040, 850], [16, 4, 6, 4]], ['step-mxo2-vga', [1040, 850], [16, 4, 6, 0]],
  ['machxo3-sk', [762, 1062], [16, 12, 5, 4]], ['machxo3-sk-vga', [762, 1062], [16, 12, 5, 0]]]) {
  uiTest(`#6184 the ${board} drawn: its PCB, LEDs, switches, buttons and digits; each control what is at its centre`, E, async (page) => {
    await emulatorOn(page, board, `Emu-${board}`);
    assert.deepEqual(await page.eval(() => {
      const pcb = document.querySelector('.emu-pcb');
      return [[pcb.offsetWidth, pcb.offsetHeight], ['.emu-led', '.emu-sw', '.emu-btn', '.emu-pcb svg[viewBox="0 0 44 64"]'].map((s) => document.querySelectorAll(s).length)];
    }), [size, parts]);
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-pcb .emu-btn, .emu-pcb .emu-sw, .emu-pcb .emu-power')].filter((c) => {
      c.scrollIntoView({ block: 'center', inline: 'center' });
      const r = c.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(at === c || c.contains(at));
    }).map((c) => c.title)), []);
    noWarnings(page);
  });
}

uiTest('#6184 the STEP-MXO2 V1.1 drawn as the real board: its parts where they are, the breadboard on its header\'s rows', E, async (page) => {
  await emulatorOn(page, 'step-mxo2', 'Emu-stp-real');
  const g = await geometry(page), T = 240, BH = 360;
  assert.deepEqual([g.W, g.H], [1040, T + BH + 250]);   // (52 x 18 mm at 20 px a mm, the breadboard over and under it)
  // the emulator's power switch by the micro USB (left end); the RGB LEDs LED1 over LED2, then K1 over K2, LD1 over LD2, left to right
  assert.ok(g.power.x < 120 && g.power.y > T && g.power.y < T + BH, JSON.stringify(g.power));
  assert.ok(g.led1_red.y < g.led2_red.y && leftToRight(g, ['led1_red', 'led1_green', 'led1_blue']) && g.btn_n0.y < g.btn_n1.y && g.led_n0.y < g.led_n1.y);
  assert.ok(leftToRight(g, ['power', 'led1_red', 'btn_n0', 'led_n0']));
  // over the board, LD0..LD7, SW0..SW3, BTN0 over their pins (P1's GPIO1..13), left to right; under it BTN1..BTN3 and the display
  const over = [...range(8, (k) => `led${k}`), ...range(4, (k) => `sw${k}`), 'btn0'];
  assert.ok(leftToRight(g, over) && over.every((n) => g[n].y < T), JSON.stringify(over.map((n) => g[n])));
  assert.ok(['btn1', 'btn2', 'btn3', 'an0', 'an3'].every((n) => g[n].y > T + BH) && g.btn1.x > g.btn3.x && leftToRight(g, ['an3', 'an2', 'an1', 'an0']));
  assert.deepEqual(await silkOf(page, 'stp-silk'), [...range(8, (k) => `LD${7 - k}`), ...range(4, (k) => `SW${3 - k}`), 'BTN3', 'BTN2', 'BTN1', 'BTN0', 'AN3', 'AN2', 'AN1', 'AN0']);
  const xs = await artTexts(page);
  for (const t of ['STEP V1.1', 'MachXO2', 'LCMXO2-1200HC', 'J1', 'LD3', 'LED1', 'LED2', 'K1', 'K2', 'LD1', 'LD2', 'P1', 'P2', 'P3', 'GND', 'SI', 'SCL', 'SDA', '29', '3.3V', 'GPIO[1:29]', 'BREADBOARD']) assert.ok(t in xs, t);
  assert.ok(xs.J1[0] < xs.MachXO2[0] && xs.MachXO2[0] < xs.P3[0] && xs.P1[1] < xs.P2[1]);
  noWarnings(page);
});

uiTest('#6184 the MachXO3LF Starter Kit drawn as the real board: its parts where they are, the breadboard on J6 and J8', E, async (page) => {
  await emulatorOn(page, 'machxo3-sk', 'Emu-mx3-real');
  const g = await geometry(page), BH = 762;
  assert.deepEqual([g.W, g.H], [762, BH + 300]);   // (3 x 3 in at 10 px a mm, the breadboard under it)
  // the power switch by J2 (left edge); D9..D2 down the right edge, SW2's positions 1..4 under them, SW1 under SW2
  assert.ok(g.power.x < 150 && g.power.y > BH / 2 && g.power.y < BH, JSON.stringify(g.power));
  const leds = range(8, (k) => `led_n${k}`), dips = range(4, (k) => `sw_n${k}`);
  assert.ok(topToBottom(g, leds) && leds.every((n) => Math.abs(g[n].x - g.led_n0.x) < 1 && g[n].x > 0.9 * g.W));
  assert.ok(topToBottom(g, [...dips, 'btn_n0']) && g.sw_n0.y > g.led_n7.y && dips.every((n) => g[n].w > 2 * g[n].h));   // (their sliders across)
  // the breadboard under it: LD0..LD7 over SW0..SW7, BTN0..BTN3 under them, the display on the right
  for (let k = 0; k < 8; k++) assert.ok(Math.abs(g[`led${k}`].x - g[`sw${k}`].x) < 1 && g[`led${k}`].y < g[`sw${k}`].y && g[`led${k}`].y > BH, `LD${k} over SW${k}`);
  assert.ok(leftToRight(g, range(8, (k) => `led${k}`)) && leftToRight(g, range(4, (k) => `btn${k}`)) && g.btn0.y > g.sw0.y && leftToRight(g, ['sw7', 'an3', 'an2', 'an1', 'an0']));
  assert.deepEqual(await silkOf(page, 'mx3-silk'), [...range(8, (k) => `D${2 + k}`), ...range(8, (k) => [`LD${7 - k}`, `SW${7 - k}`]).flat(), 'BTN3', 'BTN2', 'BTN1', 'BTN0', 'AN3', 'AN2', 'AN1', 'AN0']);
  const xs = await artTexts(page);
  for (const t of ['LATTICE', 'MachXO3LF Starter Kit', 'MachXO3', 'LCMXO3LF-6900C', 'FTDI', '12MHz', 'J1', 'J2', 'J3', 'J4', 'J6', 'J7', 'J8', 'D1', 'SW1', 'SW2', 'U5', 'X1', 'PROTOTYPE AREA', 'BREADBOARD']) assert.ok(t in xs, t);
  assert.ok(xs.J3[1] < xs.J4[1] && xs.J4[1] < xs.J6[1] && xs.J6[1] < xs.J8[1] && xs.FTDI[0] < xs.MachXO3[0] && xs.J2[0] < xs.FTDI[0]);
  noWarnings(page);
});

uiTest('#6184 the MachXO3L kit\'s variant: its FPGA and its name the MachXO3L\'s', E, async (page) => {
  await makeProject(env, { name: 'Emu-mx3l', board: 'machxo3-sk', device: resolveBoard('machxo3-sk', { variant: 'l' }).device, files: { 'src/blink.vhd': BLINK }, top: 'blink' });
  await page.openProject('Emu-mx3l');
  await page.eval(() => window.SilinxApp.regenerateUcf());
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
  const xs = await artTexts(page);
  assert.ok('MachXO3L Starter Kit' in xs && 'LCMXO3L-6900C' in xs, Object.keys(xs).join(' | '));
});

uiTest('#6184 the STEP-MXO2 and the MachXO3LF Starter Kit in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  for (const [board, cls] of [['step-mxo2', 'stp-silk'], ['machxo3-sk', 'mx3-silk']]) {
    await emulatorOn(page, board, `Emu-pt-${board}`);
    await setLang('en');
    const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
    const silk = await silkOf(page, cls);
    await setLang('pt');
    const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
    assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/]), [], board);
    assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), `${board}: ${pt.filter((t) => t.startsWith('@')).slice(0, 3)}`);
    assert.deepEqual(await silkOf(page, cls), silk, `${board}: the silkscreen`);
    await setLang('en');
    await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('emulator')));
  }
  noWarnings(page);
});
