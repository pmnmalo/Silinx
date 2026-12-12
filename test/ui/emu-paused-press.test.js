// UI: a push button of Try it's board clicked or tapped while it is paused (#5331; #8051 phase 6b: the Board Emulator's
// test moved to Try it): kept down, lit, until the design has run with it (100 ms of the board's time,
// core/emulate-press.js pressEnd, as a click while it runs, #3109), so that Run takes it: the old emulator let it go at
// once, the press never seen. On both engines (compiled, event-driven), by the mouse on the board's button and by a
// finger on the phone's strip (web/js/emulator-touch.js). A power cycle lets it go. The synthesis's warning on the unused
// buttons, no other.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { tryOwn, TRY_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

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
const CYCLE = 20000;   // (ps: the Basys2's 50 MHz)
const EMU = '.doc:not([hidden]) .sys-emu';
const emu = (page, what) => page.eval((d, w) => { const e = window.SilinxApp.findDoc(d).emulator; return w === 'running' ? e.state().running : e.state().now; }, TRY_DOC, what);
// the board's time, once the run in flight (its worker's) is in: the same twice, 300 ms apart
async function settledNow(page) {
  for (let t = await emu(page, 'now'); ;) {
    await new Promise((r) => setTimeout(r, 300));
    const t2 = await emu(page, 'now');
    if (t2 === t) return t;
    t = t2;
  }
}
const BOARD_BTN = `${EMU} [data-part=btn0] .emu-btn`;
const STRIP_BTN = `${EMU} .emu-touch button:last-child`;   // (BTN0: the board's order, SW7 … BTN0)
// (the engine chosen for every Try it: its side panel's, remembered, web/js/system-emu-side.js)
const setEngine = (page, e) => page.eval(async (x) => { const [{ prefKey }, { ENGINE_KEY }] = await Promise.all([import('/js/prefs.js'), import('/core/emulate-engine.js')]); if (x) localStorage.setItem(prefKey(ENGINE_KEY), x); else localStorage.removeItem(prefKey(ENGINE_KEY)); }, e);
const up = (page) => page.waitFor((b) => document.querySelector(b)?.classList.contains('on') === false, [BOARD_BTN], { what: 'BTN0 let go', timeout: 60000 });
const btn0 = (page) => page.eval((b) => document.querySelector(b).classList.contains('on'), BOARD_BTN);
const led0 = (page) => page.eval((e) => document.querySelector(`${e} [data-part=led0] .emu-led`).style.background, EMU);
const centre = (page, sel) => page.eval((s) => {
  const el = document.querySelector(s);
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, sel);
// the browser's console: no warning; Silinx's: the synthesis's one on the debouncer's BTN3 … BTN1, no other
async function warnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]),
    ['(1)', 'WARNING:Silinx:647 - "basys2/src/deb.vhd" Line 4: Input <btn<3:1>> is never used.▸ Explanation and fix']);
}

for (const engine of ['compiled', 'event']) for (const by of ['mouse', 'touch']) {
  uiTest(`#5331 Try it, ${engine} engine: BTN0 ${by === 'mouse' ? 'clicked' : 'tapped on the strip'} while paused, kept down until the design ran with it, its press taken on Run`, E, async (page) => {
    if (by === 'touch') await page.setViewport(375, 812);
    const name = `EmuPaused_${engine}_${by}`;
    await makeProject(env, { name, board: 'basys2', files: { 'basys2/src/deb.vhd': DEBOUNCED }, top: 'deb' });
    await page.openProject(name);
    assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
    await setEngine(page, engine);
    const node = await tryOwn(page);
    assert.equal(await page.eval((e, n) => document.querySelector(`${e} .sysemu-fpga[data-node="${n}"] .sysemu-engine`).value, EMU, node), engine);
    // 1 kHz: a real press, 100 cycles
    await page.eval((e) => { const s = document.querySelector(`${e} .sysemu-speed`); s.value = 'hz:1000'; s.dispatchEvent(new Event('change', { bubbles: true })); }, EMU);
    const off = await led0(page);
    await page.eval((d) => window.SilinxApp.findDoc(d).emulator.pause(), TRY_DOC);
    const t0 = await settledNow(page);
    assert.equal(await emu(page, 'running'), false, 'paused');
    // the press while paused: let go, but kept down (lit) since nothing ran with it yet
    if (by === 'mouse') {
      const at = await centre(page, BOARD_BTN);
      await page.mouse('mouseMoved', at.x, at.y);
      await page.mouse('mousePressed', at.x, at.y);
      assert.equal(await btn0(page), true, 'BTN0 pressed');
      await page.mouse('mouseReleased', at.x, at.y);
    } else {
      const at = await centre(page, STRIP_BTN);
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x, y: at.y, id: 1, radiusX: 1, radiusY: 1, force: 1 }] });
      await page.waitFor((b) => document.querySelector(b).classList.contains('on'), [BOARD_BTN], { what: 'BTN0 pressed' });
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await btn0(page), true, 'let go while paused, kept down');
    assert.equal(await settledNow(page), t0, 'nothing ran while paused');
    assert.equal(await led0(page), off, 'LED0 as it was while paused');
    // Run: the design runs with it, 100 cycles, then it is let go; LED0 toggled by the press
    await page.eval((d) => window.SilinxApp.findDoc(d).emulator.run(), TRY_DOC);
    await page.waitFor((b) => !document.querySelector(b).classList.contains('on'), [BOARD_BTN], { what: 'BTN0 let go once the design ran with it', timeout: 30000 });
    assert.ok(await emu(page, 'now') >= t0 + 100 * CYCLE, 'down for 100 cycles at least');
    await page.waitFor((e, b) => document.querySelector(`${e} [data-part=led0] .emu-led`).style.background !== b, [EMU, off], { what: 'LED0 toggled by the paused press', timeout: 30000 });
    // paused again, a click kept down, then a power cycle (the board's time from 0 again): let go then
    if (by === 'mouse') {
      await page.eval((d) => window.SilinxApp.findDoc(d).emulator.pause(), TRY_DOC);
      await settledNow(page);
      const at = await centre(page, BOARD_BTN);
      await page.mouse('mousePressed', at.x, at.y);
      await page.mouse('mouseReleased', at.x, at.y);
      assert.equal(await btn0(page), true, 'kept down while paused');
      await page.click(`${EMU} .sysemu-restart`);
      await up(page);
    }
    await warnings(page);
    await setEngine(page, null);
  }, by === 'touch' ? { tablet: 'portrait', timeout: 180000, skip: chromeOnly } : { timeout: 180000 });   // (CDP touch: Chrome only, #2038)
}
