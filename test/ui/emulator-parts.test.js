// UI: Try it's board's push buttons (the Board Emulator's until #8051 phase 6), on a Basys2: a tablet's long press
// (no context menu over the board, the button held until released, #1985), a short click held down as a real press
// (#3109) until the design's debouncer took it, kept down while paused (#5331), let go by a power cycle.
// (Try it's toolbar, board, Watch and status line: test/ui/system-emu-toolbar.test.js, system-emu-fpga.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { tryOwn, TRY_DOC } from './try-device.js';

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

const EMU = '.doc:not([hidden]) .sys-emu';
// Try it's board's time (ps)
const now = (page) => page.eval((d) => window.SilinxApp.findDoc(d).emulator.state().now, TRY_DOC);
// (its time once a frame or two went by: a run in flight in)
async function settledNow(page) {
  await page.eval(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return now(page);
}

uiTest('#1985 a tablet\'s long press on a push button: no context menu over the board, the button stays pressed until released', E, async (page) => {
  await makeProject(env, { name: 'EmuTouch', board: 'basys2', files: { 'basys2/src/cnt.vhd': COUNTER }, top: 'cnt' });
  await page.openProject('EmuTouch');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await tryOwn(page);
  const BTN = `${EMU} .emu-btn`;
  // (touched once it is what the touch would hit, at a place that held since the last poll, and drawn in a frame since:
  // the browser's hit test of a touch is its last frame's, #8325)
  await page.waitFor((s) => {
    const b = document.querySelector(s), r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const was = window.__touchAt; window.__touchAt = `${x},${y}`;
    return was === window.__touchAt && b.contains(document.elementFromPoint(x, y));
  }, [BTN], { what: 'the button under the touch, in place' });
  await page.eval(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const at = await page.eval((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, BTN);
  // a finger down on the button (a real touch), then the browser's long press: its contextmenu event
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
  // (not pressed: what is at the touch's point said too, #8325)
  await page.waitFor((s) => document.querySelector(s).classList.contains('on'), [BTN], { what: 'the button pressed' }).catch(async (e) => {
    const hit = await page.eval((p) => { const el = document.elementFromPoint(p.x, p.y); return el ? `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}` : 'nothing'; }, at);
    throw new Error(`${e.message}; at the touch (${at.x}, ${at.y}): ${hit}`);
  });
  const r = await page.eval((s, e) => {
    const btn = document.querySelector(s);
    const onBtn = !btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const onBoard = !document.querySelector(`${e} :is(.emu-board-wrap, .emu-board)`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    return { onBtn, onBoard, stillHeld: btn.classList.contains('on'), touchAction: getComputedStyle(btn).touchAction };
  }, BTN, EMU);
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitFor((s) => !document.querySelector(s).classList.contains('on'), [BTN], { what: 'the button released' });
  assert.deepEqual(r, { onBtn: true, onBoard: true, stillHeld: true, touchAction: 'none' });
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

uiTest('#3109 a short click on a push button: held down until the design saw a real press, taken by its debouncer; paused, kept down (#5331); let go by a power cycle', E, async (page) => {
  await makeProject(env, { name: 'EmuClick', board: 'basys2', files: { 'basys2/src/deb.vhd': DEBOUNCED }, top: 'deb' });
  await page.openProject('EmuClick');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await tryOwn(page);
  // 1 kHz: a real press, 100 cycles; a click of a few milliseconds, a few cycles (the old emulator: missed)
  await page.eval((e) => { const s = document.querySelector(`${e} .sysemu-speed`); s.value = 'hz:1000'; s.dispatchEvent(new Event('change')); }, EMU);
  // (the shown board's button, where it is once the board has run at the new rate: CI's slow page pressed beside it or
  // read another one, #4437)
  const BTN = `${EMU} [data-part=btn0] .emu-btn`;
  const btn0 = () => page.eval((b) => document.querySelector(b).classList.contains('on'), BTN);
  const led0 = () => page.eval((e) => document.querySelector(`${e} [data-part=led0] .emu-led`).style.background, EMU);
  const tool = (label) => page.click(`${EMU} .asm-toolbar button`, { text: label });
  const running = () => page.waitFor((e) => document.querySelector(`${e} .sysemu-run`)?.textContent === '⏸ Pause' && document.querySelector(`${e} [data-part=btn0] .emu-btn`), [EMU], { what: 'running', timeout: 120000 });
  const off = await led0();
  await settledNow(page);
  const at = await page.waitFor((b) => {
    // (scrolled into view first: on CI's runner the board may reach below the window, #4461; what is there instead said)
    const el = document.querySelector(b);
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect(), p = { x: r.x + r.width / 2, y: r.y + r.height / 2 }, at = document.elementFromPoint(p.x, p.y);
    if (at?.closest('.emu-btn') === el) return p;
    throw new Error(`at (${Math.round(p.x)}, ${Math.round(p.y)}) of ${innerWidth} x ${innerHeight}: ${at ? `${at.tagName}.${at.className}` : 'nothing'}`);
  }, [BTN], { what: 'BTN0 under its centre' });
  const t0 = await settledNow(page);
  await page.mouse('mouseMoved', at.x, at.y);
  await page.mouse('mousePressed', at.x, at.y);
  assert.equal(await btn0(), true, 'BTN0 pressed');
  await page.mouse('mouseReleased', at.x, at.y);
  // let go but still down (lit) until 100 cycles on, then up; LED0 toggled by the press. (Read with the board's time:
  // a slow page's run in flight may take it past the 100 cycles before the button is looked at, up then rightly, #4369)
  const seen = () => page.eval((b, d) => ({ on: document.querySelector(b).classList.contains('on'), now: window.SilinxApp.findDoc(d).emulator.state().now,
    btns: document.querySelectorAll(`${b}`).length, running: window.SilinxApp.findDoc(d).emulator.state().running }), BTN, TRY_DOC);
  const clicked = await seen();
  assert.ok(clicked.on || clicked.now >= t0 + 100 * 20000, `held down after the click until 100 cycles on (up at ${(clicked.now - t0) / 20000} cycles; ${JSON.stringify(clicked)})`);
  await page.waitFor((b) => !document.querySelector(b).classList.contains('on'), [BTN], { what: 'BTN0 let go' });
  assert.ok(await now(page) >= t0 + 100 * 20000, 'down for 100 cycles at least');
  await page.waitFor((e, b) => document.querySelector(`${e} [data-part=led0] .emu-led`).style.background !== b, [EMU, off], { what: 'LED0 toggled by the press' });
  // a press longer than a real one (the slow page's case, #4369): let go at once, LED0 toggled back by it (BTN0 up
  // 100 cycles first: the debouncer's 50 to take the release)
  const on = await led0();
  const up0 = await settledNow(page);
  await page.waitFor((d, t) => window.SilinxApp.findDoc(d).emulator.state().now >= t, [TRY_DOC, up0 + 100 * 20000], { what: 'BTN0 up 100 cycles' });
  const t1 = await settledNow(page);
  await page.mouse('mousePressed', at.x, at.y);
  await page.waitFor((d, t) => window.SilinxApp.findDoc(d).emulator.state().now >= t, [TRY_DOC, t1 + 400 * 20000], { what: 'BTN0 down 400 cycles' });
  await settledNow(page);
  await page.mouse('mouseReleased', at.x, at.y);
  assert.equal(await btn0(), false, 'a press longer than 100 cycles let go at once');
  await page.waitFor((e, b) => document.querySelector(`${e} [data-part=led0] .emu-led`).style.background !== b, [EMU, on], { what: 'LED0 toggled back by the long press' });
  assert.equal(await led0(), off, 'LED0 as before the two presses');
  // let go, then a power cycle (the board's time from 0 again, its board built again) before the 100 cycles: let go then
  await page.mouse('mousePressed', at.x, at.y);
  await page.mouse('mouseReleased', at.x, at.y);
  await tool('⟲ Power cycle');
  await running();
  assert.equal(await btn0(), false, 'BTN0 let go by the power cycle');
  // paused: a click kept down until the design ran with it (#5331): a Step, one cycle, keeps it down, LED0 as it was
  // (the whole of it, Run taking the press: test/ui/emu-paused-press.test.js)
  await tool('⏸ Pause');
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-run`).textContent === '▶ Run', [EMU], { what: 'paused' });
  await settledNow(page);
  await page.mouse('mousePressed', at.x, at.y);
  assert.equal(await btn0(), true, 'pressed');
  await page.mouse('mouseReleased', at.x, at.y);
  assert.equal(await btn0(), true, 'let go while paused, kept down');
  const t2 = await now(page);
  await tool('⏭ Step');
  await page.waitFor((d, t) => window.SilinxApp.findDoc(d).emulator.state().now === t + 20000, [TRY_DOC, t2], { what: 'one cycle on' });
  await settledNow(page);
  assert.equal(await btn0(), true, 'kept down after a Step, one cycle');
  assert.equal(await led0(), off, 'LED0 off since the power cycle, the press not taken yet');
  await tool('⟲ Power cycle');
  await page.waitFor((e) => document.querySelector(`${e} [data-part=btn0] .emu-btn`) && !document.querySelector(`${e} [data-part=btn0] .emu-btn`).classList.contains('on'), [EMU], { what: 'BTN0 let go by the power cycle, paused', timeout: 120000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  // (Try it checks the design first: its unused buttons said)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))),
    ['WARNING:Silinx:647 - "basys2/src/deb.vhd" Line 4: Input <btn<3:1>> is never used.']);
}, { timeout: 300000 });
