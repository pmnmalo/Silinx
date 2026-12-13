// UI: Try it's push buttons on the event-driven engine (#5849, #8134): a button clicked and let go is held down, lit, as a
// real press (#3109) but never longer than a second of the user's time at the rate the board runs (core/emulate-press.js
// pressEnd's rate, the System Emulator's measured rate: web/js/bench-emu-view.js fpgaView). Without it the press was
// held until the design had seen 100 ms of the board's time, 5,000,000 cycles at 50 MHz, a minute or more of the
// event-driven engine's, the button seen stuck (the Board Emulator's #5849, back in Try it: #8134). Every board's buttons
// are web/js/emulator-board.js's mkButton: on the boards of every family (Spartan-3E, Spartan-6, 7-series, Zynq-7000,
// iCE40, ECP5, Gowin, Intel; active-low buttons and LEDs too), the design's LED following its button. On the Basys2 too
// a long press (let go at once), a release away from the button (the pointer captured) and a pointer cancel. No warnings.
// (The Board Emulator's own test, test/ui/emu-buttons-event.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// BTN0 and BTN1 on LD0 and LD1 (as the board's input and output levels are: active-low ones too), a counter on LD2, LD3
// (the clock running: the event-driven engine's cycles)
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
const EMU = '.doc:not([hidden]) .sys-emu';
// (a board drawn: its part's data-part; a board with no drawing, the DE boards': the generic rows' cells, #5849)
const part = (name, label, cls) => `${EMU} [data-part=${name}] .${cls}, ${EMU} .emu-cell[title^="${label} = "] .${cls}`;
const BTN = part('btn0', 'BTN0', 'emu-btn');
const LED = part('led0', 'LD0', 'emu-led');
const down = (page) => page.eval((b) => document.querySelector(b).classList.contains('on'), BTN);
const led0 = (page) => page.eval((l) => document.querySelector(l).style.background, LED);
const centre = (page, sel) => page.eval((s) => {
  const el = document.querySelector(s);
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readies = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length);
// let go: within a second and a half (a second's hold, a frame's slack); before #8134: a minute or more
const LET_GO_MS = 1500;
async function letGo(page, what) {
  const t = Date.now();
  await page.waitFor((b) => !document.querySelector(b).classList.contains('on'), [BTN], { what: `${what}: BTN0 let go`, timeout: 2 * LET_GO_MS });
  assert.ok(Date.now() - t <= LET_GO_MS + 300, `${what}: let go after ${Date.now() - t} ms`);
}

// the design tried on its board, on the event-driven engine (its FPGA's box in the side panel), at Max speed
async function tryOn(page, board, name) {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/btns.vhd': DESIGN }, top: 'btns' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-engine`) && window.Silinx.active?.emulator?.state()?.running, [EMU], { what: 'Try it\'s board', timeout: 60000 });
  await page.eval((e) => {
    // (Max speed, the Board Emulator's on the event-driven engine: unpaced, no warning that it runs slower than real time)
    const s = document.querySelector(`${e} .sysemu-speed`); s.value = 'max'; s.dispatchEvent(new Event('change', { bubbles: true }));
    const g = document.querySelector(`${e} .sysemu-engine`); g.value = 'event'; g.dispatchEvent(new Event('change', { bubbles: true }));
  }, EMU);
  await page.waitFor(async (e) => document.querySelector(`${e} .sysemu-engine`)?.value === 'event' && window.Silinx.active?.emulator?.state()?.running
    && [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length === 2, [EMU],
  { what: 'run again on the event-driven engine', timeout: 90000 });
  assert.equal(await readies(page), 2);
  await sleep(1200);   // (running a second: its rate measured)
}

// a click: pressed, the design's LED0 follows; let go: within a second and a half, LED0 back as it was
async function click(page, what, { hold = 80 } = {}) {
  const rest = await led0(page);
  const at = await centre(page, BTN);
  await page.mouse('mouseMoved', at.x, at.y);
  await page.mouse('mousePressed', at.x, at.y);
  assert.equal(await down(page), true, `${what}: pressed`);
  await page.waitFor((l, r) => document.querySelector(l).style.background !== r, [LED, rest], { what: `${what}: LED0 lit by the press`, timeout: 5000 });
  await sleep(hold);
  await page.mouse('mouseReleased', at.x, at.y);
  return rest;
}
async function backToRest(page, rest, what) {
  await page.waitFor((l, r) => document.querySelector(l).style.background === r, [LED, rest], { what: `${what}: LED0 back`, timeout: 3000 })
    .catch(async (e) => { throw new Error(`${e.message}: ${rest} → ${await led0(page)}, ${JSON.stringify(await page.eval(() => window.Silinx.active.emulator.state()?.boards))}`.slice(0, 900)); });
}
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}

for (const board of ['basys2', 'nexys2', 'nexys3', 'atlys', 'mimas-v2', 'basys3', 'nexys-a7', 'zybo-z7', 'arty-z7', 'icebreaker', 'ulx3s', 'tangnano9k', 'de10-lite']) {
  uiTest(`#5849 #8134 Try it: the ${board}'s BTN0 on the event-driven engine: clicked and let go, back up within a second, the design's LED0 off`, E, async (page) => {
    await tryOn(page, board, `TryBtnEvent-${board}`);
    const rest = await click(page, 'a click');
    await letGo(page, 'a click');
    await backToRest(page, rest, 'a click');
    if (board === 'basys2') {
      // clicked again at once: a new hold, let go as soon
      const r2 = await click(page, 'clicked again', { hold: 20 });
      await letGo(page, 'clicked again');
      await backToRest(page, r2, 'clicked again');
      // a long press, two seconds: let go at once
      await click(page, 'a long press', { hold: 2000 });
      await page.waitFor((b) => !document.querySelector(b).classList.contains('on'), [BTN], { what: 'a long press: let go at once', timeout: 300 });
      // let go away from the button: the button holds the pointer, its release its own
      const at = await centre(page, BTN);
      await page.mouse('mouseMoved', at.x, at.y);
      await page.mouse('mousePressed', at.x, at.y);
      await page.mouse('mouseMoved', at.x + 200, at.y - 200, { buttons: 1 });
      await page.mouse('mouseReleased', at.x + 200, at.y - 200);
      await letGo(page, 'let go away from it');
      // the pointer cancelled (the browser took the gesture): let go as a release
      await page.mouse('mousePressed', at.x, at.y);
      assert.equal(await down(page), true);
      await page.eval((b) => document.querySelector(b).dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 })), BTN);
      await letGo(page, 'the pointer cancelled');
      await page.mouse('mouseReleased', at.x, at.y);
    }
    await noWarnings(page);
  }, { timeout: 150000 });
}
