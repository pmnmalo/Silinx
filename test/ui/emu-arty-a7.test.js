// UI: the Board Emulator's Digilent Arty A7 drawn as the real board (#6635, web/js/emulator-arty-a7.js): white, 4.3 x 3.4
// inch, its Pmods JA..JD along the top edge, PROG and RESET in its top corners, the USB, Ethernet and power jack down its
// left edge, LD7..LD4 over the RGB LEDs LD3..LD0, SW3..SW0 and BTN3..BTN0 along the bottom edge; the RGB LEDs' three
// colours, the RESET button the design's ck_rst; the -100's FPGA marked as its; stopwatch's display and LEDs on its Pmods;
// each control what is at its centre; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { exampleUcf } from '../examples-lib.mjs';
import { openBoardEmulator } from './board-emulator.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the board's own parts: the LEDs a counter and the switches, the RGB LEDs the buttons and the switches, RESET clears
const DESIGN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity aa is
  port (clk, ck_rst : in std_logic; sw, btn : in std_logic_vector(3 downto 0); led : out std_logic_vector(3 downto 0);
        led0_rgb, led1_rgb, led2_rgb, led3_rgb : out std_logic_vector(2 downto 0));
end aa;
architecture rtl of aa is
  signal q : unsigned(27 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then if ck_rst = '0' then q <= (others => '0'); else q <= q + 1; end if; end if; end process;
  led <= std_logic_vector(q(27 downto 26)) & sw(1 downto 0);
  led0_rgb <= btn(2 downto 0); led1_rgb <= sw(2 downto 0); led2_rgb <= btn(3) & sw(3) & '0'; led3_rgb <= (others => not ck_rst);
end rtl;
`;

/** The emulator open on the Arty A7 (its part: the variant's) with the board's own design. */
async function emulatorOn(page, name, part) {
  const device = { ...resolveBoard('arty-a7').device, ...(part ? { part } : {}) };
  await makeProject(env, { name, board: 'arty-a7', device, files: { 'src/aa.vhd': DESIGN }, top: 'aa' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/aa.vhd'));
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
const MAKERS = /xilinx|micron|realtek|avnet|ftdi chip/i;
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);

uiTest('#6635 the Arty A7 drawn as the real board: white, JA..JD along the top, LD7..LD4 over the RGB LEDs LD3..LD0, SW3..SW0 and BTN3..BTN0 along the bottom, RESET top right', E, async (page) => {
  await emulatorOn(page, 'Emu-artya7');
  const g = await geometry(page);
  assert.deepEqual([g.W, g.H], [903, 714]);   // (4.3 x 3.4 inch)
  assert.match(await page.eval(() => document.querySelector('.doc:not([hidden]) .emu-pcb-art linearGradient stop').getAttribute('stop-color')), /^#f[0-9a-f]f[0-9a-f]f[0-9a-f]$/);
  // 4 LEDs and the RGB LEDs' 12, SW3..SW0, BTN3..BTN0 and RESET, the power switch; no digit
  assert.deepEqual(await page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn', '.emu-power', '.emu-pcb svg[viewBox="0 0 44 64"]'].map((s) => document.querySelectorAll(`.doc:not([hidden]) ${s}`).length)), [16, 4, 5, 1, 0]);
  // the power switch by the jack (left edge, low), upright; RESET in the top right corner
  assert.ok(g.power.x < g.W * 0.25 && g.power.y > g.H * 0.65 && g.power.h > 2 * g.power.w, JSON.stringify(g.power));
  assert.ok(g.ck_rst.x > g.W * 0.9 && g.ck_rst.y < g.H * 0.1, JSON.stringify(g.ck_rst));
  // LD7..LD4 over LD3..LD0 (each red, green, blue) on the left; SW3..SW0 upright, then BTN3..BTN0: all in the bottom fifth
  const leds = [3, 2, 1, 0].map((k) => `led${k}`), sws = [3, 2, 1, 0].map((k) => `sw${k}`), btns = [3, 2, 1, 0].map((k) => `btn${k}`);
  assert.ok(leftToRight(g, [...leds, ...sws, ...btns]), JSON.stringify(g));
  assert.ok([...leds, ...sws, ...btns].every((p) => g[p].y > g.H * 0.8) && sws.every((s) => g[s].h > 1.5 * g[s].w));
  for (let k = 0; k < 4; k++) {
    const parts = ['red', 'green', 'blue'].map((c) => `ld${k}_${c}`);
    assert.ok(leftToRight(g, parts) && Math.abs(g[parts[1]].x - g[`led${k}`].x) < 1 && g[parts[1]].y > g[`led${k}`].y, `LD${k} under LD${k + 4}`);
    assert.deepEqual(await page.eval((ps) => ps.map((p) => document.querySelector(`.doc:not([hidden]) [data-part="${p}"] .emu-led`).dataset.colour), parts), ['red', 'green', 'blue']);
  }
  // the silkscreen: each part with its pin (LD4..LD7 the board's led[0..3])
  const silk = await silkOf(page, 'aa7-silk');
  for (const t of ['LD4(H5)', 'LD7(T10)', 'SW0(A8)', 'SW3(A10)', 'BTN0(D9)', 'BTN3(B8)']) assert.ok(silk.includes(t), t);
  // the connectors: PROG, JA..JD and RESET along the top, left to right; J10 (USB), J9 (Ethernet), 5V SELECT and J12 down the left edge
  const xs = await artTexts(page);
  for (const t of ['ARTY', 'DIGILENT', 'ARTIX-7', 'XC7A35T', 'DDR3L', 'DONE', 'LD8', 'MODE', 'CK RST', 'J2', 'J4', 'J5', 'J6', 'J7', '7-15V', 'POWER', 'LD9', 'LD10', 'IC3', 'IC6', 'IC7', 'L5', 'LD0', 'LD3']) assert.ok(t in xs, t);
  assert.ok(['PROG', 'JA', 'JB', 'JC', 'JD', 'RESET'].every((t, i, a) => xs[t][1] < g.H * 0.1 && (!i || xs[a[i - 1]][0] < xs[t][0])), JSON.stringify(xs));
  assert.ok(['J10', 'J9', '5V SELECT', 'J12'].every((t, i, a) => xs[t][0] < g.W * 0.3 && (!i || xs[a[i - 1]][1] < xs[t][1])));
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  // the design runs on it: SW0 lights LD4 (led[0])
  const bg = (p) => page.eval((x) => document.querySelector(`.doc:not([hidden]) [data-part="${x}"] .emu-led`).style.background, p);
  const off = await bg('led0');
  await page.eval(() => document.querySelector('.doc:not([hidden]) [data-part="sw0"] .emu-sw').click());
  await page.waitFor((was) => document.querySelector('.doc:not([hidden]) [data-part="led0"] .emu-led').style.background !== was, [off], { what: 'LD4 lit by SW0' });
  assert.match(await page.eval(() => document.querySelector('.doc:not([hidden]) [data-part="ck_rst"] .emu-btn').title), /ck_rst/);
  noWarnings(page);
});

uiTest('#6635 the Arty A7-100: the same board, its FPGA marked XC7A100T', E, async (page) => {
  await emulatorOn(page, 'Emu-artya7-100', 'xc7a100t');
  const xs = await artTexts(page);
  assert.deepEqual(['XC7A100T', 'XC7A35T', 'JD'].map((t) => t in xs), [true, false, true]);
  noWarnings(page);
});

uiTest('#6635 the Arty A7\'s controls: each one is what is at its centre', E, async (page) => {
  await emulatorOn(page, 'Emu-aim-artya7');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-pcb .emu-btn, .doc:not([hidden]) .emu-pcb .emu-sw, .doc:not([hidden]) .emu-pcb .emu-power')].filter((c) => {
    c.scrollIntoView({ block: 'center', inline: 'center' });
    const r = c.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(at === c || c.contains(at));
  }).map((c) => c.title)), []);
});

uiTest('#6635 the Arty A7 in Portuguese: the controls\' tips translated, the silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await page.eval(TEXTS);
  await emulatorOn(page, 'Emu-pt-artya7');
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  const silk = await silkOf(page, 'aa7-silk');
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden]) .emu-pcb')));
  assert.deepEqual(untranslated(en, pt, [/^\w+<\d+>$/, /^ck_rst$/]), []);   // (the design's ports on the parts: its names)
  assert.ok(pt.some((t) => /^@.* — (clique para comutar$|carregue e mantenha)/.test(t)), String(pt.filter((t) => t.startsWith('@')).slice(0, 3)));
  assert.deepEqual(await silkOf(page, 'aa7-silk'), silk);
  await setLang('en');
  noWarnings(page);
});

// (the example's constraints as the examples' tests write them, test/examples-lib.mjs: its display and LEDs past LD4..LD7 on
// the Pmods; the interface's Regenerate, by direction, puts the display whole on the Pmods too, never on the RGB LEDs: #6660)
uiTest('#6635 stopwatch on the Arty A7: its display and LD4..LD7 on a breadboard under the board, named with their Pmods, wired', E, async (page) => {
  const pname = 'Emu-stopwatch-artya7', api = env.server.api, device = resolveBoard('arty-a7').device;
  await makeProject(env, { name: pname, template: 'stopwatch-fpga', board: 'arty-a7', device });
  const pj = await api('GET', `/api/projects/${encodeURIComponent(pname)}`);
  delete pj.fileTree;
  await api('PUT', `/api/projects/${encodeURIComponent(pname)}`, { ...pj, board: 'arty-a7', device });
  fs.writeFileSync(path.join(env.server.workspace, pname, pj.constraints), exampleUcf('stopwatch-fpga', { board: 'arty-a7' }).text);
  await page.openProject(pname);
  await page.eval(() => window.SilinxApp.openFile(window.SilinxApp.S.project.files.find((f) => /\.(vhd|v)$/.test(f.path)).path));
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
  const g = await geometry(page);
  assert.equal(g.W, 903);
  // the 4 digits (AN3..AN0) and LD7..LD4 left to right under the board, the board's own parts as they were
  assert.ok(g.H > 714 && leftToRight(g, ['an3', 'an2', 'an1', 'an0', 'ld7', 'ld4']) && ['an3', 'an0', 'ld7', 'ld4'].every((p) => g[p].y > 714) && g.sw0.y < 714, JSON.stringify(g));
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-pcb-art g[data-module="io"] text')].map((t) => t.textContent)), ['4-DIGIT DISPLAY (JA, JB)', 'LEDS (JA)']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-pmod-port')].map((p) => p.textContent)),
    ['an<3>', 'an<2>', 'an<1>', 'an<0>', 'led<7>', 'led<6>', 'led<5>', 'led<4>']);
  assert.doesNotMatch(await page.eval(() => document.querySelector('.doc:not([hidden]) .emu-board-note').textContent), /not emulated/);
  noWarnings(page);
});
