// UI: the Digilent Arty A7 on the bench's Try it drawn as the real board (#6635, #8372, web/js/emulator-arty-a7.js): white,
// 4.3 x 3.4 inch, its Pmods JA..JD along the top edge, PROG and RESET in its top corners, the USB, Ethernet and power jack down its
// left edge, LD7..LD4 over the RGB LEDs LD3..LD0, SW3..SW0 and BTN3..BTN0 along the bottom edge; the RGB LEDs' three
// colours, the RESET button the design's ck_rst; the -100's FPGA marked as its; stopwatch's display on its Pmods run (the
// bench draws the board alone); the silkscreen in Portuguese as on the board.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { exampleUcf } from '../examples-lib.mjs';
import { tryOwnOnBench, boardArtOf, boardGeometry, boardArtTexts, clickOnBoard } from './try-device.js';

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

/** The Arty A7 (its part: the variant's) with the board's own design tried on the bench's drawing: its board's node. */
async function tryOn(page, name, part) {
  const device = { ...resolveBoard('arty-a7').device, ...(part ? { part } : {}) };
  await makeProject(env, { name, board: 'arty-a7', device, files: { 'src/aa.vhd': DESIGN }, top: 'aa' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  return tryOwnOnBench(page);
}
const silkOf = (page, sel) => page.eval((s) => [...document.querySelectorAll(`${s} .circ-bd-silk`)].map((e) => e.textContent), sel);
const MAKERS = /xilinx|digilent|micron|realtek|avnet|ftdi chip/i;   // (no maker's name, Digilent's neither, #8956)
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);

uiTest('#6635 the Arty A7 drawn as the real board on the bench: white, JA..JD along the top, LD7..LD4 over the RGB LEDs LD3..LD0, SW3..SW0 and BTN3..BTN0 along the bottom, RESET top right', E, async (page) => {
  const node = await tryOn(page, 'Emu-artya7');
  const g = await boardGeometry(page, node), sel = await boardArtOf(page, node);
  assert.deepEqual([g.W, g.H], [903, 714]);   // (4.3 x 3.4 inch)
  assert.match(await page.eval((s) => document.querySelector(`${s} .emu-pcb-art linearGradient stop`).getAttribute('stop-color'), sel), /^#f[0-9a-f]f[0-9a-f]f[0-9a-f]$/);
  // 4 LEDs and the RGB LEDs' 12, SW3..SW0, BTN3..BTN0 and RESET, the power; no digit
  assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part="power"]', '[data-part^="an"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), sel), [16, 4, 5, 1, 0]);
  // the power by the jack (left edge, low), upright; RESET in the top right corner
  assert.ok(g.power.x < g.W * 0.25 && g.power.y > g.H * 0.65 && g.power.h > 2 * g.power.w, JSON.stringify(g.power));
  assert.ok(g.ck_rst.x > g.W * 0.9 && g.ck_rst.y < g.H * 0.1, JSON.stringify(g.ck_rst));
  // LD7..LD4 over LD3..LD0 (each red, green, blue) on the left; SW3..SW0 upright, then BTN3..BTN0: all in the bottom fifth
  const leds = [3, 2, 1, 0].map((k) => `led${k}`), sws = [3, 2, 1, 0].map((k) => `sw${k}`), btns = [3, 2, 1, 0].map((k) => `btn${k}`);
  assert.ok(leftToRight(g, [...leds, ...sws, ...btns]), JSON.stringify(g));
  assert.ok([...leds, ...sws, ...btns].every((p) => g[p].y > g.H * 0.8) && sws.every((s) => g[s].h > 1.5 * g[s].w));
  for (let k = 0; k < 4; k++) {
    const parts = ['red', 'green', 'blue'].map((c) => `ld${k}_${c}`);
    assert.ok(leftToRight(g, parts) && Math.abs(g[parts[1]].x - g[`led${k}`].x) < 1 && g[parts[1]].y > g[`led${k}`].y, `LD${k} under LD${k + 4}`);
  }
  // the RGB LEDs' colours, lit by the board's switches and buttons clicked and held on its drawing: SW0..SW3 on, LD1 white;
  // RESET held, LD3 white; BTN0, BTN1, BTN2 held one at a time, each one of LD0's colours
  const colour = (k, c) => page.eval((s, x, y) => document.querySelector(`${s} [data-part="ld${x}_${y}"]`).getAttribute('class').match(/circ-bd-(red|green|blue)\b/)?.[1] ?? null, sel, k, c);
  const litOf = (k) => page.eval((s, x) => ['red', 'green', 'blue'].filter((c) => document.querySelector(`${s} [data-part="ld${x}_${c}"]`).classList.contains('circ-bd-on')), sel, k);
  for (const k of [0, 1, 2, 3]) await clickOnBoard(page, sel, `sw${k}`);
  let release = await clickOnBoard(page, sel, 'ck_rst', { hold: true });
  await page.waitFor((s) => [1, 3].every((k) => ['red', 'green', 'blue'].every((c) => document.querySelector(`${s} [data-part="ld${k}_${c}"]`).classList.contains('circ-bd-on'))), [sel], { what: 'LD1, LD3 lit' });
  for (const k of [1, 3]) assert.deepEqual([await colour(k, 'red'), await colour(k, 'green'), await colour(k, 'blue')], ['red', 'green', 'blue'], `LD${k}`);
  await release();
  const ld0 = [];
  for (const b of [0, 1, 2]) {
    release = await clickOnBoard(page, sel, `btn${b}`, { hold: true });
    await page.waitFor((s) => ['red', 'green', 'blue'].filter((c) => document.querySelector(`${s} [data-part="ld0_${c}"]`).classList.contains('circ-bd-on')).length === 1, [sel], { what: `BTN${b}: one of LD0's colours lit` });
    const [c] = await litOf(0);
    assert.equal(await colour(0, c), c);
    ld0.push(c);
    await release();
    await page.waitFor((s) => !document.querySelector(`${s} [data-part^="ld0_"].circ-bd-on`), [sel], { what: 'LD0 dark' });
  }
  assert.deepEqual([...ld0].sort(), ['blue', 'green', 'red']);
  // the silkscreen: each part with its pin (LD4..LD7 the board's led[0..3])
  const silk = await silkOf(page, sel);
  for (const t of ['LD4(H5)', 'LD7(T10)', 'SW0(A8)', 'SW3(A10)', 'BTN0(D9)', 'BTN3(B8)']) assert.ok(silk.includes(t), t);
  // the connectors: PROG, JA..JD and RESET along the top, left to right; J10 (USB), J9 (Ethernet), 5V SELECT and J12 down the left edge
  const xs = await boardArtTexts(page, node);
  for (const t of ['ARTY', 'ARTIX-7', 'XC7A35T', 'DDR3L', 'DONE', 'LD8', 'MODE', 'CK RST', 'J2', 'J4', 'J5', 'J6', 'J7', '7-15V', 'POWER', 'LD9', 'LD10', 'IC3', 'IC6', 'IC7', 'L5', 'LD0', 'LD3']) assert.ok(t in xs, t);
  assert.ok(['PROG', 'JA', 'JB', 'JC', 'JD', 'RESET'].every((t, i, a) => xs[t][1] < g.H * 0.1 && (!i || xs[a[i - 1]][0] < xs[t][0])), JSON.stringify(xs));
  assert.ok(['J10', 'J9', '5V SELECT', 'J12'].every((t, i, a) => xs[t][0] < g.W * 0.3 && (!i || xs[a[i - 1]][1] < xs[t][1])));
  assert.deepEqual(Object.keys(xs).filter((t) => MAKERS.test(t)), []);
  noWarnings(page);
});

uiTest('#6635 the Arty A7 tried on the bench: SW1 clicked on the drawing lights LD5 (led[1])', E, async (page) => {
  const node = await tryOn(page, 'Emu-artya7-run');
  const sel = await boardArtOf(page, node);
  assert.equal(await page.eval((s) => document.querySelector(`${s} [data-part="led1"]`).classList.contains('circ-bd-on'), sel), false);
  await clickOnBoard(page, sel, 'sw1');
  await page.waitFor((s) => document.querySelector(`${s} [data-part="led1"]`).classList.contains('circ-bd-on'), [sel], { what: 'LD5 lit by SW1' });
  noWarnings(page);
});

uiTest('#6635 #8451 the Arty A7-100 on the bench: the same board, its FPGA marked XC7A100T', E, async (page) => {
  const node = await tryOn(page, 'Emu-artya7-100', 'xc7a100t');
  const xs = await boardArtTexts(page, node);
  assert.deepEqual(['XC7A100T', 'XC7A35T', 'JD'].map((t) => t in xs), [true, false, true]);
  noWarnings(page);
});

uiTest('#6635 the Arty A7 in Portuguese: its drawing\'s silkscreen as on the board', E, async (page) => {
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const node = await tryOn(page, 'Emu-pt-artya7');
  const sel = await boardArtOf(page, node);
  await setLang('en');
  const en = await boardArtTexts(page, node), silk = await silkOf(page, sel);
  await setLang('pt');
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.deepEqual(await boardArtTexts(page, node), en);
  assert.deepEqual(await silkOf(page, sel), silk);
  await setLang('en');
  noWarnings(page);
});

// (the example's constraints as the examples' tests write them, test/examples-lib.mjs: its display and LEDs past LD4..LD7 on
// the Pmods; the interface's Regenerate, by direction, puts the display whole on the Pmods too, never on the RGB LEDs: #6660;
// the bench draws the board alone, the display on its Pmods run, its digits the board's state)
uiTest('#6635 stopwatch on the Arty A7 tried on the bench: its display on the Pmods run, the board drawn alone', E, async (page) => {
  const pname = 'Emu-stopwatch-artya7', api = env.server.api, device = resolveBoard('arty-a7').device;
  await makeProject(env, { name: pname, template: 'stopwatch-fpga', board: 'arty-a7', device });
  const pj = await api('GET', `/api/projects/${encodeURIComponent(pname)}`);
  delete pj.fileTree;
  await api('PUT', `/api/projects/${encodeURIComponent(pname)}`, { ...pj, board: 'arty-a7', device });
  fs.writeFileSync(path.join(env.server.workspace, pname, pj.constraints), exampleUcf('stopwatch-fpga', { board: 'arty-a7' }).text);
  await page.openProject(pname);
  const node = await tryOwnOnBench(page);
  const g = await boardGeometry(page, node);
  assert.deepEqual([g.W, g.H], [903, 714]);
  // (the display's four digits run, at least one of them lit)
  await page.waitFor((n) => {
    const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n), d = ed.sim().boards()[p.id]?.digits;
    return d?.length === 4 && d.some((x) => x != null);
  }, [node], { what: 'the display\'s digits' });
  noWarnings(page);
});
