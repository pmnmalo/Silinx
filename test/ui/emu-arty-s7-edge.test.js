// UI (#6750): the Board Emulator's Arty S7 and EDGE Spartan 6 drawn as the real boards (web/js/emulator-arty-s7.js,
// emulator-edge-spartan6.js): the Arty S7 white, its Pmods JA..JD along its top edge, LD5..LD2 and the RGB LEDs LD1 and
// LD0, SW2..SW0 and BTN3..BTN0 along its bottom edge, the emulator's power switch by its jack; the EDGE green, its power
// switch SW3 lying in its top-left corner, its 4 digits, its 8 LEDs D9..D2 over the right half of its 16 slide
// switches, its five buttons in a cross, its J5 on its right edge; each control what is at its centre; in Portuguese.
// No warnings.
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

// each board's own parts: a counter on the LEDs, the switches and buttons on the others
const ARTY = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity as7 is
  port (clk : in std_logic; sw : in std_logic_vector(2 downto 0); btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(3 downto 0); led0_rgb, led1_rgb : out std_logic_vector(2 downto 0));
end as7;
architecture rtl of as7 is
  signal q : unsigned(23 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then q <= q + 1; end if; end process;
  led <= std_logic_vector(q(23 downto 22)) & sw(1 downto 0);
  led0_rgb <= btn(2 downto 0); led1_rgb <= sw(2) & btn(3) & '0';
end rtl;
`;
const EDGE = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity es6 is
  port (clk : in std_logic; sw : in std_logic_vector(15 downto 0); btn : in std_logic_vector(4 downto 0);
        led : out std_logic_vector(7 downto 0); seg : out std_logic_vector(6 downto 0); dp : out std_logic; an : out std_logic_vector(3 downto 0));
end es6;
architecture rtl of es6 is
  signal q : unsigned(23 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then q <= q + 1; end if; end process;
  led <= (sw(7 downto 0) xor sw(15 downto 8)) or std_logic_vector(q(23 downto 16));
  seg <= not ("00" & btn); dp <= '1'; an <= "0001";
end rtl;
`;
const DESIGN = { 'arty-s7': ['arty_s7/src/as7.vhd', ARTY, 'as7'], 'edge-spartan6': ['edge_spartan6/src/es6.vhd', EDGE, 'es6'] };

/** The emulator open on `board` with its design. */
async function emulatorOn(page, board, name) {
  const [file, text, top] = DESIGN[board];
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { [file]: text }, top });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
}
/** The board's parts ([data-part]) in the board's own units (the view may scale it): { W, H, name: { x, y, w, h } }. */
const geometry = (page) => page.eval(() => {
  const pcb = document.querySelector('.doc:not([hidden]) .emu-pcb'), r0 = pcb.getBoundingClientRect(), k = pcb.offsetWidth / r0.width;
  const g = { W: pcb.offsetWidth, H: pcb.offsetHeight };
  for (const el of pcb.querySelectorAll('[data-part]')) {
    const r = el.firstElementChild.getBoundingClientRect();
    g[el.dataset.part] = { x: (r.x + r.width / 2 - r0.x) * k, y: (r.y + r.height / 2 - r0.y) * k, w: r.width * k, h: r.height * k };
  }
  return g;
});
const artTexts = (page) => page.eval(() => Object.fromEntries([...document.querySelectorAll('.doc:not([hidden]) .emu-pcb-art text')].map((t) => [t.textContent, [+t.getAttribute('x'), +t.getAttribute('y')]])));
const silkOf = (page, cls) => page.eval((c) => [...document.querySelectorAll(`.doc:not([hidden]) .emu-pcb .${c}`)].map((e) => e.textContent), cls);
const pcbColour = (page) => page.eval(() => document.querySelector('.doc:not([hidden]) .emu-pcb-art linearGradient stop').getAttribute('stop-color'));
const counts = (page) => page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn', '.emu-power', 'svg[viewBox="0 0 44 64"]'].map((s) => document.querySelectorAll(`.doc:not([hidden]) .emu-pcb ${s}`).length));
// the makers' names, which the drawings do not show (nor their logos): the boards' and parts' names only
const MAKERS = /xilinx|digilent|micron|analog devices|ftdi|winbond/i;
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
// the app's console: no warning of the flow (the design compiled, every port on the board)
const appWarnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /WARNING|ERROR/.test(l)));
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
// each control is what is at its centre (no label, no other part over it)
const missed = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-pcb .emu-btn, .doc:not([hidden]) .emu-pcb .emu-sw, .doc:not([hidden]) .emu-pcb .emu-power')].filter((c) => {
  c.scrollIntoView({ block: 'center', inline: 'center' });
  const r = c.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !(at === c || c.contains(at));
}).map((c) => c.title));

uiTest('#6750 the Arty S7 drawn as the real board: white, JA..JD along its top edge, LD5..LD2, LD1 and LD0, SW2..SW0 and BTN3..BTN0 along its bottom edge', E, async (page) => {
  await page.setViewport(1440, 1000);
  await emulatorOn(page, 'arty-s7', 'Emu-arty-s7');
  await page.screenshot(`${env.shotDir}/emu-arty-s7.png`);
  const g = await geometry(page);
  assert.deepEqual([g.W, g.H], [860, 692]);   // (109.2 x 88 mm)
  assert.match(await pcbColour(page), /^#f[0-9a-f]{5}$/);   // (white)
  assert.deepEqual(await counts(page), [10, 3, 4, 1, 0]);   // (LD2..LD5 and the RGB LEDs' six; no digits)
  // no power switch on the board: the emulator's by the power jack (left edge, low), upright
  assert.ok(g.power.x < g.W * 0.2 && g.power.y > g.H * 0.7 && g.power.h > 2 * g.power.w, JSON.stringify(g.power));
  // LD5..LD2 (led3..led0), SW2..SW0, BTN3..BTN0 left to right in the bottom fifth
  const all = ['led3', 'led2', 'led1', 'led0', 'sw2', 'sw1', 'sw0', 'btn3', 'btn2', 'btn1', 'btn0'];
  assert.ok(leftToRight(g, all) && all.every((p) => g[p].y > g.H * 0.8), JSON.stringify(all.map((p) => g[p])));
  assert.ok(['sw2', 'sw1', 'sw0'].every((s) => g[s].h > 2 * g[s].w));
  // the RGB LEDs LD1 and LD0 (red, green, blue) under LD3 and LD2
  for (const [rgb, led] of [['ld1', 'led1'], ['ld0', 'led0']]) {
    const ps = ['red', 'green', 'blue'].map((c) => `${rgb}_${c}`);
    assert.ok(leftToRight(g, ps) && Math.abs(g[ps[1]].x - g[led].x) < 3 && g[ps[1]].y > g[led].y, rgb);
    assert.deepEqual(await page.eval((x) => x.map((p) => document.querySelector(`.doc:not([hidden]) [data-part="${p}"] .emu-led`).dataset.colour), ps), ['red', 'green', 'blue']);
  }
  const silk = await silkOf(page, 'as7-silk');
  assert.deepEqual(silk, ['LD5(H15)', 'LD4(E13)', 'LD3(F13)', 'LD2(E18)', 'BTN3(H13)', 'BTN2(J16)', 'BTN1(K16)', 'BTN0(G15)']);
  // the connectors: PROG, JA..JD, RESET along the top, left to right; J10, JP13, J12, POWER down the left edge; the shield
  // headers J3, J2 (top), J8, J6 (bottom)
  const xs = await artTexts(page);
  for (const t of ['ARTY', 'S7', 'SPARTAN-7', 'XC7S50', 'DDR3L', 'DONE', 'QSPI', 'CK_RST', 'J3', 'J2', 'J6', 'J8', 'J7', 'J4', 'I2C', 'SW3', 'SW0 (H14)', 'SW2 (G18)', 'LD1', 'LD0']) assert.ok(t in xs, t);
  assert.ok(['PROG', 'JA', 'JB', 'JC', 'JD', 'RESET'].every((t, i, a) => xs[t][1] < g.H * 0.05 && (!i || xs[a[i - 1]][0] < xs[t][0])), JSON.stringify(xs));
  assert.ok(['J10', 'JP13', 'J12', 'POWER'].every((t, i, a) => xs[t][0] < g.W * 0.15 && (!i || xs[a[i - 1]][1] < xs[t][1])));
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  assert.deepEqual(await missed(page), []);
  assert.deepEqual(await appWarnings(page), []);
  noWarnings(page);
});

uiTest('#6750 the EDGE Spartan 6 drawn as the real board: green, SW3 lying in its corner, its digits, D9..D2 over the right half of its 16 switches, its buttons in a cross, J5 on its right edge', E, async (page) => {
  await page.setViewport(1440, 1000);
  await emulatorOn(page, 'edge-spartan6', 'Emu-edge');
  await page.screenshot(`${env.shotDir}/emu-edge-spartan6.png`);
  const g = await geometry(page);
  assert.deepEqual([g.W, g.H], [928, 710]);
  assert.equal(await pcbColour(page), '#1e9a48');
  assert.deepEqual(await counts(page), [8, 16, 5, 1, 4]);
  // SW3, the board's power switch, lying in its top-left corner
  assert.ok(g.power.x < g.W * 0.1 && g.power.y < g.H * 0.25 && g.power.w > 2 * g.power.h, JSON.stringify(g.power));
  // sw15..sw0 left to right along the bottom edge, D9..D2 (led7..led0) over sw7..sw0
  const sws = Array.from({ length: 16 }, (_, i) => `sw${15 - i}`);
  assert.ok(leftToRight(g, sws) && sws.every((s) => g[s].y > g.H * 0.85 && g[s].h > 1.5 * g[s].w), JSON.stringify(sws.map((s) => g[s])));
  for (let k = 0; k < 8; k++) assert.ok(Math.abs(g[`led${k}`].x - g[`sw${k}`].x) < 1 && g[`led${k}`].y < g[`sw${k}`].y, `led${k}`);
  // digit3..digit0 left to right, left of the FPGA
  assert.ok(leftToRight(g, ['an3', 'an2', 'an1', 'an0']) && g.an0.x < g.W * 0.35, JSON.stringify(g.an0));
  // the buttons: PB3 top, PB4 left, PB2 centre, PB1 right, PB0 bottom
  assert.ok(leftToRight(g, ['btn4', 'btn2', 'btn1']) && g.btn3.y < g.btn2.y && g.btn0.y > g.btn2.y && Math.abs(g.btn3.x - g.btn2.x) < 1 && Math.abs(g.btn0.x - g.btn2.x) < 1);
  // the silkscreen: the connectors along the top edge, left to right; J5's pins named as the board prints them
  const xs = await artTexts(page);
  for (const t of ['EDGE', 'SPARTAN-6', 'XC6SLX9', 'SEVEN SEGMENT', 'J5', 'P75', 'P46', 'RESET', 'SW22', 'SW2', 'D14', 'D9', 'D2', 'P33', 'P1', 'P22', 'SW16', 'SW23', '2x16 LCD', 'TFT', 'JTAG']) assert.ok(t in xs, t);
  assert.ok(['USB PROG/UART', 'BLUETOOTH 4.0', 'VGA', 'WIFI', 'USB PS2'].every((t, i, a) => xs[t][1] < g.H * 0.25 && (!i || xs[a[i - 1]][0] < xs[t][0])), JSON.stringify(xs));
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  assert.deepEqual(await missed(page), []);
  assert.deepEqual(await appWarnings(page), []);
  noWarnings(page);
});

uiTest('#6750 the Arty S7 and the EDGE Spartan 6 in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  for (const board of ['arty-s7', 'edge-spartan6']) {
    await emulatorOn(page, board, `Emu-pt-${board}`);
    await setLang('en');
    const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
    const art = await artTexts(page);
    await setLang('pt');
    const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
    assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/]), [], board);   // (the design's ports on the parts: its names)
    assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), `${board}: ${pt.filter((t) => t.startsWith('@')).slice(0, 3)}`);
    assert.deepEqual(await artTexts(page), art, `${board}: the silkscreen`);
    await setLang('en');
    await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('emulator')));
  }
  noWarnings(page);
});
