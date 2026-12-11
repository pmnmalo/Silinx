// UI: the parts of the Board Emulator (#405: out of mountEmulator in web/js/emulator.js), on a counter on a Basys2: the
// toolbar (emulator-toolbar.js: Pause / Run, Step, the engine, the clock rate, When hidden), the board
// (emulator-board.js: its LEDs, switches, buttons and power switch; a switch flips its LED; a short click held down as
// a real press, #3109), the side panel
// (emulator-side.js: a signal watched, its value), and the painting (emulator-paint.js: the status line, the LEDs
// drawn, Power off). The emulator's whole use: test/ui/sim-emu.test.js, emu-hidden.test.js, emu-engine.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { openBoardEmulator } from './board-emulator.js';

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

// a property of the emulator's view ('sim.now', 'held', 'paints' …)
const emu = (page, prop) => page.eval((p) => p.split('.').reduce((o, k) => o?.[k], window.SilinxApp.findDoc('emulator').view), prop);
const stat = (page) => page.eval(() => document.querySelector('.emu .stat').textContent);
async function openEmulator(page) {
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'emulator running' });
}
// the board's time, once the run in flight (the compiled engine's worker) is in
async function settledNow(page) {
  await page.waitFor(() => !window.SilinxApp.findDoc('emulator').view.sim.busy, [], { what: 'the last run in' });
  return emu(page, 'sim.now');
}

uiTest('#405 Board Emulator parts: the toolbar, the board, a watched signal, the status line', E, async (page) => {
  await makeProject(env, { name: 'EmuParts', board: 'basys2', files: { 'src/cnt.vhd': COUNTER }, top: 'cnt' });
  await page.openProject('EmuParts');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/cnt.vhd'));
  await openEmulator(page);
  const q = (s) => page.eval((x) => [...document.querySelectorAll(x)].map((e) => e.textContent), s);
  // ---- the toolbar: running; its selectors, the engine and when hidden in its menu (#2666)
  assert.deepEqual(await q('.emu-bar > button:not(.emu-props-btn):not(.emu-zoom)'), ['⏸ Pause', '⏭ Step', '⟲ Power cycle']);   // (☰ Properties: narrow only, emulator-panels.test.js)
  // (the zoom tools, #6816: icons with their titles, as the Schematic editor's, #6879)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-bar > button.emu-zoom')].map((b) => [b.textContent, b.title, !!b.querySelector('svg')])),
    [['', 'Zoom In', true], ['', 'Zoom Out', true], ['', 'Zoom to Fit: the whole board in the window', true]]);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-bar > select')].map((s) => [s.value, s.options.length])), [['', 5], ['real', 8]]);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-bar .tb-more-menu [role=menuitemradio]')].map((b) => [b.textContent, b.getAttribute('aria-checked')])),
    [['✓Compiled (real speed)', 'true'], ['Event-driven (debugging)', 'false'], ['✓Pause', 'true'], ['Keep running', 'false']]);   // (menu items, #2846)
  // ---- the board: 8 LEDs, 8 switches, 4 buttons, the power switch
  assert.deepEqual(await page.eval(() => ['.emu-led', '.emu-sw', '.emu-btn', '.emu-power'].map((s) => document.querySelectorAll(s).length)), [8, 8, 4, 1]);
  // ---- Pause: Run shown; Step: one clock cycle (20 ns) further
  await page.click('.emu-bar button', { text: '⏸ Pause' });
  assert.deepEqual(await q('.emu-bar > button:not(.emu-props-btn):not(.emu-zoom)'), ['▶ Run', '⏭ Step', '⟲ Power cycle']);
  const t0 = await settledNow(page);
  await page.click('.emu-bar button', { text: '⏭ Step' });
  await page.waitFor((t) => window.SilinxApp.findDoc('emulator').view.sim.now === t + 20000 && !window.SilinxApp.findDoc('emulator').view.sim.busy, [t0], { what: 'one cycle on' });
  assert.match(await stat(page), /^t = [\d.]+ [mun]?s · [\d,]+ cycles$/);
  // ---- a switch: SW0 on flips LED0 (led = q xor sw) at the next step
  const led0 = () => page.eval(() => document.querySelectorAll('.emu-led')[0].style.background);
  const before0 = await led0();
  await page.eval(() => document.querySelectorAll('.emu-sw')[0].click());
  await page.click('.emu-bar button', { text: '⏭ Step' });
  await page.waitFor((b) => document.querySelectorAll('.emu-led')[0].style.background !== b, [before0], { what: 'LED0 flipped by SW0' });
  // ---- the side panel: q watched, its value shown (the Watch's list: the oscilloscope's channels have their own, #5383)
  // (each signal named from the top, its whole path in its title, #6812, #6879)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.emu-watch select option')].map((o) => [o.textContent, o.title])),
    [['Add a signal to watch…', ''], ['clk', 'cnt.clk'], ['sw', 'cnt.sw'], ['led', 'cnt.led'], ['q', 'cnt.q']]);
  await page.eval(() => { const s = document.querySelector('.emu-watch select'); s.value = [...s.options].find((o) => o.title === 'cnt.q').value; s.dispatchEvent(new Event('change')); });
  await page.click('.emu-bar button', { text: '⏭ Step' });
  await page.waitFor(() => /^[01]{28} \([0-9A-F]+h\)$/.test(document.querySelector('.emu-side tbody tr:last-child td:nth-child(2)')?.textContent || ''), [], { what: 'q watched' });
  // ---- the power switch: off, the status line says so
  await page.eval(() => document.querySelector('.emu-power').click());
  await page.waitFor(() => document.querySelector('.emu .stat').textContent === 'Power off', [], { what: 'Power off' });
  // (the status line: the emulator's last line, not in its toolbar, #2763; in both interfaces, #3920)
  assert.deepEqual(await page.eval(() => { const emu = document.querySelector('.emu'), st = emu.querySelector(':scope > .doc-status');
    return [emu.lastElementChild === st, !!emu.querySelector('.emu-bar .stat'), st.getClientRects().length > 0, !!st.querySelector('.stat')]; }), [true, false, true, true]);
});

uiTest('#1985 a tablet\'s long press on a push button: no context menu over the board, the button stays pressed until released', E, async (page) => {
  await makeProject(env, { name: 'EmuTouch', board: 'basys2', files: { 'src/cnt.vhd': COUNTER }, top: 'cnt' });
  await page.openProject('EmuTouch');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/cnt.vhd'));
  await openEmulator(page);
  const at = await page.eval(() => { const b = document.querySelector('.emu-btn').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
  // a finger down on the button (a real touch), then the browser's long press: its contextmenu event
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y }] });
  await page.waitFor(() => document.querySelector('.emu-btn').classList.contains('on'), [], { what: 'the button pressed' });
  const r = await page.eval(() => {
    const btn = document.querySelector('.emu-btn');
    const onBtn = !btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const onBoard = !document.querySelector('.emu-board-wrap, .emu-board').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    return { onBtn, onBoard, stillHeld: btn.classList.contains('on'), touchAction: getComputedStyle(btn).touchAction };
  });
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitFor(() => !document.querySelector('.emu-btn').classList.contains('on'), [], { what: 'the button released' });
  assert.deepEqual(r, { onBtn: true, onBoard: true, stillHeld: true, touchAction: 'none' });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { skip: chromeOnly });   // (CDP touch: Chrome only, #2038)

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
  await makeProject(env, { name: 'EmuClick', board: 'basys2', files: { 'src/deb.vhd': DEBOUNCED }, top: 'deb' });
  await page.openProject('EmuClick');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('src/deb.vhd'));
  await openEmulator(page);
  // 1 kHz: a real press, 100 cycles; a click of a few milliseconds, a few cycles (the old emulator: missed)
  await page.eval(() => { const s = document.querySelector('.doc:not([hidden]) .emu-speed'); s.value = '1000'; s.dispatchEvent(new Event('change')); });
  // (the shown emulator's button, where it is once the board has run at the new rate: CI's slow page pressed beside
  // it or read another one, #4437)
  const BTN = '.doc:not([hidden]) [data-part=btn0] .emu-btn';
  const btn0 = () => page.eval((b) => document.querySelector(b).classList.contains('on'), BTN);
  const led0 = () => page.eval(() => document.querySelector('.doc:not([hidden]) [data-part=led0] .emu-led').style.background);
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
  // a slow page's run in flight, up to a quarter of a second's cycles, #3727, may take it past the 100 cycles before
  // the button is looked at, up then rightly, #4369)
  const seen = () => page.eval((b) => ({ on: document.querySelector(b).classList.contains('on'), now: window.SilinxApp.findDoc('emulator').view.sim.now,
    btns: document.querySelectorAll('[data-part=btn0] .emu-btn').length, running: window.SilinxApp.findDoc('emulator').view.running }), BTN);
  const clicked = await seen();
  assert.ok(clicked.on || clicked.now >= t0 + 100 * 20000, `held down after the click until 100 cycles on (up at ${(clicked.now - t0) / 20000} cycles; ${JSON.stringify(clicked)})`);
  await page.waitFor((b) => !document.querySelector(b).classList.contains('on'), [BTN], { what: 'BTN0 let go' });
  assert.ok(await emu(page, 'sim.now') >= t0 + 100 * 20000, 'down for 100 cycles at least');
  await page.waitFor((b) => document.querySelector('[data-part=led0] .emu-led').style.background !== b, [off], { what: 'LED0 toggled by the press' });
  // a press longer than a real one (the slow page's case, #4369): let go at once, LED0 toggled back by it (BTN0 up
  // 100 cycles first: the debouncer's 50 to take the release)
  const on = await led0();
  const up0 = await settledNow(page);
  await page.waitFor((t) => window.SilinxApp.findDoc('emulator').view.sim.now >= t, [up0 + 100 * 20000], { what: 'BTN0 up 100 cycles' });
  const t1 = await settledNow(page);
  await page.mouse('mousePressed', at.x, at.y);
  await page.waitFor((t) => window.SilinxApp.findDoc('emulator').view.sim.now >= t, [t1 + 400 * 20000], { what: 'BTN0 down 400 cycles' });
  await settledNow(page);
  await page.mouse('mouseReleased', at.x, at.y);
  assert.equal(await btn0(), false, 'a press longer than 100 cycles let go at once');
  await page.waitFor((b) => document.querySelector('[data-part=led0] .emu-led').style.background !== b, [on], { what: 'LED0 toggled back by the long press' });
  assert.equal(await led0(), off, 'LED0 as before the two presses');
  // let go, then a power cycle (the board's time from 0 again) before the 100 cycles: let go then
  await page.mouse('mousePressed', at.x, at.y);
  await page.mouse('mouseReleased', at.x, at.y);
  await page.click('.emu-bar button', { text: '⟲ Power cycle' });
  await page.waitFor(() => !document.querySelector('[data-part=btn0] .emu-btn').classList.contains('on'), [], { what: 'BTN0 let go by the power cycle' });
  // paused: a click kept down until the design ran with it (#5331): a Step, one cycle, keeps it down, LED0 as it was
  // (the whole of it, Run taking the press: test/ui/emu-paused-press.test.js)
  await page.click('.emu-bar button', { text: '⏸ Pause' });
  await page.mouse('mousePressed', at.x, at.y);
  assert.equal(await btn0(), true, 'pressed');
  await page.mouse('mouseReleased', at.x, at.y);
  assert.equal(await btn0(), true, 'let go while paused, kept down');
  await page.click('.emu-bar button', { text: '⏭ Step' });
  await settledNow(page);
  assert.equal(await btn0(), true, 'kept down after a Step, one cycle');
  assert.equal(await led0(), off, 'LED0 off since the power cycle, the press not taken yet');
  await page.click('.emu-bar button', { text: '⟲ Power cycle' });
  await page.waitFor(() => !document.querySelector('[data-part=btn0] .emu-btn').classList.contains('on'), [], { what: 'BTN0 let go by the power cycle, paused' });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
