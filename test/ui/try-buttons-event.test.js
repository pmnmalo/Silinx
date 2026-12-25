// UI: Try it's push buttons on the event-driven engine (#5849, #8134): a button clicked and let go is held down, lit, as a
// real press (#3109) but never longer than a second of the user's time at the rate the board runs (core/emulate-press.js
// pressHolds' max, counted as the run goes, #9207: web/js/bench-emu-view.js). Without it the press was held until the design had
// seen 100 ms of the board's time, 5,000,000 cycles at 50 MHz, a minute or more of the event-driven engine's, the button
// seen stuck (the Board Emulator's #5849, back in Try it: #8134). On the bench's drawing since #8372: each board's button
// and LED found by the design's signal drawn under it (btn<0>, led<0>), on the boards of every family (Spartan-3E,
// Spartan-6, 7-series, Zynq-7000, iCE40, ECP5, Gowin, Intel; active-low buttons and LEDs too), the design's LED following
// its button. On the Basys2 too a long press (let go at once), a release away from the button (the pointer captured) and
// a pointer cancel. No warnings.
// (The Board Emulator's own test, test/ui/emu-buttons-event.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { folderBase } from '../../core/import-source.js';
import { tryOwnOnBench, boardArtOf } from './try-device.js';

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
const BAR = '.doc:not([hidden]) .try-panel';
// the board's part the design's signal `sig` is drawn under (its [data-part] element's selector)
let BTN = null, LED = null;
// (a board whose LEDs draw no signal: its first LED, led0, led_n0 or the Cora Z7's LD0's red, where the constraints put led<0>)
const partOf = (page, art, sig, first = []) => page.eval((a, x, f) => {
  const t = [...document.querySelectorAll(`${a} .circ-bd-port`)].find((e) => e.textContent === x);
  const name = t?.dataset.port ?? f.find((n) => document.querySelector(`${a} [data-part="${n}"]`));
  return name ? `${a} [data-part="${name}"]` : null;
}, art, sig, first);
// a board's constraints when the generated ones put the design's ports elsewhere: the Tang Nano 9K's btn and led on its
// header J6's breadboard parts (a kit the bench does not draw, #8372), here on its own S1, S2 and LED1..LED4 (active low)
const CONSTRAINTS = {
  tangnano9k: ['top.cst', ['IO_LOC "clk" 52;', 'IO_PORT "clk" IO_TYPE=LVCMOS33;', ...[['btn[0]', 3], ['btn[1]', 4], ['led[0]', 10], ['led[1]', 11], ['led[2]', 13], ['led[3]', 14]]
    .flatMap(([p, n]) => [`IO_LOC "${p}" ${n};`, `IO_PORT "${p}" IO_TYPE=LVCMOS18;`])].join('\n') + '\n'],
  // (no LEDs but its two RGB ones: led on LD0's red, green, blue and LD1's red)
  'cora-z7': ['top.xdc', [['clk', 'H16'], ['btn[0]', 'D20'], ['btn[1]', 'D19'], ['led[0]', 'N15'], ['led[1]', 'G17'], ['led[2]', 'L15'], ['led[3]', 'M15']]
    .map(([p, n]) => `set_property -dict { PACKAGE_PIN ${n} IOSTANDARD LVCMOS33 } [get_ports { ${p} }]`).join('\n') + '\ncreate_clock -name clk -period 8.000 [get_ports { clk }]\n'],
};
const down = (page) => page.eval((b) => !!document.querySelector(b).querySelector('.circ-bd-pressed'), BTN);
const led0 = (page) => page.eval((l) => !!document.querySelector(l).matches('.circ-bd-on, :has(.circ-bd-on)'), LED);
// the part's centre, the view panned to bring it out from under Try it's panel if it is (a trackpad's two fingers)
async function centre(page, sel) {
  const where = () => page.eval((s) => {
    const el = document.querySelector(s), r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const c = el.closest('svg.circuit-editor, .circ-canvas svg')?.getBoundingClientRect() ?? el.ownerSVGElement.getBoundingClientRect();
    return { x, y, seen: el.contains(document.elementFromPoint(x, y)), cx: c.x + c.width / 2, cy: c.y + c.height / 2 };
  }, sel);
  let at = await where();
  if (!at.seen) {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at.cx, y: at.cy, deltaX: at.x - at.cx + 0.5, deltaY: at.y - at.cy + 0.5 });
    at = await where();
    assert.ok(at.seen, `${sel}: under another element`);
  }
  return { x: at.x, y: at.y };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readies = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length);
// let go: within a second and a half (a second's hold, a frame's slack); before #8134: a minute or more
const LET_GO_MS = 1500;
async function letGo(page, what) {
  const t = Date.now();
  await page.waitFor((b) => !document.querySelector(b).querySelector('.circ-bd-pressed'), [BTN], { what: `${what}: BTN0 let go`, timeout: 2 * LET_GO_MS });
  assert.ok(Date.now() - t <= LET_GO_MS + 300, `${what}: let go after ${Date.now() - t} ms`);
}

// the design tried on its board, on the event-driven engine (its FPGA's box in Try it's panel), at Max speed
async function tryOn(page, board, name) {
  const [file, text] = CONSTRAINTS[board] ?? [];
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { [`${folderBase(board)}/src/btns.vhd`]: DESIGN, ...(file ? { [`${folderBase(board)}/constraints/${file}`]: text } : {}) }, top: 'btns', ...(file ? { constraints: `${folderBase(board)}/constraints/${file}` } : {}) });
  await page.openProject(name);
  if (!file) assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  const node = await tryOwnOnBench(page, { timeout: 60000 }), art = await boardArtOf(page, node);
  BTN = await partOf(page, art, 'btn<0>'); LED = await partOf(page, art, 'led<0>', ['led0', 'led_n0', 'ld0_red']);
  assert.ok(BTN && LED, `${board}: btn<0> and led<0> drawn under its parts`);
  await page.eval((b) => {
    // (Max speed, the Board Emulator's on the event-driven engine: unpaced, no warning that it runs slower than real time)
    const s = document.querySelector(`${b} .sysemu-speed`); s.value = 'max'; s.dispatchEvent(new Event('change', { bubbles: true }));
    const g = document.querySelector(`${b} .sysemu-engine`); g.value = 'event'; g.dispatchEvent(new Event('change', { bubbles: true }));
  }, BAR);
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-engine`)?.value === 'event' && /Pause/.test(document.querySelector(`${b} .sysemu-run`)?.textContent ?? '')
    && [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length === 2, [BAR],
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
  await page.waitFor((l, r) => !!document.querySelector(l).matches('.circ-bd-on, :has(.circ-bd-on)') !== r, [LED, rest], { what: `${what}: LED0 lit by the press`, timeout: 5000 });
  await sleep(hold);
  await page.mouse('mouseReleased', at.x, at.y);
  return rest;
}
async function backToRest(page, rest, what) {
  await page.waitFor((l, r) => !!document.querySelector(l).matches('.circ-bd-on, :has(.circ-bd-on)') === r, [LED, rest], { what: `${what}: LED0 back`, timeout: 3000 })
    .catch(async (e) => { throw new Error(`${e.message}: ${rest} → ${await led0(page)}`); });
}
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}

for (const board of ['basys2', 'nexys2', 'nexys3', 'atlys', 'mimas-v2', 'basys3', 'nexys-a7', 'zybo-z7', 'arty-z7', 'pynq-z1', 'pynq-z2', 'cora-z7', 'icebreaker', 'ulx3s', 'tangnano9k', 'de10-lite']) {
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
      await page.waitFor((b) => !document.querySelector(b).querySelector('.circ-bd-pressed'), [BTN], { what: 'a long press: let go at once', timeout: 300 });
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
