// UI: Try it's board's push buttons (the Board Emulator's until #8051 phase 6), on a Basys2, on the bench's drawing
// (#8372 phase 6g, #8503: the old Try it view's board gone): a tablet's long press (no context menu over the board, the
// button held until released, #1985, #8506), a short click held down as a real press (#3109) until the design's
// debouncer took it, a long one let go at once, a click let go by a power cycle. (Paused, kept down until Run took it,
// #5331: test/ui/emu-paused-press.test.js; the event-driven engine's: test/ui/try-buttons-event.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard, aimAtPart } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const COUNTER = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is
  port (clk : in std_logic;
        sw  : in std_logic_vector(7 downto 0);
        led : out std_logic_vector(7 downto 0));
end cnt;
architecture rtl of cnt is
  signal q : unsigned(27 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then q <= q + 1; end if;
  end process;
  led <= std_logic_vector(q(27 downto 20)) xor sw;
end rtl;
`;

const BAR = '.doc:not([hidden]) .try-panel';   // (the bench's Try it bar: its Run / Pause, rate, Power cycle, #8372)
// the board's time (ps), once a frame or two went by (a run in flight in)
const now = (page) => page.eval(() => window.Silinx.active.circuitEditor.sim().time * 1000);
async function settledNow(page) {
  await page.eval(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return now(page);
}
// (BTN0 drawn pressed, LED0 drawn lit, on the bench's drawing of the board `sel`)
const pressed = (page, sel) => page.eval((s) => document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`).classList.contains('circ-bd-pressed'), sel);
const lit = (page, sel) => page.eval((s) => document.querySelector(`${s} [data-part=led0]`).classList.contains('circ-bd-on'), sel);

uiTest('#1985 #8506 a tablet\'s long press on a push button: no context menu over the board, the button stays pressed until released', E, async (page) => {
  await makeProject(env, { name: 'EmuTouch', board: 'basys2', files: { 'basys2/src/cnt.vhd': COUNTER }, top: 'cnt' });
  await page.openProject('EmuTouch');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  // a finger down on BTN0 (a real touch), then the browser's long press: its contextmenu event, on the button and on the
  // board, cancelled (the old view's no menu over the board)
  const lift = await clickOnBoard(page, sel, 'btn0', { hold: true, touch: true });
  await page.waitFor((s) => document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`).classList.contains('circ-bd-pressed'), [sel], { what: 'the button pressed' });
  const r = await page.eval((s) => {
    const menu = (el) => { const b = el.getBoundingClientRect(); return !el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 })); };
    const btn = document.querySelector(`${s} [data-part=btn0]`);
    return { onBtn: menu(btn), onBoard: menu(document.querySelector(`${s} .emu-pcb-art`)), stillHeld: btn.querySelector('.circ-bd-btn').classList.contains('circ-bd-pressed'), menus: document.querySelectorAll('.menu-popup').length };
  }, sel);
  await lift();
  await page.waitFor((s) => !document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`).classList.contains('circ-bd-pressed'), [sel], { what: 'the button released' });
  assert.deepEqual(r, { onBtn: true, onBoard: true, stillHeld: true, menus: 0 });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { skip: chromeOnly, timeout: 180000 });   // (CDP touch: Chrome only, #2038)

// a debouncer of 50 cycles on BTN0 (the examples': 20 ms, a million cycles at 50 MHz), LED0 toggled per press
const DEBOUNCED = `library ieee; use ieee.std_logic_1164.all;
entity deb is
  port (clk : in std_logic;
        btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0));
end deb;
architecture rtl of deb is
  constant STABLE : integer := 50;
  signal s0, s1, level, toggle : std_logic := '0';
  signal count : integer range 0 to STABLE := 0;
begin
  process (clk) begin
    if rising_edge(clk) then
      s0 <= btn(0); s1 <= s0;
      if s1 = level then count <= 0;
      elsif count = STABLE - 1 then
        count <= 0; level <= s1;
        if s1 = '1' then toggle <= not toggle; end if;
      else count <= count + 1;
      end if;
    end if;
  end process;
  led <= "0000000" & toggle;
end rtl;
`;

uiTest('#3109 a short click on a push button: held down until the design saw a real press, taken by its debouncer; a long one let go at once; let go by a power cycle', E, async (page) => {
  await makeProject(env, { name: 'EmuClick', board: 'basys2', files: { 'basys2/src/deb.vhd': DEBOUNCED }, top: 'deb' });
  await page.openProject('EmuClick');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  // 1 kHz: a real press, 100 cycles; a click of a few milliseconds, a few cycles (the old emulator: missed)
  await page.eval((b) => { const s = document.querySelector(`${b} .sysemu-speed`); s.value = 'hz:1000'; s.dispatchEvent(new Event('change', { bubbles: true })); }, BAR);
  const CYCLE = 20000;   // (ps: the Basys2's 50 MHz)
  const off = await lit(page, sel);
  await settledNow(page);
  const at = await aimAtPart(page, sel, 'btn0');
  const t0 = await settledNow(page);
  await page.mouse('mouseMoved', at.x, at.y);
  await page.mouse('mousePressed', at.x, at.y);
  assert.equal(await pressed(page, sel), true, 'BTN0 pressed');
  await page.mouse('mouseReleased', at.x, at.y);
  // let go but still down (drawn pressed) until 100 cycles on, then up; LED0 toggled by the press. (Read with the board's
  // time: a slow page's run in flight may take it past the 100 cycles before the button is looked at, up then rightly, #4369)
  const clicked = { on: await pressed(page, sel), now: await now(page) };
  assert.ok(clicked.on || clicked.now >= t0 + 100 * CYCLE, `held down after the click until 100 cycles on (up at ${(clicked.now - t0) / CYCLE} cycles)`);
  await page.waitFor((s) => !document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`).classList.contains('circ-bd-pressed'), [sel], { what: 'BTN0 let go' });
  assert.ok(await now(page) >= t0 + 100 * CYCLE, 'down for 100 cycles at least');
  await page.waitFor((s, b) => document.querySelector(`${s} [data-part=led0]`).classList.contains('circ-bd-on') !== b, [sel, off], { what: 'LED0 toggled by the press' });
  // a press longer than a real one (the slow page's case, #4369): let go at once, LED0 toggled back by it (BTN0 up
  // 100 cycles first: the debouncer's 50 to take the release)
  const on = await lit(page, sel);
  const up0 = await settledNow(page);
  await page.waitFor((t) => window.Silinx.active.circuitEditor.sim().time * 1000 >= t, [up0 + 100 * CYCLE], { what: 'BTN0 up 100 cycles' });
  const t1 = await settledNow(page);
  await page.mouse('mousePressed', at.x, at.y);
  await page.waitFor((t) => window.Silinx.active.circuitEditor.sim().time * 1000 >= t, [t1 + 400 * CYCLE], { what: 'BTN0 down 400 cycles' });
  await settledNow(page);
  await page.mouse('mouseReleased', at.x, at.y);
  assert.equal(await pressed(page, sel), false, 'a press longer than 100 cycles let go at once');
  await page.waitFor((s, b) => document.querySelector(`${s} [data-part=led0]`).classList.contains('circ-bd-on') !== b, [sel, on], { what: 'LED0 toggled back by the long press' });
  assert.equal(await lit(page, sel), off, 'LED0 as before the two presses');
  // let go, then a power cycle (the board's time from 0 again) before the 100 cycles: let go then
  await page.mouse('mousePressed', at.x, at.y);
  await page.mouse('mouseReleased', at.x, at.y);
  await page.click(`${BAR} .sysemu-restart`);
  await page.waitFor((s) => document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`)?.classList.contains('circ-bd-pressed') === false, [sel], { what: 'BTN0 let go by the power cycle', timeout: 120000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  // (Try it checks the design first: its unused buttons said)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))),
    ['WARNING:Silinx:647 - "basys2/src/deb.vhd" Line 4: Input <btn<3:1>> is never used.']);
}, { timeout: 300000 });

// #8512 (the old view's): a push button Shift+clicked stays pressed until it is Shift+clicked again, the design seeing it
// held all along (LED0 lit while BTN0 is down); clicked, it is pressed only while the pointer is down (#3109's)
const FOLLOW = `library ieee; use ieee.std_logic_1164.all;
entity follow is
  port (btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0));
end follow;
architecture rtl of follow is
begin
  led <= "0000000" & btn(0);
end rtl;
`;
uiTest('#8512 a push button Shift+clicked stays pressed until Shift+clicked again, the design seeing it held', E, async (page) => {
  await makeProject(env, { name: 'EmuLatch', board: 'basys2', files: { 'basys2/src/follow.vhd': FOLLOW }, top: 'follow' });
  await page.openProject('EmuLatch');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  const at = await aimAtPart(page, sel, 'btn0');
  const shiftClick = async () => { await page.mouse('mousePressed', at.x, at.y, { modifiers: 8 }); await page.mouse('mouseReleased', at.x, at.y, { modifiers: 8 }); };
  await shiftClick();
  await page.waitFor((s) => document.querySelector(`${s} [data-part=led0]`).classList.contains('circ-bd-on'), [sel], { what: 'LED0 lit by BTN0 held' });
  // (still held a second of the board's time on, ten times a real press's hold, #3109: drawn pressed, LED0 lit)
  const t0 = await now(page);
  await page.waitFor((t) => window.Silinx.active.circuitEditor.sim().time * 1000 >= t, [t0 + 1e12], { what: 'a second of the board\'s time', timeout: 60000 });
  await settledNow(page);
  assert.deepEqual([await pressed(page, sel), await lit(page, sel)], [true, true], 'BTN0 kept pressed');
  // Shift+clicked again: let go at once (not held a real press's length, a hold the person ended), LED0 dark
  await shiftClick();
  await page.eval(() => new Promise((r) => requestAnimationFrame(() => r())));
  assert.equal(await pressed(page, sel), false, 'BTN0 let go at once');
  await page.waitFor((s) => !document.querySelector(`${s} [data-part=led0]`).classList.contains('circ-bd-on'), [sel], { what: 'LED0 dark' });
  // paused: held by a Shift+click, let go by another at once, the board's time still (the old view's usability steps)
  await page.click(`${BAR} .sysemu-run`);
  await shiftClick();
  assert.equal(await pressed(page, sel), true, 'BTN0 kept pressed while paused');
  const t1 = await settledNow(page);
  await shiftClick();
  await page.eval(() => new Promise((r) => requestAnimationFrame(() => r())));
  assert.deepEqual([await pressed(page, sel), await now(page)], [false, t1], 'BTN0 let go at once while paused');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))),
    ['WARNING:Silinx:647 - "basys2/src/follow.vhd" Line 3: Input <btn<3:1>> is never used.']);
}, { timeout: 300000 });
