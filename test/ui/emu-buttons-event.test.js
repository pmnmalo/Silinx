// UI: Try it's push buttons on the event-driven engine by a finger on a phone (#5849; #8051 phase 6b: the Board Emulator's
// test moved to Try it; the bench's Try it since #8372: a finger on the board's drawing, the old view's strip of buttons
// gone with it): a button tapped and let go, or its touch cancelled, is held down, drawn pressed, as a real press (#3109)
// but never longer than a second of the user's time at the rate the board runs (core/emulate-press.js pressEnd's rate).
// (By the mouse, on the boards of every family: test/ui/try-buttons-event.test.js.) No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// BTN0 and BTN1 on LD0 and LD1, a counter on LD2, LD3 (the clock running: the event-driven engine's cycles)
const DESIGN = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity btns is
  port (clk : in std_logic; btn : in std_logic_vector(1 downto 0); led : out std_logic_vector(3 downto 0));
end btns;
architecture rtl of btns is
  signal q : unsigned(23 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then q <= q + 1; end if;
  end process;
  led <= std_logic_vector(q(23 downto 22)) & btn;
end rtl;
`;
const BAR = '.doc:not([hidden]) .try-panel';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// let go: within a second and a half (a second's hold, a frame's slack); the old emulator's: a minute or more
const LET_GO_MS = 1500;
async function letGo(page, sel, what) {
  const t = Date.now();
  await page.waitFor((s) => !document.querySelector(`${s} [data-part=btn0] .circ-bd-pressed`), [sel], { what: `${what}: BTN0 let go`, timeout: 2 * LET_GO_MS });
  assert.ok(Date.now() - t <= LET_GO_MS + 300, `${what}: let go after ${Date.now() - t} ms`);
}

uiTest('#5849 Try it: the Basys2\'s BTN0 on the event-driven engine, a finger on the phone\'s strip: tapped, then cancelled, back up within a second', E, async (page) => {
  await page.setViewport(375, 812);
  await makeProject(env, { name: 'EmuBtnEvent-touch', board: 'basys2', files: { 'src/btns.vhd': DESIGN }, top: 'btns' });
  await page.openProject('EmuBtnEvent-touch');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  // the event-driven engine (its FPGA's box in Try it's panel), at Max speed
  const n0 = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length);
  await page.fill(`${BAR} .sysemu-speed`, 'max');
  await page.fill(`${BAR} .sysemu-engine`, 'event');
  await page.waitFor((b, n) => document.querySelector(`${b} .sysemu-engine`)?.value === 'event'
    && [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length > n, [BAR, n0],
  { what: 'run again on the event-driven engine', timeout: 90000 });
  await sleep(1200);   // (running a second: its rate measured)
  for (const end of ['touchEnd', 'touchCancel']) {
    await clickOnBoard(page, sel, 'btn0', { touch: true, hold: true });
    await page.waitFor((s) => !!document.querySelector(`${s} [data-part=btn0] .circ-bd-pressed`), [sel], { what: 'BTN0 pressed by the finger' });
    await sleep(80);
    await page.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] });
    await letGo(page, sel, end);
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}, { tablet: 'portrait', timeout: 150000, skip: chromeOnly });   // (CDP touch: Chrome only, #2038)
