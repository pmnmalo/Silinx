// UI: Lattice's Certus-NX Versa Evaluation Board on the bench's Try it (#9212, #5636, #8372): drawn as the real board (its
// size, its parts where they are, its silkscreen, as on the board in Portuguese too), the + VGA's module; its own DIP switch,
// buttons, LEDs and digit tried, active low; no warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { tryOwnOnBench, stopBench, boardArtOf, boardGeometry, boardArtTexts, clickOnBoard } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// each switch closed on its LED (D18..D21), each button pressed on the next four (D22..D25); the digit a 1 with SW10's
// position 1 closed, an 8 and its point with it open
const OWN = `library ieee; use ieee.std_logic_1164.all;
entity own is
  port (clk : in std_logic; sw, btn : in std_logic_vector(3 downto 0);
        led_n, hex0 : out std_logic_vector(7 downto 0));
end own;
architecture rtl of own is
begin
  process (clk) begin
    if rising_edge(clk) then
      led_n <= btn & sw;
      if sw(0) = '0' then hex0 <= "11111001"; else hex0 <= "00000000"; end if;
    end if;
  end process;
end rtl;
`;
async function tryOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/own.vhd': OWN }, top: 'own' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  return tryOwnOnBench(page);
}
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
const leftToRight = (g, names) => names.every((n, i) => !i || g[names[i - 1]].x < g[n].x);
// the lit LEDs of the drawing `art`, and its digit's lit segments (a..g, then its point)
const shown = (page, art) => page.eval((s) => [[...document.querySelectorAll(`${s} rect.circ-bd-on`)].map((e) => e.dataset.part),
  [...document.querySelectorAll(`${s} [data-part="hex0"] path, ${s} [data-part="hex0"] circle`)].map((e, i) => (+e.getAttribute('opacity') > 0.5 ? 'abcdefg.'[i] : '')).join('')], art);
const untilShown = (page, art, leds, digit) => page.waitFor((s, l, d) => {
  const on = [...document.querySelectorAll(`${s} rect.circ-bd-on`)].map((e) => e.dataset.part).join();
  const seg = [...document.querySelectorAll(`${s} [data-part="hex0"] path, ${s} [data-part="hex0"] circle`)].map((e, i) => (+e.getAttribute('opacity') > 0.5 ? 'abcdefg.'[i] : '')).join('');
  return on === l.join() && seg === d;
}, [art, leds, digit], { what: `${leds.join() || 'no LED'} lit, the digit ${digit}`, timeout: 20000 });

uiTest('#9212 the Certus-NX Versa drawn as the real board on the bench: its parts where they are, its silkscreen, in Portuguese too', E, async (page) => {
  const node = await tryOn(page, 'certus-nx-versa', 'EmuVersa');
  const g = await boardGeometry(page, node), art = await boardArtOf(page, node);
  assert.deepEqual([g.W, g.H], [1200, 788]);   // (about 168 mm at 7 px a mm)
  assert.deepEqual(await page.eval((s) => ['rect.circ-bd-led', '[data-input="bd-sw"]', '[data-input="bd-btn"]', '[data-part^="hex"]', '[data-part^="an"]'].map((x) => document.querySelectorAll(`${s} ${x}`).length), art), [8, 4, 4, 1, 0]);
  // the digit at the left, SW10 (its position 1 at the top), then CAM_RST, PUSHBUTTON3, 1 and 2; D18..D25 in a row under SW10
  assert.ok(leftToRight(g, ['hex0', 'sw0', 'btn3', 'btn2', 'btn0', 'btn1']), JSON.stringify(g));
  assert.ok([1, 2, 3].every((k) => g[`sw${k}`].y > g[`sw${k - 1}`].y && g[`sw${k}`].x === g.sw0.x));
  assert.ok(leftToRight(g, Array.from({ length: 8 }, (_, k) => `led_n${k}`)) && g.led_n0.y > g.sw3.y);
  const xs = await boardArtTexts(page, node);
  for (const t of ['PMOD0', 'PMOD1', 'PMOD2', 'J5', 'J6', 'J8', 'D36', 'SW10', 'D18', 'D25', 'CAM_RST', 'PUSHBUTTON1', 'PUSHBUTTON2', 'PUSHBUTTON3', 'PROGRAM', 'LFD2NX-40', 'FT2232HL', 'Certus-NX Versa Evaluation Board REV B', '12V_IN']) assert.ok(t in xs, t);
  assert.ok(xs.PMOD2[0] < xs.PMOD0[0] && xs.PMOD0[0] < xs.PMOD1[0]);
  await page.screenshot(`${env.shotDir}/emu-certus-nx-versa.png`);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.deepEqual(await boardArtTexts(page, node), xs);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await stopBench(page);
  noWarnings(page);
});

uiTest('#9212 the Certus-NX Versa tried: its DIP switch, its buttons, its LEDs and its own digit, active low', E, async (page) => {
  const node = await tryOn(page, 'certus-nx-versa', 'EmuVersaOwn'), art = await boardArtOf(page, node);
  await untilShown(page, art, [], 'abcdefg.');
  await clickOnBoard(page, art, 'sw0');
  await untilShown(page, art, ['led_n0'], 'bc');
  await clickOnBoard(page, art, 'sw3');
  await untilShown(page, art, ['led_n0', 'led_n3'], 'bc');
  const release = await clickOnBoard(page, art, 'btn3', { hold: true });   // (CAM_RST)
  await untilShown(page, art, ['led_n0', 'led_n3', 'led_n7'], 'bc');
  await release();
  await untilShown(page, art, ['led_n0', 'led_n3'], 'bc');
  await clickOnBoard(page, art, 'sw0');
  await untilShown(page, art, ['led_n3'], 'abcdefg.');
  assert.deepEqual(await shown(page, art), [['led_n3'], 'abcdefg.']);
  await stopBench(page);
  noWarnings(page);
});

uiTest('#9212 the Certus-NX Versa + VGA: the same board, its VGA module on it', E, async (page) => {
  const node = await tryOn(page, 'certus-nx-versa-vga', 'EmuVersaVga'), art = await boardArtOf(page, node);
  assert.equal(await page.eval((s) => document.querySelector(s).parentElement.querySelectorAll('.circ-vga').length, art), 1);
  await stopBench(page);
  noWarnings(page);
});
