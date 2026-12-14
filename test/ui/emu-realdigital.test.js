// UI (#6643): the RealDigital Boolean Board and Urbana on the bench's Try it (#8372) drawn as the real boards (web/js/emulator-boolean.js,
// emulator-urbana.js, emulator-realdigital.js): black, LD15..LD0 over SW15..SW0 along the bottom edge, DISP1 and DISP2 (8
// digits, DISP2 the design's seg_d1 / dp_d1 / an_d1), the buttons and the RGB LEDs; the Boolean's Pmod+ headers on both
// edges, its power switch in its top-left corner; the Urbana's Pmod+ on its left edge, its power switch lying in its
// top-right corner; New Project's Spartan-7 boards; the silkscreen in Portuguese as on the board. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { folderBase } from '../../core/import-source.js';
import { tryOwnOnBench, stopBench, boardArtOf, boardGeometry, boardArtTexts } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the board's own parts: the switches on the LEDs, a button on each RGB LED's colours, "12345678" on the 8 digits
const DESIGN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity rd8 is
  port (clk : in std_logic; sw : in std_logic_vector(15 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(15 downto 0); rgb0, rgb1 : out std_logic_vector(2 downto 0);
        seg, seg_d1 : out std_logic_vector(6 downto 0); dp, dp_d1 : out std_logic; an, an_d1 : out std_logic_vector(3 downto 0));
end rd8;
architecture rtl of rd8 is
  type pats is array (0 to 7) of std_logic_vector(6 downto 0);   -- gfedcba: 1..8
  constant P : pats := ("0000110", "1011011", "1001111", "1100110", "1101101", "1111101", "0000111", "1111111");
  signal k : unsigned(2 downto 0) := (others => '0');
  signal q : unsigned(9 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then q <= q + 1; if q = 0 then k <= k + 1; end if; end if; end process;
  led <= sw; rgb0 <= btn(2 downto 0); rgb1 <= btn(3) & "00";
  seg <= not P(to_integer(k)) when k < 4 else (others => '1');
  seg_d1 <= not P(to_integer(k)) when k >= 4 else (others => '1');
  dp <= '1'; dp_d1 <= '1';
  gen: for i in 0 to 3 generate
    an(i) <= '0' when to_integer(k) = 3 - i else '1';
    an_d1(i) <= '0' when to_integer(k) = 7 - i else '1';
  end generate;
end rtl;
`;

/** `board` with the design tried on the bench's drawing: its board's node and its drawing's selector. */
async function tryOn(page, board, name) {
  // (its file in the board's folder, #7200)
  const file = `${folderBase(board)}/src/rd8.vhd`;
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { [file]: DESIGN }, top: 'rd8' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page);
  return { node, sel: await boardArtOf(page, node) };
}
const silkOf = (page, sel) => page.eval((s) => [...document.querySelectorAll(`${s} .circ-bd-silk`)].map((e) => e.textContent), sel);
const pcbColour = (page, sel) => page.eval((s) => document.querySelector(`${s} .emu-pcb-art linearGradient stop`).getAttribute('stop-color'), sel);
const counts = (page, sel) => page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part="power"]', '[data-part^="an"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), sel);
// the makers' names and logos, which the drawings do not show: the boards' and parts' names only
const MAKERS = /xilinx|amd|real ?digital|ftdi|nordic|issi/i;
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
const appWarnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /WARNING|ERROR/.test(l)));
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
// the 8 digits' lit segments (a..g), DISP1's AN3..AN0 then DISP2's, once the scan has gone round
const DIGITS = ['an3', 'an2', 'an1', 'an0', 'an_d1_3', 'an_d1_2', 'an_d1_1', 'an_d1_0'];
// (a segment's opacity: 0.08 dark, 1 lit; web/js/emulator.js makeDigit)
const litDigits = (page, sel) => page.eval((s, ds) => ds.map((d) => [...document.querySelectorAll(`${s} [data-part="${d}"] path`)].filter((p) => +p.getAttribute('opacity') > 0.5).length), sel, DIGITS);

// each widget at the centre of its place (web/js/emulator-boolean.js booleanPlaces, emulator-urbana.js urbanaPlaces: x its
// centre, y its top): the LEDs, the switches, the digits and the buttons, by their parts' names
const PLACES = { boolean: ['/js/emulator-boolean.js', 'booleanPlaces'], urbana: ['/js/emulator-urbana.js', 'urbanaPlaces'] };
const placed = (page, id) => page.eval(async ([file, fn, id]) => {
  const board = (await (await fetch('/api/devices')).json()).boards.find((b) => b.id === id);
  const names = { led: (q) => `led${q.k}`, sw: (q) => `sw${q.k}`, btn: (q) => `btn${q.k}`, digit: (q) => q.part ?? `an${q.k}` };
  // (its LEDs, switches, buttons and digits; its RGB LEDs, places of their own resources since #8363, apart)
  return (await import(file))[fn](board).filter((q) => names[q.kind] && !(q.kind === 'led' && q.colour)).map((q) => [names[q.kind](q), q.x]);
}, [...PLACES[id], id]);

/** What both boards share: black, 16 LEDs over 16 switches along the bottom edge, 8 digits showing 1..8, the RGB LEDs. */
async function common(page, g, id, sel, node) {
  const places = await placed(page, id);
  assert.equal(places.length, 16 + 16 + 8 + 4);
  for (const [part, x] of places) assert.ok(Math.abs(g[part].x - x) < 1, `${id} ${part}: ${g[part].x} ${x}`);
  assert.equal(await pcbColour(page, sel), '#0d0d0d');
  assert.deepEqual(await counts(page, sel), [22, 16, 4, 1, 8]);   // (LD0..LD15 and the RGB LEDs' six; DISP1's and DISP2's digits)
  const sws = Array.from({ length: 16 }, (_, i) => `sw${15 - i}`), leds = sws.map((s) => s.replace('sw', 'led'));
  assert.ok(leftToRight(g, sws) && sws.every((s) => g[s].y > g.H * 0.85 && g[s].h > 1.5 * g[s].w), JSON.stringify(sws.map((s) => g[s])));
  for (let k = 0; k < 16; k++) assert.ok(Math.abs(g[`led${k}`].x - g[`sw${k}`].x) < 1 && g[`led${k}`].y < g[`sw${k}`].y, `led${k}`);
  assert.ok(leftToRight(g, leds));
  assert.ok(leftToRight(g, DIGITS) && DIGITS.every((d) => Math.abs(g[d].y - g.an0.y) < 1 && g[d].y < g.led0.y), JSON.stringify(DIGITS.map((d) => g[d])));
  for (const rgb of ['rgb0', 'rgb1']) assert.ok(leftToRight(g, ['red', 'green', 'blue'].map((c) => `${rgb}_${c}`)));
  // "1".."8" on the digits (the segments each lights: 2, 5, 5, 4, 5, 6, 3, 7)
  await page.waitFor((s, ds) => ds.every((d) => [...document.querySelectorAll(`${s} [data-part="${d}"] path`)].some((p) => +p.getAttribute('opacity') > 0.5)), [sel, DIGITS], { what: 'the 8 digits lit' });
  assert.deepEqual(await litDigits(page, sel), [2, 5, 5, 4, 5, 6, 3, 7]);
  const xs = await boardArtTexts(page, node);
  for (const t of ['SPARTAN-7', 'XC7S50', 'DISP1', 'DISP2', 'RGB0', 'RGB1', 'PROG', 'HDMI', 'POT', 'BLE']) assert.ok(t in xs, t);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  assert.deepEqual(await appWarnings(page), []);
  noWarnings(page);
  return xs;
}

uiTest('#6643 the Boolean drawn as the real board on the bench: black, its power switch top left, its Pmod+ on both edges, DISP1 and DISP2, its buttons in a square right of them', E, async (page) => {
  await page.setViewport(1440, 1000);
  const { node, sel } = await tryOn(page, 'boolean', 'Emu-boolean');
  await page.screenshot(`${env.shotDir}/emu-boolean.png`);
  const g = await boardGeometry(page, node);
  assert.deepEqual([g.W, g.H], [1000, 700]);   // (5 x 3.5 inches)
  // SW16, upright, in the top-left corner
  assert.ok(g.power.x < g.W * 0.15 && g.power.y < g.H * 0.15 && g.power.h > 2 * g.power.w, JSON.stringify(g.power));
  // BTN0 BTN1 over BTN2 BTN3, right of DISP2; RGB0 over RGB1 right of them
  assert.ok(leftToRight(g, ['an_d1_0', 'btn0', 'btn1', 'rgb0_green']) && leftToRight(g, ['btn2', 'btn3']) && g.btn0.y < g.btn2.y && Math.abs(g.btn0.x - g.btn2.x) < 1 && g.rgb0_green.y < g.rgb1_green.y);
  const xs = await common(page, g, 'boolean', sel, node);
  for (const t of ['Boolean', 'SW16', 'J13', 'J15', 'IC7', 'SERVO', 'PMODA', 'PMODB', 'PMODC', 'PMODD', 'EXTP', 'AUDIO']) assert.ok(t in xs, t);
  // PMODB over PMODA on the left edge, PMODC over PMODD on the right
  assert.ok(xs.PMODB[0] < 100 && xs.PMODA[0] < 100 && xs.PMODB[1] < xs.PMODA[1] && xs.PMODC[0] > 900 && xs.PMODC[1] < xs.PMODD[1], JSON.stringify(xs));
  const silk = await silkOf(page, sel);
  assert.deepEqual(silk.slice(0, 4), ['LD15(A4)', 'SW15(K1)', 'LD14(B4)', 'SW14(K2)']);
  assert.ok(silk.includes('AN0(D5)') && silk.includes('AN0(H3)') && silk.includes('BTN0(J2)') && silk.includes('BTN3(J1)'), JSON.stringify(silk));
});

uiTest('#6643 #8452 the Urbana drawn as the real board on the bench: black, its power switch lying top right, its Pmod+ on its left edge, BTN3 BTN2 RGB1 RGB0 BTN1 BTN0 in a row', E, async (page) => {
  await page.setViewport(1440, 1000);
  const { node, sel } = await tryOn(page, 'urbana', 'Emu-urbana');
  await page.screenshot(`${env.shotDir}/emu-urbana.png`);
  const g = await boardGeometry(page, node);
  assert.deepEqual([g.W, g.H], [1100, 1120]);
  // SW16, lying, in the top-right corner
  assert.ok(g.power.x > g.W * 0.85 && g.power.y < g.H * 0.15 && g.power.w > g.power.h, JSON.stringify(g.power));
  // the buttons and the RGB LEDs in a row under the digits
  assert.ok(leftToRight(g, ['btn3', 'btn2', 'rgb1_green', 'rgb0_green', 'btn1', 'btn0']) && ['btn3', 'btn2', 'btn1', 'btn0'].every((b) => g[b].y > g.an0.y && g[b].y < g.led0.y));
  const xs = await common(page, g, 'urbana', sel, node);
  for (const t of ['Urbana', 'SW16', 'SD CARD', 'USB', 'HOST', 'DDR3', 'SERVOS', 'JSTICK', 'PMODA', 'PMODB', 'MIC', 'EXTPWR']) assert.ok(t in xs, t);
  assert.ok(xs.PMODB[0] < 60 && xs.PMODB[1] < xs.PMODA[1], JSON.stringify([xs.PMODA, xs.PMODB]));
  const silk = await silkOf(page, sel);
  assert.deepEqual(silk.slice(0, 4), ['LD15(G17)', 'SW15(A8)', 'LD14(E18)', 'SW14(B7)']);
  assert.ok(silk.includes('AN0(G6)') && silk.includes('AN0(E4)') && silk.includes('BTN0(J2)') && silk.includes('BTN3(H2)'), JSON.stringify(silk));
});

uiTest('#6643 New Project: the Boolean and the Urbana among the boards, a Spartan-7, Vivado\'s', E, async (page) => {
  const boards = await page.eval(async () => (await (await fetch('/api/devices')).json()).boards.filter((b) => b.vendor === 'RealDigital').map((b) => [b.id, b.name, b.device.part, b.device.speed]));
  assert.deepEqual(boards, [['boolean', 'RealDigital Boolean Board', 'xc7s50', '-1'], ['urbana', 'RealDigital Urbana', 'xc7s50', '-2']]);
  noWarnings(page);
});

uiTest('#6643 the Boolean and the Urbana in Portuguese: the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  for (const board of ['boolean', 'urbana']) {
    const { node, sel } = await tryOn(page, board, `Emu-pt-${board}`);
    await setLang('en');
    const art = await boardArtTexts(page, node), silk = await silkOf(page, sel);
    await setLang('pt');
    await page.waitFor(() => document.documentElement.lang === 'pt');
    assert.deepEqual(await boardArtTexts(page, node), art, `${board}: the art`);
    assert.deepEqual(await silkOf(page, sel), silk, `${board}: the silkscreen`);
    await setLang('en');
    await stopBench(page);
  }
  noWarnings(page);
});
