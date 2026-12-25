// UI: the MachXO2's and MachXO3's boards on the bench's Try it (#6184, #5636, #8372: the board alone, as the bench draws
// it): the STEP-MXO2 V1.1 and Lattice's MachXO3LF Starter Kit drawn as the real boards (their sizes, parts and silkscreen;
// the board's own LEDs, switches and buttons where they are), the + VGA's modules, the drawings' silkscreen in Portuguese
// as on the board; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { tryOwnOnBench, stopBench, boardArtOf, boardGeometry, boardArtTexts, clickOnBoard } from './try-device.js';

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

/** The project on `board` tried on the bench's drawing: its board's node. */
async function tryOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/blink.vhd': BLINK }, top: 'blink' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  return tryOwnOnBench(page);
}
const silkOf = (page, sel) => page.eval((s) => [...document.querySelectorAll(`${s} .circ-bd-silk`)].map((e) => e.textContent), sel);
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
const topToBottom = (g, names) => names.every((n, i) => !i || g[names[i - 1]].y < g[n].y);
const range = (n, f) => Array.from({ length: n }, (_, k) => f(k));

// each board: its drawing's size (the board alone), its own LEDs, switches, buttons and digits; the + VGA's module
for (const [board, size, parts, vga] of [['step-mxo2', [1040, 360], [8, 0, 2, 0], 0], ['step-mxo2-vga', [1040, 360], [8, 0, 2, 0], 1],
  ['machxo3-sk', [762, 762], [8, 4, 1, 0], 0], ['machxo3-sk-vga', [762, 762], [8, 4, 1, 0], 1]]) {
  uiTest(`#6184 the ${board} drawn on the bench: its PCB, its own LEDs, switches and buttons, its VGA module`, E, async (page) => {
    const node = await tryOn(page, board, `Emu-${board}`);
    const g = await boardGeometry(page, node), art = await boardArtOf(page, node);
    assert.deepEqual([g.W, g.H], size);
    assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part^="an"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), art), parts);
    assert.equal(await page.eval((s) => document.querySelector(s).parentElement.querySelectorAll('.circ-vga').length, art), vga);
    noWarnings(page);
  });
}

uiTest('#6184 the STEP-MXO2 V1.1 drawn as the real board on the bench: its parts where they are', E, async (page) => {
  const node = await tryOn(page, 'step-mxo2', 'Emu-stp-real');
  const g = await boardGeometry(page, node), BH = 360;
  assert.deepEqual([g.W, g.H], [1040, BH]);   // (52 x 18 mm at 20 px a mm)
  // the power by the micro USB (left end); the RGB LEDs LED1 over LED2, then K1 over K2, LD1 over LD2, left to right
  assert.ok(g.power.x < 120 && g.power.y > 0 && g.power.y < BH, JSON.stringify(g.power));
  assert.ok(g.led1_red.y < g.led2_red.y && leftToRight(g, ['led1_red', 'led1_green', 'led1_blue']) && g.btn_n0.y < g.btn_n1.y && g.led_n0.y < g.led_n1.y);
  assert.ok(leftToRight(g, ['power', 'led1_red', 'btn_n0', 'led_n0']));
  const xs = await boardArtTexts(page, node);
  for (const t of ['STEP V1.1', 'MachXO2', 'LCMXO2-1200HC', 'J1', 'LD3', 'LED1', 'LED2', 'K1', 'K2', 'LD1', 'LD2', 'P1', 'P2', 'P3', 'GND', 'SI', 'SCL', 'SDA', '29', '3.3V', 'GPIO[1:29]']) assert.ok(t in xs, t);
  assert.ok(xs.J1[0] < xs.MachXO2[0] && xs.MachXO2[0] < xs.P3[0] && xs.P1[1] < xs.P2[1]);
  noWarnings(page);
});

uiTest('#6184 the MachXO3LF Starter Kit drawn as the real board on the bench: its parts where they are', E, async (page) => {
  const node = await tryOn(page, 'machxo3-sk', 'Emu-mx3-real');
  const g = await boardGeometry(page, node), BH = 762;
  assert.deepEqual([g.W, g.H], [762, BH]);   // (3 x 3 in at 10 px a mm)
  // the power by J2 (left edge); D9..D2 down the right edge, SW2's positions 4..1 under them, SW1 under SW2 (#10763)
  assert.ok(g.power.x < 150 && g.power.y > BH / 2 && g.power.y < BH, JSON.stringify(g.power));
  const leds = range(8, (k) => `led_n${k}`), dips = range(4, (k) => `sw_n${k}`);
  assert.ok(topToBottom(g, leds) && leds.every((n) => Math.abs(g[n].x - g.led_n0.x) < 1 && g[n].x > 0.9 * g.W));
  assert.ok(topToBottom(g, ['led_n7', ...[...dips].reverse(), 'btn_n0']) && dips.every((n) => g[n].w > 2 * g[n].h));   // (their sliders across)
  assert.deepEqual(await silkOf(page, await boardArtOf(page, node)), range(8, (k) => `D${2 + k}`));
  const xs = await boardArtTexts(page, node);
  for (const t of ['MachXO3LF Starter Kit', 'MachXO3', 'LCMXO3LF-6900C', 'FTDI', '12MHz', 'J1', 'J2', 'J3', 'J4', 'J6', 'J7', 'J8', 'D1', 'SW1', 'SW2', 'U5', 'X1', 'PROTOTYPE AREA']) assert.ok(t in xs, t);
  assert.deepEqual(Object.keys(xs).filter((t) => /lattice/i.test(t)), [], 'no maker\'s name (#8956)');
  assert.ok(xs.J3[1] < xs.J4[1] && xs.J4[1] < xs.J6[1] && xs.J6[1] < xs.J8[1] && xs.FTDI[0] < xs.MachXO3[0] && xs.J2[0] < xs.FTDI[0]);
  noWarnings(page);
});

uiTest('#6184 the MachXO3L kit\'s variant on the bench: its FPGA and its name the MachXO3L\'s', E, async (page) => {
  await makeProject(env, { name: 'Emu-mx3l', board: 'machxo3-sk', device: resolveBoard('machxo3-sk', { variant: 'l' }).device, files: { 'src/blink.vhd': BLINK }, top: 'blink' });
  await page.openProject('Emu-mx3l');
  await page.eval(() => window.SilinxApp.regenerateUcf());
  const node = await tryOwnOnBench(page);
  const xs = await boardArtTexts(page, node);
  assert.ok('MachXO3L Starter Kit' in xs && 'LCMXO3L-6900C' in xs, Object.keys(xs).join(' | '));
});

// (#10328: they read as on and a click did nothing; closed reads 0, an LED lit at 0: each switch on lights its LED)
uiTest('#10328 the DIP switches of the MachXO3LF Starter Kit, the CrossLink-NX Evaluation Board and the Elbert V2: off in Try it, turned by a click', E, async (page) => {
  for (const [board, sw, led, n, low] of [['machxo3-sk', 'sw_n', 'led_n', 4, true], ['crosslink-nx-evn', 'sw_n', 'led_n', 8, true], ['elbert-v2', 'dip', 'led', 8, false]]) {
    const vec = `std_logic_vector(${n - 1} downto 0)`;
    const text = `library ieee; use ieee.std_logic_1164.all;\nentity dips is port (${sw} : in ${vec}; ${led} : out ${vec}); end dips;\narchitecture rtl of dips is begin ${led} <= ${low ? '' : 'not '}${sw}; end rtl;\n`;
    const name = `Dips-${board}`;
    await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/dips.vhd': text }, top: 'dips' });
    await page.openProject(name);
    assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
    const art = await boardArtOf(page, await tryOwnOnBench(page));
    const until = (leds) => page.waitFor((s, l) => [...document.querySelectorAll(`${s} rect.circ-bd-on`)].map((e) => e.dataset.part).sort().join() === l, [art, [...leds].sort().join()], { what: `${board}: ${leds.join() || 'no LED'} lit`, timeout: 30000 });
    // (one turned: its LED alone, so the others read as off)
    await clickOnBoard(page, art, `${sw}0`);
    await until([`${led}0`]);
    await clickOnBoard(page, art, `${sw}${n - 1}`);
    await until([`${led}0`, `${led}${n - 1}`]);
    await clickOnBoard(page, art, `${sw}0`);
    await clickOnBoard(page, art, `${sw}${n - 1}`);
    await until([]);
    await stopBench(page);
  }
  noWarnings(page);
}, { timeout: 240000 });

uiTest('#6184 the STEP-MXO2 and the MachXO3LF Starter Kit in Portuguese: the drawings\' silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  for (const board of ['step-mxo2', 'machxo3-sk']) {
    const node = await tryOn(page, board, `Emu-pt-${board}`);
    await setLang('en');
    const en = await boardArtTexts(page, node), silk = await silkOf(page, await boardArtOf(page, node));
    await setLang('pt');
    await page.waitFor(() => document.documentElement.lang === 'pt');
    assert.deepEqual(await boardArtTexts(page, node), en, `${board}: the art`);
    assert.deepEqual(await silkOf(page, await boardArtOf(page, node)), silk, `${board}: the silkscreen`);
    await setLang('en');
    await stopBench(page);
  }
  noWarnings(page);
});
