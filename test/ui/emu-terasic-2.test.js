// UI (#6758): the Board Emulator's Terasic DE1-SoC, DE10-Nano and DE2-115 drawn as the real boards
// (web/js/emulator-de1-soc.js, emulator-de10-nano.js, emulator-de2-115.js): dark blue, their GPIO headers where they are
// (the DE1-SoC's JP1 and JP2 and the DE2-115's JP5 upright on the right, the DE10-Nano's JP1 and JP7 along its top and
// bottom edges), their red power buttons (the DE10-Nano's power switch the emulator's, by its jack), their digits (drawn,
// dark, not emulated), LEDs over slide switches along the bottom edge, KEYs right of them; each control what is at its centre; in
// Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { TEXTS, untranslated } from './i18n-check.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// each board's own parts: a counter on the LEDs, the switches and keys on them too
const design = (name, ports, body) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity ${name} is
  port (clk : in std_logic; ${ports});
end ${name};
architecture rtl of ${name} is
  signal q : unsigned(23 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then q <= q + 1; end if; end process;
  ${body}
end rtl;
`;
const DESIGN = {
  'de1-soc': design('de1', 'sw : in std_logic_vector(9 downto 0); btn : in std_logic_vector(3 downto 0); led : out std_logic_vector(9 downto 0)',
    'led <= sw xor std_logic_vector(q(23 downto 14)) xor ("000000" & not btn);'),
  'de10-nano': design('dn', 'sw : in std_logic_vector(3 downto 0); btn : in std_logic_vector(1 downto 0); led : out std_logic_vector(7 downto 0)',
    'led <= (std_logic_vector(q(23 downto 22)) & sw & not btn);'),
  'de2-115': design('d2', 'sw : in std_logic_vector(17 downto 0); btn : in std_logic_vector(3 downto 0); led : out std_logic_vector(17 downto 0); ledg : out std_logic_vector(8 downto 0)',
    'led <= sw xor std_logic_vector(q(23 downto 6));\n  ledg <= std_logic_vector(q(23 downto 19)) & not btn;'),
};
const TOP = { 'de1-soc': 'de1', 'de10-nano': 'dn', 'de2-115': 'd2' };

/** The emulator open on `board` with its design. */
async function emulatorOn(page, board, name) {
  const file = `src/${TOP[board]}.vhd`;
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { [file]: DESIGN[board] }, top: TOP[board] });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval((f) => window.SilinxApp.openFile(f), file);
  await page.menu('Tools', 'Board Emulator');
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
const pcbColour = (page) => page.eval(() => document.querySelector('.doc:not([hidden]) .emu-pcb-art linearGradient stop').getAttribute('stop-color'));
const counts = (page) => page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn', '.emu-power', 'svg[viewBox="0 0 44 64"]'].map((s) => document.querySelectorAll(`.doc:not([hidden]) .emu-pcb ${s}`).length));
// the makers' names and logos, which the drawings do not show: the boards' and parts' names only
const MAKERS = /terasic|altera|intel|issi|micron|analog devices|linear|panasonic|silicon lab/i;
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
const appWarnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /WARNING|ERROR/.test(l)));
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
// each control is what is at its centre (no label, no other part over it)
const missed = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-pcb .emu-btn, .doc:not([hidden]) .emu-pcb .emu-sw, .doc:not([hidden]) .emu-pcb .emu-power')].filter((c) => {
  c.scrollIntoView({ block: 'center', inline: 'center' });
  const r = c.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !(at === c || c.contains(at));
}).map((c) => c.title));
const names = (pre, n) => Array.from({ length: n }, (_, i) => `${pre}${n - 1 - i}`);

uiTest('#6758 the DE1-SoC drawn as the real board: blue, JP1 and JP2 upright on the right, HEX5..HEX0 over LEDR9..LEDR0 over SW9..SW0, KEY3..KEY0 right of them', E, async (page) => {
  await page.setViewport(1440, 1000);
  await emulatorOn(page, 'de1-soc', 'Emu-de1-soc');
  await page.screenshot(`${env.shotDir}/emu-de1-soc.png`);
  const g = await geometry(page);
  assert.deepEqual([g.W, g.H], [915, 717]);   // (166 x 130 mm)
  assert.equal(await pcbColour(page), '#1d3f7a');
  assert.deepEqual(await counts(page), [10, 10, 4, 1, 0]);   // (its digits the drawing's, dark)
  // the red ON/OFF button on the left edge, by the power jack
  assert.ok(g.power.x < g.W * 0.06 && g.power.y > g.H * 0.45 && g.power.y < g.H * 0.6, JSON.stringify(g.power));
  const leds = names('led', 10), sws = names('sw', 10), keys = names('btn', 4);
  assert.ok(leftToRight(g, sws) && sws.every((s, i) => g[s].y > g.H * 0.85 && g[s].h > 1.5 * g[s].w && Math.abs(g[leds[i]].x - g[s].x) < 1 && g[leds[i]].y < g[s].y), JSON.stringify(sws.map((s) => g[s])));
  assert.ok(leftToRight(g, keys) && keys.every((k) => g[k].y > g.H * 0.85 && g[k].x > g.sw0.x), JSON.stringify(keys.map((k) => g[k])));
  // the connectors along the top edge, left to right; JP1 and JP2 upright on the right; HEX5..HEX0 over the LEDs, left
  // to right, their digits drawn (dark)
  const xs = await artTexts(page);
  assert.ok(['HEX5', 'HEX4', 'HEX3', 'HEX2', 'HEX1', 'HEX0'].every((t, i, a) => xs[t][1] < g.led0.y && (!i || xs[a[i - 1]][0] < xs[t][0])));
  assert.equal(await page.eval(() => document.querySelectorAll('.doc:not([hidden]) .emu-pcb-art g[opacity="0.14"]').length), 6);
  for (const t of ['DE1-SoC', 'CYCLONE V SoC', '5CSEMA5F31C6', 'DDR3', 'SDRAM', 'JP1', 'JP2', 'LTC', 'ADC CON', 'PS2', 'BLASTER', 'POWER ON/OFF', 'HEX5', 'HEX0', 'LEDR9', 'SW0', 'KEY3', 'HPS_KEY']) assert.ok(t in xs, t);
  assert.ok(['MIC IN', 'LINE IN', 'LINE OUT', 'VIDEO IN', 'VGA', 'ETHERNET', 'USB HOST', 'USB TO UART'].every((t, i, a) => xs[t][1] < g.H * 0.2 && (!i || xs[a[i - 1]][0] < xs[t][0])), JSON.stringify(xs));
  assert.ok(xs.JP1[0] > g.W * 0.8 && xs.JP1[0] < xs.JP2[0]);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  assert.deepEqual(await missed(page), []);
  assert.deepEqual(await appWarnings(page), []);
  noWarnings(page);
});

uiTest('#6758 the DE10-Nano drawn as the real board: blue, JP1 along its top edge, JP7 along its bottom, the Arduino header inside them, SW3..SW0, KEY1, KEY0 and LED7..LED0', E, async (page) => {
  await page.setViewport(1440, 1000);
  await emulatorOn(page, 'de10-nano', 'Emu-de10-nano');
  await page.screenshot(`${env.shotDir}/emu-de10-nano.png`);
  const g = await geometry(page);
  assert.deepEqual([g.W, g.H], [898, 567]);   // (103.6 x 65.4 mm)
  assert.equal(await pcbColour(page), '#1d3f7a');
  assert.deepEqual(await counts(page), [8, 4, 2, 1, 0]);
  // no power switch on the board: the emulator's by the jack (top left), upright
  assert.ok(g.power.x < g.W * 0.2 && g.power.y < g.H * 0.3 && g.power.h > 2 * g.power.w, JSON.stringify(g.power));
  const leds = names('led', 8), sws = names('sw', 4);
  assert.ok(leftToRight(g, [...sws, 'btn1', 'btn0', ...leds]) && sws.every((s) => g[s].h > 1.5 * g[s].w) && leds.every((l) => g[l].x > g.W * 0.8 && g[l].y > g.H * 0.8));
  const xs = await artTexts(page);
  for (const t of ['DE10-Nano', 'CYCLONE V SE', '5CSEBA6U23I7', 'JP1  GPIO 0', 'JP7  GPIO 1', 'LTC CON', 'ADC CON', 'HDMI TX', 'USB BLASTER', 'USB OTG', 'UART TO USB', 'ETHERNET', 'SCL', 'AREF', 'IOREF', 'A5', 'MSEL', 'SW3', 'KEY0', 'HPS_KEY']) assert.ok(t in xs, t);
  assert.ok(xs['JP1  GPIO 0'][1] < g.H * 0.2 && xs['JP7  GPIO 1'][1] > g.H * 0.8);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  assert.deepEqual(await missed(page), []);
  assert.deepEqual(await appWarnings(page), []);
  noWarnings(page);
});

uiTest('#6758 the DE2-115 drawn as the real board: blue, its LCD, HEX7..HEX0, LEDR17..LEDR0 over SW17..SW0, LEDG7..LEDG0 over KEY3..KEY0, JP5 upright by the HSMC connector', E, async (page) => {
  await page.setViewport(1440, 1000);
  await emulatorOn(page, 'de2-115', 'Emu-de2-115');
  await page.screenshot(`${env.shotDir}/emu-de2-115.png`);
  const g = await geometry(page);
  assert.deepEqual([g.W, g.H], [996, 737]);   // (210.8 x 156 mm)
  assert.equal(await pcbColour(page), '#1d3f7a');
  assert.deepEqual(await counts(page), [27, 18, 4, 1, 0]);   // (its digits the drawing's, dark)
  assert.ok(g.power.x < g.W * 0.05 && g.power.y < g.H * 0.25, JSON.stringify(g.power));
  const leds = names('led', 18), sws = names('sw', 18), ledgs = names('ledg', 8), keys = names('btn', 4);
  assert.ok(leftToRight(g, sws) && sws.every((s, i) => g[s].y > g.H * 0.85 && Math.abs(g[leds[i]].x - g[s].x) < 1 && g[leds[i]].y < g[s].y));
  assert.ok(leftToRight(g, [...leds, ...ledgs]) && leftToRight(g, [...sws, ...keys]) && keys.every((k) => g[k].x > g.ledg7.x - 10 && g[k].y > g.ledg0.y));
  // HEX7..HEX0 under the LCD, LEDG8 between HEX4 and HEX3
  const xs = await artTexts(page);
  const hex = Array.from({ length: 8 }, (_, i) => `HEX${7 - i}`);
  assert.ok(hex.every((t, i) => xs[t][1] < g.led0.y && (!i || xs[hex[i - 1]][0] < xs[t][0])) && xs.HEX4[0] < g.ledg8.x && g.ledg8.x < xs.HEX3[0]);
  assert.equal(await page.eval(() => document.querySelectorAll('.doc:not([hidden]) .emu-pcb-art g[opacity="0.14"]').length), 8);
  for (const t of ['DE2-115', 'CYCLONE IV E', 'EP4CE115F29C7', 'LCD 16X2', 'JP5 (GPIO)', 'HSMC', 'EX_IO', 'RUN', 'PROG', 'SDRAM', 'SRAM', 'FLASH', 'SMA IN', 'LEDG8', 'HEX7', 'KEY0', 'SW17', 'PS2']) assert.ok(t in xs, t);
  assert.ok(['BLASTER', 'DEVICE', 'HOST', 'MIC', 'LINE IN', 'LINE OUT', 'VIDEO IN', 'VGA', 'ETHERNET 0', 'ETHERNET 1', 'RS-232'].every((t, i, a) => xs[t][1] < g.H * 0.16 && (!i || xs[a[i - 1]][0] < xs[t][0])), JSON.stringify(xs));
  assert.ok(xs['JP5 (GPIO)'][0] > g.W * 0.8 && xs.HSMC[0] > xs['JP5 (GPIO)'][0]);
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  assert.deepEqual(await missed(page), []);
  assert.deepEqual(await appWarnings(page), []);
  noWarnings(page);
});

uiTest('#6758 the DE1-SoC, the DE10-Nano and the DE2-115 in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  for (const board of ['de1-soc', 'de10-nano', 'de2-115']) {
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
