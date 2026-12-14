// UI: a push button of Try it's board clicked or tapped while it is paused (#5331; #8051 phase 6b: the Board Emulator's
// test moved to Try it; on the bench's Try it since #8372, #8457): kept down, drawn pressed, until the design has run with
// it (100 ms of the user's time at the set rate, core/emulate-press.js pressEnd, as a click while it runs, #3109), so that
// Run takes it: the old emulator let it go at once, the press never seen. On both engines (compiled, event-driven), by
// the mouse and by a finger on the board's drawing. A power cycle lets it go. The synthesis's warning on the unused
// buttons, no other.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard } from './try-device.js';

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
const BAR = '.doc:not([hidden]) .try-panel';   // (the bench's Try it bar: its Run / Pause, rate, Power cycle, #8372)
// (the board's time, ps; whether it runs: its Run button says Pause)
const now = (page) => page.eval(() => window.Silinx.active.circuitEditor.sim().time * 1000);
const running = (page) => page.eval((b) => /Pause/.test(document.querySelector(`${b} .sysemu-run`).textContent), BAR);
const runOrPause = (page) => page.click(`${BAR} .sysemu-run`);
// the board's time, once the run in flight (its worker's) is in: the same twice, 300 ms apart
async function settledNow(page) {
  for (let t = await now(page); ;) {
    await new Promise((r) => setTimeout(r, 300));
    const t2 = await now(page);
    if (t2 === t) return t;
    t = t2;
  }
}
// (the engine chosen for every Try it: its box's in the Try it panel, remembered, web/js/bench-emu-side.js)
const setEngine = (page, e) => page.eval(async (x) => { const [{ prefKey }, { ENGINE_KEY }] = await Promise.all([import('/js/prefs.js'), import('/core/emulate-engine.js')]); if (x) localStorage.setItem(prefKey(ENGINE_KEY), x); else localStorage.removeItem(prefKey(ENGINE_KEY)); }, e);
// (BTN0 drawn pressed, LED0 drawn lit, on the bench's drawing of the board `sel`)
const btn0 = (page, sel) => page.eval((s) => document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`).classList.contains('circ-bd-pressed'), sel);
const led0 = (page, sel) => page.eval((s) => document.querySelector(`${s} [data-part=led0]`).classList.contains('circ-bd-on'), sel);
// the browser's console: no warning; Silinx's: the synthesis's one on the debouncer's BTN3 … BTN1, no other
async function warnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]),
    ['(1)', 'WARNING:Silinx:647 - "basys2/src/deb.vhd" Line 4: Input <btn<3:1>> is never used.▸ Explanation and fix']);
}

for (const engine of ['compiled', 'event']) for (const by of ['mouse', 'touch']) {
  uiTest(`#5331 #8457 Try it, ${engine} engine: BTN0 ${by === 'mouse' ? 'clicked' : 'tapped'} on the board's drawing while paused, kept down until the design ran with it, its press taken on Run`, E, async (page) => {
    if (by === 'touch') await page.setViewport(375, 812);
    const name = `EmuPaused_${engine}_${by}`;
    await makeProject(env, { name, board: 'basys2', files: { 'basys2/src/deb.vhd': DEBOUNCED }, top: 'deb' });
    await page.openProject(name);
    assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
    await setEngine(page, engine);
    const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
    assert.equal(await page.waitFor((n) => document.querySelector(`.doc:not([hidden]) .sysemu-fpga[data-node="${n}"] .sysemu-engine`)?.value, [node], { what: 'its box\'s engine' }), engine);
    // 1 kHz: a real press, 100 cycles
    await page.eval((b) => { const s = document.querySelector(`${b} .sysemu-speed`); s.value = 'hz:1000'; s.dispatchEvent(new Event('change', { bubbles: true })); }, BAR);
    const off = await led0(page, sel);
    await runOrPause(page);
    await page.waitFor((b) => /Run/.test(document.querySelector(`${b} .sysemu-run`).textContent), [BAR], { what: 'paused' });
    const t0 = await settledNow(page);
    assert.equal(await running(page), false, 'paused');
    // the press while paused: let go, but kept down (drawn pressed) since nothing ran with it yet
    const release = await clickOnBoard(page, sel, 'btn0', { hold: true, touch: by === 'touch' });
    await page.waitFor((s) => document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`).classList.contains('circ-bd-pressed'), [sel], { what: 'BTN0 pressed' });
    await release();
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await btn0(page, sel), true, 'let go while paused, kept down');
    assert.equal(await settledNow(page), t0, 'nothing ran while paused');
    assert.equal(await led0(page, sel), off, 'LED0 as it was while paused');
    // Run: the design runs with it, 100 cycles, then it is let go; LED0 toggled by the press
    await runOrPause(page);
    await page.waitFor((s) => !document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`).classList.contains('circ-bd-pressed'), [sel], { what: 'BTN0 let go once the design ran with it', timeout: 30000 });
    assert.ok(await now(page) >= t0 + 100 * CYCLE, 'down for 100 cycles at least');
    await page.waitFor((s, b) => document.querySelector(`${s} [data-part=led0]`).classList.contains('circ-bd-on') !== b, [sel, off], { what: 'LED0 toggled by the paused press', timeout: 30000 });
    // paused again, a click kept down, then a power cycle (the board's time from 0 again): let go then
    if (by === 'mouse') {
      await runOrPause(page);
      await page.waitFor((b) => /Run/.test(document.querySelector(`${b} .sysemu-run`).textContent), [BAR], { what: 'paused again' });
      await settledNow(page);
      await clickOnBoard(page, sel, 'btn0');
      await page.waitFor((s) => document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`).classList.contains('circ-bd-pressed'), [sel], { what: 'kept down while paused' });
      await page.click(`${BAR} .sysemu-restart`);
      await page.waitFor((s) => document.querySelector(`${s} [data-part=btn0] .circ-bd-btn`)?.classList.contains('circ-bd-pressed') === false, [sel], { what: 'BTN0 let go by the power cycle', timeout: 60000 });
    }
    await warnings(page);
    await setEngine(page, null);
  }, by === 'touch' ? { tablet: 'portrait', timeout: 180000, skip: chromeOnly } : { timeout: 180000 });   // (CDP touch: Chrome only, #2038)
}
