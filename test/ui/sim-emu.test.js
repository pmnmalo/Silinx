// UI: behavioural simulation in the ISim view (waveforms with values), Try it (the Board Emulator's until #8051 phase 6)
// on the Basys2, Nexys2 and Spartan-3E Starter Kit (LEDs, 7-segment display, LCD, rotary knob react to switches /
// buttons), the event-driven engine for a design the compiled one cannot run (#418), its VGA monitor (#420), the "Run
// anyway?" question of a simulation of a netlist with a cell that has no model (Try it's: test/ui/try-run-anyway.test.js).
// Try it on the bench's drawing (#8372 phase 6g, #8503: the old Try it view gone): its switches, buttons, knob and power
// switch clicked on the board's drawing, its run's controls in the Try it bar, its FPGA's box (engine, Watch, VGA
// monitor) in the Try it panel's body, the board's clock said in the console (#8496). The old view's power switch turned
// on from the keyboard has no counterpart (the bench's parts, a circuit's alike, are the pointer's).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, writeWs } from './harness.js';
import { ROOT } from '../examples-lib.mjs';
import { TEXTS, untranslated } from './i18n-check.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard, aimAtPart } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('ISim: Simulate Behavioral Model runs the test bench; waveforms and objects have values; run more from the command line', E, async (page) => {
  await makeProject(env, { name: 'SimPj', template: 'blinky-fpga' });
  await page.openProject('SimPj');
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_top');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view);
  // the initial run: 1 us
  await page.waitFor(() => /Sim Time: 1,000,000 ps/.test(document.querySelector('.isim-st-time')?.textContent || '') && !window.Silinx.active.view.state.running, [], { what: 'initial 1 us run', timeout: 20000 });
  const st = await page.eval(() => {
    const s = window.Silinx.active.view.state;
    return {
      rows: s.rows.map((r) => r.name),
      waves: Object.fromEntries(s.rows.map((r) => [r.name, r.sig?.wave?.t?.length ?? 0])),
      title: document.querySelector('.isim-title-text').textContent,
      objects: [...document.querySelectorAll('.isim-objs tbody tr')].map((tr) => [...tr.cells].slice(1, 3).map((c) => c.textContent)),
    };
  });
  assert.equal(st.title, 'tb_top');
  for (const n of ['clk', 'sw', 'btn', 'led']) assert.ok(st.rows.includes(n), `waveform row ${n}: ${st.rows}`);
  assert.ok(st.waves.clk >= 100, `clk toggles (${st.waves.clk} events in 1 us)`);
  const objs = Object.fromEntries(st.objects);
  assert.match(objs.led || '', /^[01]{8}$/, `led value in the Objects panel: ${JSON.stringify(st.objects)}`);
  assert.ok(objs.clk === '0' || objs.clk === '1');
  // the wave canvas has been drawn (not blank)
  // (drawn on the next animation frame: wait for it)
  await page.waitFor(() => {
    const c = document.querySelector('.isim-waves');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 16) colors.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return colors.size > 3;
  }, [], { what: 'the waveform canvas shows traces' });
  // SSim> run 500 ns
  await page.showMessages();
  await page.click('#mc-cmd input');   // (ISim's command line: the bottom console's, #925)
  await page.type('run 500 ns');
  await page.key('Enter');
  await page.waitFor(() => /Sim Time: 1,500,000 ps/.test(document.querySelector('.isim-st-time').textContent), [], { what: 'run 500 ns' });
  assert.match(await page.eval(() => Array.from(document.querySelector('.isim-console')?.children || [], (e) => e.textContent).join('\n')), /run 500 ns/);
  // the LEDs move every 64 clock cycles (1.28 us) in this test bench
  assert.ok(await page.eval(() => window.Silinx.active.view.state.rows.find((r) => r.name === 'led').sig.wave.t.length) >= 2, 'led changes');
  // the simulation process is marked OK
  await page.leftTab('design');
  assert.ok(await page.eval(() => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === 'Simulate Behavioral Model')?.querySelector('.status svg')));
});

// ---------------------------------------------------------------------------- Try it (the Board Emulator's until #8051 phase 6)
const EMU_7SEG = `library ieee; use ieee.std_logic_1164.all;
entity emu is
  port (clk : in std_logic;
        sw  : in std_logic_vector(7 downto 0);
        btn : in std_logic_vector(3 downto 0);
        led : out std_logic_vector(7 downto 0);
        seg : out std_logic_vector(6 downto 0);
        dp  : out std_logic;
        an  : out std_logic_vector(3 downto 0));
end emu;
architecture rtl of emu is
begin
  led <= sw(7 downto 1) & btn(0);                       -- LD0 = BTN0, LDk = SWk
  an  <= "1110";                                        -- digit 0 only
  seg <= "1111001" when sw(0) = '1' else "1000000";     -- shows 1 / 0 (active low, g..a)
  dp  <= not btn(1);                                    -- lit while BTN1 is pressed
end rtl;
`;

// (the project's own device in Try it on the bench, every port on its board: its node's id; its board's drawing's
// selector in `at.sel`; in the page, window.__board(node), what the node's board shows on the run, and window.__now(),
// the run's time in ps)
const at = { sel: null };
async function onBench(page) {
  const node = await tryOwnOnBench(page);
  at.sel = await boardArtOf(page, node);
  await page.eval(() => {
    const ed = () => window.Silinx.active.circuitEditor;
    window.__board = (n) => { const p = ed()?.getModel().parts.find((q) => (q.label || q.id) === n); return p ? ed().sim().boards()[p.id] ?? null : null; };
    window.__now = () => ed()?.sim()?.time * 1000;
  });
  return node;
}
async function emulatorProject(page, name, board, files, top) {
  await makeProject(env, { name, board, files, top });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true, 'every port is on a board resource');
  return onBench(page);
}
// (the Try it panel: its bar's controls, its body's FPGA box, #8372)
const EMU = '.doc:not([hidden]) .circuit-editor .circ-simbar', ED = '.doc:not([hidden]) .circuit-editor';
// a part of the board's drawing clicked (sw3, btn0, rot-cw…); `hold`: a button held, let go by what it returns
const widget = (page, part, opts = {}) => clickOnBoard(page, at.sel, part, opts);
// (Try it's state: its time, its board `n`'s LEDs and digits)
const now = (page) => page.eval(() => window.__now() ?? null);
const led = (page, n, k) => page.eval((x, i) => window.__board(x)?.leds?.[i] ?? 0, n, k);
const waitLed = (page, n, k, on) => page.waitFor((x, i, o) => { const v = window.__board(x)?.leds?.[i] ?? 0; return o ? v > 0.5 : v < 0.5; }, [n, k, on], { what: `LED ${k} ${on ? 'on' : 'off'}` });
const digit = (page, n, k) => page.eval((x, i) => window.__board(x)?.digits?.[i] || null, n, k);
// (the display as `is` says: 'a' its digit 0's segment a lit, 'not a' dark, 'dp' / 'not dp' its point, 'four' its four digits lit)
const waitDigit = (page, n, is, what) => page.waitFor((x, w) => {
  const ds = window.__board(x)?.digits ?? [];
  return { a: ds[0]?.seg[0] > 0.5, 'not a': ds[0]?.seg[0] < 0.5, dp: ds[0]?.dp > 0.5, 'not dp': ds[0]?.dp < 0.5, four: ds.filter(Boolean).length === 4 }[w];
}, [n, is], { what });
// (the console's lines)
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// (the power switch drawn on: its knob up)
const powerUp = (page) => page.eval((s) => { const k = document.querySelector(`${s} [data-part="power"] .circ-bd-pow-knob`), r = document.querySelector(`${s} [data-part="power"] .circ-bd-sw`); return +k.getAttribute('y') < +r.getAttribute('y') + 10; }, at.sel);
// (paused: no frame in flight any more, its time still)
async function paused(page) {
  await page.click(`${EMU} .sysemu-run`, { text: '⏸ Pause' });
  let t = await now(page);
  for (let k = 0; k < 50; k++) { await new Promise((r) => setTimeout(r, 100)); const t2 = await now(page); if (t2 === t) return t; t = t2; }
  assert.fail('Try it still running after Pause');
}

// #347: a manual clock on a button: Try it's, test/ui/try-manual-clock.test.js (#8051 phase 6)

for (const [board, name] of [['basys2', 'Basys2'], ['nexys2', 'Nexys2']]) {
  uiTest(`Try it (RTL) on the ${name}: switches and buttons drive the LEDs and the 7-segment display`, E, async (page) => {
    const id = await emulatorProject(page, `Emu_${board}`, board, { 'src/emu.vhd': EMU_7SEG }, 'emu');
    assert.equal(await page.eval((e) => document.querySelector(`${e} .sysemu-engine`).value, EMU), 'compiled', 'the design compiles: the compiled engine runs it');
    assert.ok((await lines(page)).some((l) => new RegExp(`^Try it: bench: ${id}: Clock clk: 50 MHz on the board`).test(l)), (await lines(page)).join('\n'));
    for (let k = 0; k < 8; k++) assert.ok(await led(page, id, k) < 0.5, `LD${k} off at start`);
    // the digit shows 0 (segments a..f on, g off)
    await waitDigit(page, id, 'a', 'digit 0 lit');
    let d = await digit(page, id, 0);
    assert.deepEqual(d.seg.map((x) => (x > 0.5 ? 1 : 0)), [1, 1, 1, 1, 1, 1, 0]);
    // SW3 on: LD3 on; SW0 on: the digit shows 1
    await widget(page, 'sw3');
    await waitLed(page, id, 3, true);
    assert.deepEqual(await page.eval((x) => Object.entries(window.__board(x).ins).filter(([, v]) => v).map(([k]) => k), id), ['sw3']);
    await widget(page, 'sw0');
    await waitDigit(page, id, 'not a', 'digit 0 showing 1');
    d = await digit(page, id, 0);
    assert.deepEqual(d.seg.map((x) => (x > 0.5 ? 1 : 0)), [0, 1, 1, 0, 0, 0, 0]);
    assert.equal(await digit(page, id, 1), null, 'AN1 is off: digit 1 dark');
    // BTN0 held: LD0 on; let go: off
    let up = await widget(page, 'btn0', { hold: true });
    await waitLed(page, id, 0, true);
    await up();
    await waitLed(page, id, 0, false);
    // BTN1: the point lit while the mouse button is down (active low)
    up = await widget(page, 'btn1', { hold: true });
    await waitDigit(page, id, 'dp', 'DP lit while BTN1 is held (active low)');
    await up();
    await waitDigit(page, id, 'not dp', 'DP dark again');
    // SW3 off again; Pause / Step (one clock cycle of its one FPGA, #5613) / Power cycle
    await widget(page, 'sw3');
    await waitLed(page, id, 3, false);
    const t1 = await paused(page);
    await page.click(`${EMU} .sysemu-step`);
    await page.waitFor((t) => window.__now() !== t, [t1], { what: 'the step run' });
    assert.equal(await now(page) - t1, 20000, 'one 50 MHz clock cycle');
    await page.click(`${EMU} .sysemu-restart`);
    await page.waitFor(() => window.__now() === 0, [], { what: 'power-cycled', timeout: 60000 });
    await page.click(`${EMU} .sysemu-run`, { text: '▶ Run' });
    await page.waitFor(() => window.__now() > 0, [], { what: 'running again', timeout: 60000 });
    // a signal in the Watch box (its side panel's FPGA box, #8051 phase 3d)
    await page.waitFor((e) => document.querySelector(`${e} .emu-watch-add`), [EMU], { what: 'the Watch' });
    await page.eval((e) => { const s = document.querySelector(`${e} .emu-watch-add`); s.value = [...s.options].find((o) => o.textContent.endsWith('led')).value; s.dispatchEvent(new Event('change')); }, EMU);
    await page.waitFor((e) => /^[01X]{8}/.test(document.querySelector(`${e} .emu-watch-val`)?.textContent || ''), [EMU], { what: 'led watched' });
    // the board's power switch (on its drawing, #8505): off = its LEDs and display dark (the Board Emulator's also stopped
    // its time and disabled Run / Step / Power cycle: Try it's switch is the board's alone, its bench running on, #8051 phase 3c)
    await widget(page, 'sw3');
    await waitLed(page, id, 3, true);
    assert.equal(await powerUp(page), true, 'drawn on');
    await widget(page, 'power');
    await page.waitFor((x) => window.__board(x)?.off === true, [id], { what: 'power off', timeout: 30000 });
    assert.equal(await powerUp(page), false, 'drawn off');
    assert.ok(await led(page, id, 3) < 0.5, 'LD3 dark without power');
    assert.equal(await digit(page, id, 0), null, 'the display dark without power');
    // a switch moved while off (SW0 on: Try it's Power cycle above started the board again with its switches off) is read
    // at power-up; on again: the design starts again
    await widget(page, 'sw0');
    await widget(page, 'power');
    await page.waitFor((x) => { const s = window.__board(x); return s && !s.off; }, [id], { what: 'power on', timeout: 30000 });
    await waitLed(page, id, 3, true);
    await page.waitFor((x) => window.__board(x)?.digits?.[0]?.seg.map((v) => (v > 0.5 ? 1 : 0)).join('') === '0110000', [id], { what: 'digit 0: 1 (SW0 turned on while off)' });
    assert.equal(await page.eval((e) => document.querySelector(`${e} .sysemu-run`).textContent, EMU), '⏸ Pause');
  });
}

// the number a digit of the display shows (its segments a..g lit), null when dark or not a decimal digit
const SEGS = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
const shown = (page, n) => page.eval((x) => window.__board(x)?.digits?.map((g) => (g ? g.seg.map((v) => (v > 0.5 ? 1 : 0)).join('') : null)) || [], n)
  .then((ds) => { const m = [3, 2, 1, 0].map((k) => SEGS.indexOf(ds[k] ?? '')); return m.some((x) => x < 0) ? null : Number(m.join('')); });

// #983: blinky counts the steps of its LED pattern on the 4-digit display, multiplexed (one digit per ms)
for (const [board, name] of [['basys2', 'Basys2'], ['nexys2', 'Nexys2']]) {
  uiTest(`Try it (RTL) on the ${name}: blinky's display counts the LED pattern's steps, four digits; SW0 resets it`, E, async (page) => {
    await makeProject(env, { name: `EmuBlinky_${board}`, template: 'blinky-fpga', board });
    await page.openProject(`EmuBlinky_${board}`);
    assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true, 'every port is on a board resource');
    const id = await onBench(page);
    assert.equal(await page.eval((e) => document.querySelector(`${e} .sysemu-engine`).value, EMU), 'compiled');
    // the four digits lit (the scan reached them all), counting from 0000
    await waitDigit(page, id, 'four', 'the four digits lit');
    const first = await shown(page, id);
    assert.ok(first !== null && first < 10, `a count from 0000: ${first}`);
    // BTN1 (faster) five times: 80 steps a second; the count goes on, past 0010
    // (each press held, then released, for 50 ms of the board's time: longer than its debounce, 3 ticks of 12.5 ms, #4377)
    const boardWait = async () => { const t = await now(page); await page.waitFor((t0) => window.__now() > t0 + 50e9, [t], { what: '50 ms on the board' }); };
    for (let i = 0; i < 5; i++) { const up = await widget(page, 'btn1', { hold: true }); await boardWait(); await up(); await boardWait(); }
    let n = first;
    for (const t0 = Date.now(); Date.now() - t0 < 30000 && !(n > 10); await new Promise((r) => setTimeout(r, 100))) n = (await shown(page, id)) ?? n;
    assert.ok(n > 10, `the display counts on: ${first} -> ${n}`);
    // SW0 (reset) on: 0000
    await widget(page, 'sw0');
    for (const t0 = Date.now(); Date.now() - t0 < 30000 && n !== 0; await new Promise((r) => setTimeout(r, 100))) n = await shown(page, id);
    assert.equal(n, 0, 'reset: 0000');
    assert.deepEqual(page.dialogs, []);
  });
}

const EMU_S3E = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity s3e is
  port (clk : in std_logic;
        sw : in std_logic_vector(3 downto 0);
        rot_a, rot_b, rot_center, btn_north : in std_logic;
        led : out std_logic_vector(7 downto 0);
        lcd_e, lcd_rs, lcd_rw : out std_logic;
        lcd_d : out std_logic_vector(3 downto 0));
end s3e;
architecture rtl of s3e is
  -- the knob: count on the rising edges of ROT_A (up when ROT_B = 0)
  signal cnt : unsigned(5 downto 0) := (others => '0');
  signal a_prev : std_logic := '1';
  -- the LCD, once SW0 is on: 4-bit mode, display on, "HI" (RS & nibble per transfer)
  type rom_t is array (0 to 6) of std_logic_vector(4 downto 0);
  constant ROM : rom_t := ("00010", "00000", "01100", "10100", "11000", "10100", "11001");
  signal step : integer range 0 to 7 := 0;
  signal ph : integer range 0 to 2 := 0;
begin
  process (clk) begin
    if rising_edge(clk) then
      a_prev <= rot_a;
      if rot_a = '1' and a_prev = '0' then
        if rot_b = '0' then cnt <= cnt + 1; else cnt <= cnt - 1; end if;
      end if;
      if sw(0) = '1' and step < 7 then
        if ph = 2 then ph <= 0; step <= step + 1; else ph <= ph + 1; end if;
      end if;
    end if;
  end process;
  led <= rot_center & btn_north & std_logic_vector(cnt);
  lcd_rw <= '0';
  lcd_e  <= '1' when ph = 1 and step < 7 else '0';
  lcd_rs <= ROM(step)(4) when step < 7 else '0';
  lcd_d  <= ROM(step)(3 downto 0) when step < 7 else "0000";
end rtl;
`;

uiTest('Try it (RTL) on the Spartan-3E Starter Kit: LCD text after a switch, rotary knob, knob push and direction buttons', E, async (page) => {
  const id = await emulatorProject(page, 'Emu_s3e', 's3e-starter', { 'src/s3e.vhd': EMU_S3E }, 's3e');
  // (the LCD's rows on the drawing, none while it is off: test/ui/circuit-try-fpga-io.test.js's)
  const lcd = () => page.eval((s) => [...document.querySelectorAll(`${s} .circ-bd-lcd`)].map((r) => r.dataset.text).join('').trim(), at.sel);
  assert.equal(await lcd(), '', 'the LCD is off before the design writes to it');
  await widget(page, 'sw0');
  await page.waitFor((s) => [...document.querySelectorAll(`${s} .circ-bd-lcd`)].map((r) => r.dataset.text).join('').trim() === 'HI', [at.sel], { what: 'LCD shows HI' });
  // power off: the LCD goes blank; on: the design starts again and writes HI (SW0 still on)
  await widget(page, 'power');
  await page.waitFor((s) => [...document.querySelectorAll(`${s} .circ-bd-lcd`)].every((r) => r.dataset.text === ''), [at.sel], { what: 'LCD blank without power' });
  await widget(page, 'power');
  await page.waitFor((s) => [...document.querySelectorAll(`${s} .circ-bd-lcd`)].map((r) => r.dataset.text).join('').trim() === 'HI', [at.sel], { what: 'LCD shows HI after power-up' });
  // the knob: ↻ counts up, ↺ counts down (LEDs 0..5 show the count)
  const turn = (dir) => widget(page, dir === 1 ? 'rot-cw' : 'rot-ccw');
  // (the count on LEDs 0..5: 2, or 63)
  const count = (n, what) => page.waitFor((x, c) => { const l = window.__board(x)?.leds ?? []; return c === 2 ? l[0] < 0.5 && l[1] > 0.5 : l.slice(0, 6).length === 6 && l.slice(0, 6).every((v) => v > 0.5); }, [id, n], { what });
  await turn(1);
  await waitLed(page, id, 0, true);
  await turn(1);
  await count(2, 'count 2');
  await turn(-1);
  await turn(-1);
  await turn(-1);
  await count(63, 'count -1 = 63');
  // the knob push (ROT_CENTER) and BTN_NORTH, held: the knob's push Shift+clicked, kept pressed (#8512), as a user holds
  // two buttons with one mouse (a second press with the button still down: Chrome's CDP sends it, WebKit none, #8566)
  const rot = await aimAtPart(page, at.sel, 'rot');
  await page.mouse('mousePressed', rot.x, rot.y, { modifiers: 8 });
  await page.mouse('mouseReleased', rot.x, rot.y, { modifiers: 8 });
  await waitLed(page, id, 7, true);
  await widget(page, 'btn_north', { hold: true });
  await waitLed(page, id, 6, true);
  // Try it in Portuguese: no untranslated text
  await paused(page);
  await page.eval(TEXTS);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden])')));
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden])')));
  await setLang('en');
  const db = await env.server.api('GET', '/api/devices');
  const same = [{ test: (s) => db.boards.some((b) => b.name === s) }, new RegExp(`^(${id}|s3e|led|sw|rot_\\w+|btn_\\w+|lcd_\\w+|clk|cnt|a_prev|step|ph)\\b`), /^@?[A-Z_0-9]+:? /, /^@?[A-Z_0-9]+ = /, /^t = [\d.]+ m?s$/];   // (Try it's time: read twice, changed)
  assert.deepEqual(untranslated(en, pt, same), []);
});

// #418: the engines. A design that cannot be compiled (a combinational loop) runs on the event-driven one, with the
// reason. (The compiled engine at the board's speed and the side panel's Engine to the event-driven one and back: Try it's,
// test/ui/system-emu-fpga.test.js "#8051 phase 3b …" and test/ui/try-engine.test.js, #8051 phase 6.) A counter at its
// real timing generic:
const EMU_COUNT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is
  generic (DIV : integer := 5000000);   -- 10 steps per second at 50 MHz
  port (clk : in std_logic; sw : in std_logic_vector(7 downto 0); led : out std_logic_vector(7 downto 0));
end cnt;
architecture rtl of cnt is
  signal n : integer range 0 to DIV - 1 := 0;
  signal q : unsigned(7 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if n = DIV - 1 then n <= 0; q <= q + 1; else n <= n + 1; end if;
    end if;
  end process;
  led <= std_logic_vector(q) xor sw;
end rtl;
`;
const EMU_LOOP = `library ieee; use ieee.std_logic_1164.all;
entity lp is port (sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0)); end lp;
architecture rtl of lp is
  signal a, b : std_logic;
begin
  a <= b xor sw(0);
  b <= a and sw(1);
  led <= a & b;
end rtl;
`;
// #918: the status line (t = … ns · … cycles · … kHz (…% of real time)) at the bar's end was flex-basis 0 with no minimum
// width: at some window widths the controls left it a few pixels or none, and it disappeared; now it takes a row of its
// own then, the whole line shown (no ellipsis), in every interface; at 600 px the zoom beside it (#6816) left room for it
// in us only, and the test failed now and then; the zoom now gives way, shortened (#7005). Try it's (#8051 phase 6): its
// status line's fields (its time, its load, its model, its zoom), each whole, inside the window, not covered, measured
// past 1 s of the board's time
uiTest('#918 Try it: its status line whole at every window width (a row of its own when the controls leave no room)', E, async (page) => {
  await emulatorProject(page, 'EmuStat', 'basys2', { 'src/cnt.vhd': EMU_COUNT }, 'cnt');
  await page.waitFor((e) => document.querySelectorAll(`${e} .doc-status .ds-f`).length >= 2 && window.__now() > 1e12, [ED], { what: 'the status line, past 1 s', timeout: 60000 });
  const cut = [];
  // (the Silinx interface: the Tasks one, #1149; its board Design's, the Emulate task's before #8051)
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  for (let w = 600; w <= 1920; w += 20) {
    await page.setViewport(w, 900);
    await page.eval(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const st = await page.eval((x) => [...document.querySelectorAll(`${x} .doc-status .ds-f`)].map((e) => {
      const r = e.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { text: e.textContent, whole: r.width > 0 && e.scrollWidth <= e.clientWidth + 1, inside: r.left >= 0 && r.right <= innerWidth, seen: !!hit && e.contains(hit) };
    }), ED);
    for (const f of st) if (!f.whole || !f.inside || !f.seen) cut.push(`${w} px: ${JSON.stringify(f)}`);
  }
  assert.deepEqual(cut, [], 'the whole status line, inside the window, not covered');
  await page.setViewport(1366, 768);
}, { timeout: 300000, build: { commit: 'abc1234', date: '2026-10-21 12:00' } });

uiTest('Try it: a design with a combinational loop runs on the event-driven engine, the reason said (and in Portuguese)', E, async (page) => {
  const id = await emulatorProject(page, 'EmuLoop', 'basys2', { 'src/lp.vhd': EMU_LOOP }, 'lp');
  assert.equal(await page.eval((e) => document.querySelector(`${e} .sysemu-engine`).value, EMU), 'event');
  // (the loop's first net in Yosys's netlist: a with Yosys 0.71, b with 0.70, #5634)
  await page.waitFor((t) => document.getElementById('console-warnings').textContent.includes(t), [`${id}: the event-driven engine runs it: its module lp does not compile for the compiled engine (combinational loop through 'a': not compiled)`], { what: 'a warning' });
  // SW0 on, SW1 off: a = 1, b = 0
  await widget(page, 'sw0');
  await waitLed(page, id, 1, true);
  // in Portuguese: no untranslated text; its side panel's Engine translated
  await paused(page);
  await page.eval(TEXTS);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden])')));
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden])')));
  assert.ok(pt.includes('Motor') && pt.includes('Compilado (velocidade real)') && pt.includes('Por eventos (depuração)'), pt.join(' | '));
  await setLang('en');
  const db = await env.server.api('GET', '/api/devices');
  const same = [{ test: (s) => db.boards.some((b2) => b2.name === s) }, new RegExp(`^(${id}|lp|led|sw)\\b`), /^@?[A-Z_0-9]+:? /, /^@?[A-Z_0-9]+ = /, /^t = [\d.]+ m?s$/];   // (Try it's time: read twice, changed)
  assert.deepEqual(untranslated(en, pt, same), []);
});

// #420: the VGA monitor on the Basys2 (test/fixtures/compiled-sim/vga_bars.vhd: colour bars, a blue square the
// switches move)
const VGA_UCF = `NET "clk" LOC = "B8"; NET "hsync" LOC = "J14"; NET "vsync" LOC = "K13";
NET "red<0>" LOC = "C14"; NET "red<1>" LOC = "D13"; NET "red<2>" LOC = "F13";
NET "green<0>" LOC = "F14"; NET "green<1>" LOC = "G13"; NET "green<2>" LOC = "G14";
NET "blue<0>" LOC = "H13"; NET "blue<1>" LOC = "J13";
NET "sw<0>" LOC = "P11"; NET "sw<1>" LOC = "L3"; NET "sw<2>" LOC = "K3"; NET "sw<3>" LOC = "B4";
NET "sw<4>" LOC = "G3"; NET "sw<5>" LOC = "F3"; NET "sw<6>" LOC = "E2"; NET "sw<7>" LOC = "N3";
`;
// is "No signal" shown over the picture (as laid out, not only its hidden attribute: #453)
const NOSIG_SHOWN = () => { const e = document.querySelector('.doc:not([hidden]) .circ-simbar .emu-vga-nosig'); return getComputedStyle(e).display !== 'none' && e.offsetHeight > 0; };
// a pixel of the monitor's picture (the canvas): [r, g, b]
const pixel = (page, x, y) => page.eval((px, py) => [...document.querySelector('.doc:not([hidden]) .circ-simbar .emu-vga canvas').getContext('2d').getImageData(px, py, 1, 1).data.slice(0, 3)], x, y);
uiTest('Try it: the VGA monitor draws the picture the design scans out, its timing measured; the event-driven engine cannot (and in Portuguese)', E, async (page) => {
  const bars = fs.readFileSync(path.join(ROOT, 'test/fixtures/compiled-sim/vga_bars.vhd'), 'utf8');
  await makeProject(env, { name: 'EmuVga', board: 'basys2', top: 'vga_bars', constraints: 'basys2/constraints/vga.ucf', files: { 'basys2/src/vga_bars.vhd': bars, 'basys2/constraints/vga.ucf': VGA_UCF } });
  await page.openProject('EmuVga');
  const id = await onBench(page);
  assert.equal(await page.eval((e) => document.querySelector(`${e} .sysemu-engine`).value, EMU), 'compiled');
  const stat = () => page.eval((e) => document.querySelector(`${e} .emu-vga-stat`).textContent, EMU);
  await page.waitFor((e) => document.querySelector(`${e} .emu-vga-stat`)?.textContent === '640×480 · 59.52 Hz · line 32.00 µs · 525 lines', [EMU], { what: 'the monitor\'s timing', timeout: 30000 });
  assert.equal(await page.eval(NOSIG_SHOWN), false, 'no "No signal" over the picture');
  assert.ok(!(await lines(page)).some((l) => /not emulated/.test(l)), 'the VGA connector is emulated');   // (its note in the console, #8496)
  // the bars (red across, green down: 3 bits each) and the square (blue, at column 8 * sw), two frames in at least
  await new Promise((r) => setTimeout(r, 300));   // (the next pictures drawn: 30 a second)
  assert.deepEqual(await pixel(page, 40, 30), [0, 0, 0]);
  assert.deepEqual(await pixel(page, 600, 450), [255, 255, 0]);
  assert.deepEqual(await pixel(page, 330, 100), [146, 36, 0]);
  assert.deepEqual(await pixel(page, 10, 210), [0, 109, 255], 'the square at column 0');
  await widget(page, 'sw3');   // sw = 8: column 64
  await page.waitFor((x) => { const d = document.querySelector('.doc:not([hidden]) .circ-simbar .emu-vga canvas').getContext('2d').getImageData(x, 210, 1, 1).data; return d[2] === 255; }, [70], { what: 'the square at column 64' });
  assert.deepEqual(await pixel(page, 10, 210), [0, 109, 0]);
  // power off: no signal (the board off at once, as its click set it, before the worker's next state: a second click before
  // that state turned it off again, the picture never back, #8503)
  const off = () => page.eval((n) => window.__board(n)?.off ?? null, id);
  await widget(page, 'power');
  assert.equal(await off(), true, 'off at its click');
  await page.waitFor(NOSIG_SHOWN, [], { what: 'no signal without power' });
  assert.equal(await stat(), '');
  await widget(page, 'power');
  assert.equal(await off(), false, 'on at its click');
  await page.waitFor(() => { const e = document.querySelector('.doc:not([hidden]) .circ-simbar .emu-vga-nosig'); return getComputedStyle(e).display === 'none'; }, [], { what: 'the picture again, no "No signal" over it' });
  // (a frame measured again before the pause: the first VSYNC comes up to a frame after power-up)
  await page.waitFor((e) => document.querySelector(`${e} .emu-vga-stat`)?.textContent === '640×480 · 59.52 Hz · line 32.00 µs · 525 lines', [EMU], { what: 'the timing again', timeout: 30000 });
  // no warning of the monitor (in the console, #2718)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
  // in Portuguese: no untranslated text
  await paused(page);
  await page.eval(TEXTS);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('en');
  const en = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden])')));
  await setLang('pt');
  const pt = await page.eval(() => window.__uiTexts(document.querySelector('.doc:not([hidden])')));
  assert.ok(pt.includes('Monitor VGA (640×480)') && pt.includes('640×480 · 59.52 Hz · linha de 32.00 µs · 525 linhas'), pt.filter((t) => /VGA|640/.test(t)).join(' | '));
  await setLang('en');
  const db = await env.server.api('GET', '/api/devices');
  const same = [{ test: (x) => db.boards.some((b) => b.name === x) }, new RegExp(`^(${id}|vga_bars|hsync|vsync|red|green|blue|sw|clk|tick|hc|vc|pol)\\b`), /^@?[A-Z_0-9]+:? /, /^@?[A-Z_0-9]+ = /, /^t = [\d.]+ m?s$/];   // (Try it's time: read twice, changed)
  assert.deepEqual(untranslated(en, pt, same), []);
  // the event-driven engine (its side panel's Engine: run again on it): the monitor says it needs the compiled one
  await page.eval((e) => { const s = document.querySelector(`${e} .sysemu-engine`); s.value = 'event'; s.dispatchEvent(new Event('change', { bubbles: true })); }, EMU);
  // (its FPGA's box made again for the run on it: the old one's "No signal" until then)
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-engine`)?.value === 'event' && /needs the compiled engine/.test(document.querySelector(`${e} .emu-vga-nosig`)?.textContent ?? ''), [EMU], { what: 'the event-driven engine', timeout: 60000 });
  assert.equal(await page.eval((e) => document.querySelector(`${e} .emu-vga-nosig`).textContent, EMU), 'The VGA monitor needs the compiled engine (the event-driven one is too slow for a frame)');
  // (the compiled engine chosen again: the choice is remembered, try-engine.test.js)
  await page.eval((e) => { const s = document.querySelector(`${e} .sysemu-engine`); s.value = 'compiled'; s.dispatchEvent(new Event('change', { bubbles: true })); }, EMU);
  await page.waitFor((e) => document.querySelector(`${e} .sysemu-engine`)?.value === 'compiled', [EMU], { what: 'the compiled engine again', timeout: 60000 });
  assert.deepEqual(page.dialogs, []);
});

// a netlist with a cell that has no model: its simulation asks "Run anyway?" (Try it's question:
// test/ui/try-run-anyway.test.js "#8135 Try it on a bench FPGA's model with a cell that has no model …", #8051 phase 6)
uiTest('simulating a netlist with a cell that has no model asks "Run anyway?" (No: nothing opens)', E, async (page) => {
  const RTL = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port (sw : in std_logic_vector(1 downto 0); led : out std_logic_vector(1 downto 0)); end top;\narchitecture r of top is begin led <= sw; end r;\n';
  await makeProject(env, { name: 'NetPj', board: 'basys2', top: 'top', files: { 'src/top.vhd': RTL } });
  // what netgen writes (build/netgen/synthesis/<top>_synthesis.vhd), with one cell Silinx has no model for
  await writeWs(env, 'NetPj', 'build/netgen/synthesis/top_synthesis.vhd', `library IEEE; use IEEE.STD_LOGIC_1164.ALL;
library UNISIM; use UNISIM.VCOMPONENTS.ALL;
entity top is port ( sw : in STD_LOGIC_VECTOR ( 1 downto 0 ); led : out STD_LOGIC_VECTOR ( 1 downto 0 ) ); end top;
architecture Structure of top is
begin
  led_0_OBUF : OBUF port map ( I => sw(0), O => led(0) );
  mystery : SILINX_NO_SUCH_CELL port map ( I => sw(1), O => led(1) );
end Structure;
`);
  await page.openProject('NetPj');
  await page.eval(() => window.SilinxApp.regenerateUcf());
  await page.setView('sim');
  await page.treeRow('#hier', 'top', { exact: true });   // (not its constraints' row, top.ucf, #8069)
  await page.treeRow('#procs', 'Simulate Post-Synthesis Model', { dbl: true, exact: true });
  await page.waitDialog('Simulate Post-Synthesis Model');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay').innerText), /Run anyway\?/);
  await page.dialogButton('No');
  await page.waitNoDialog();
  assert.equal(await page.eval(() => !!window.Silinx.docs.find((d) => /^isim:/.test(d.id))), false);
});

uiTest('Verilog design with Xilinx primitives (BUFG, FDCE): Check Syntax and Simulate Behavioral Model find them, no library clause (#17)', E, async (page) => {
  const TOP = `module top (input clk, input clr, input d, output q);
  wire gclk;
  BUFG ub (.I(clk), .O(gclk));
  FDCE #(.INIT(1'b0)) uf (.C(gclk), .CE(1'b1), .CLR(clr), .D(d), .Q(q));
endmodule
`;
  const TB = `module tb_top;
  reg clk = 0, clr = 1, d = 0; wire q;
  top uut (.clk(clk), .clr(clr), .d(d), .q(q));
  always #5 clk = ~clk;
  initial begin
    #12 clr = 0; d = 1;
    #20 if (q === 1'b1) $display("TEST PASSED"); else $display("TEST FAILED q=%b", q);
    $finish;
  end
endmodule
`;
  await makeProject(env, { name: 'PrimV', board: 'basys2', top: 'top', files: { 'src/top.v': TOP, 'sim/tb_top.v': TB }, roles: { 'sim/tb_top.v': 'sim' } });
  await page.openProject('PrimV');
  // the project's modules are its own: the primitives are not listed as modules
  await page.waitFor(() => (window.Silinx.modules || []).length > 0, [], { what: 'modules compiled' });
  assert.deepEqual(await page.eval(() => window.Silinx.modules.map((m) => m.name).sort()), ['tb_top', 'top']);
  await page.treeRow('#hier', 'top', { exact: true });
  await page.treeRow('#procs', 'Check Syntax', { dbl: true, exact: true });
  await page.waitFor(() => /Process "Check Syntax" (completed successfully|failed)/.test(window.__console()), [], { what: 'Check Syntax done' });
  const log = await page.eval(() => window.__console().split('Started : "Check Syntax"').pop());
  // no 'module/entity BUFG not found', and no warning (d, read only at the FDCE's clock edge, is used)
  assert.match(log, /Process "Check Syntax" completed successfully\s*$/);
  assert.doesNotMatch(log, /not found|WARNING/);
  assert.equal(await page.eval(() => document.getElementById('console-errors').innerText.trim()), 'No messages.');
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_top');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { timeout: 20000, what: 'ISim ready' });
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /TEST (PASSED|FAILED)/.test(t) ? t : null; }, [], { timeout: 20000, what: 'TEST PASSED / FAILED' });
  assert.match(out, /TEST PASSED/);
});

uiTest('ISim: VHDL textio, writeline(output) and a vectors file read with readline / read / endfile, shown in the console', E, async (page) => {
  const TOP = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity add is port (a, b : in unsigned(3 downto 0); s : out unsigned(4 downto 0)); end add;
architecture rtl of add is begin s <= ('0' & a) + b; end rtl;
`;
  const TB = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all; use std.textio.all;
entity tb_add is end tb_add;
architecture sim of tb_add is
  file vectors : text open read_mode is "vectors.txt";
  signal a, b : unsigned(3 downto 0); signal s : unsigned(4 downto 0);
begin
  uut : entity work.add port map (a => a, b => b, s => s);
  process
    variable l, lo : line; variable x, y : integer;
  begin
    while not endfile(vectors) loop
      readline(vectors, l); read(l, x); read(l, y);
      a <= to_unsigned(x, 4); b <= to_unsigned(y, 4);
      wait for 10 ns;
      write(lo, x); write(lo, string'(" + ")); write(lo, y); write(lo, string'(" = ")); write(lo, to_integer(s), right, 3);
      writeline(output, lo);
    end loop;
    write(lo, string'("TEST DONE")); writeline(output, lo);
    wait;
  end process;
end sim;
`;
  await makeProject(env, { name: 'TextIo', board: 'basys2', top: 'add', files: { 'src/add.vhd': TOP, 'sim/tb_add.vhd': TB, 'vectors.txt': '3 4\n15 15\n9 1\n' }, roles: { 'sim/tb_add.vhd': 'sim' } });
  await page.openProject('TextIo');
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_add');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view && !window.Silinx.active.view.state.running, [], { timeout: 20000, what: 'ISim ready' });
  const out = await page.waitFor(() => { const t = Array.from(document.querySelector('.doc:not([hidden]) .isim-console')?.children || [], (e) => e.textContent).join('\n'); return /TEST DONE/.test(t) ? t : null; }, [], { timeout: 20000, what: 'TEST DONE in the console' });
  assert.match(out, /3 \+ 4 =   7\n15 \+ 15 =  30\n9 \+ 1 =  10\nTEST DONE/);
  assert.doesNotMatch(out, /not supported/);
});
