// UI (#8135: the Board Emulator's #347 in Try it): a manual clock on a button (test/fixtures/open-flow/feat_manual_clock:
// a D flip-flop clocked by BTN0, CLOCK_DEDICATED_ROUTE = FALSE): Try it does not drive the clk port at the board's
// clock, its board says the clock is BTN0's, one edge per press; LD0 takes SW0 only at a press of BTN0. No warnings.
// (The Board Emulator's own test, in test/ui/sim-emu.test.js, goes with it: #8051 phase 6.)
import fs from 'node:fs';
import path from 'node:path';
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';
const part = (title) => `${EMU} [title^="${title}"]`;
const led0 = (page) => page.eval(() => window.Silinx.active.emulator.state().boards.basys2?.leds?.[0] ?? 0);
const now = (page) => page.eval(() => window.Silinx.active.emulator.state().now);
// a press of BTN0: down, then up (the board holds it until the design saw it)
const press = (page) => page.eval(async (s) => {
  const b = document.querySelector(s);
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, buttons: 1 }));
  await new Promise((r) => setTimeout(r, 60));
  b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, button: 0 }));
}, part('BTN0'));
const runOn = async (page) => { const t = await now(page); await page.waitFor((x) => window.Silinx.active.emulator.state().now > x + 2e6, [t], { what: 'Try it running on', timeout: 30000 }); };

uiTest('#8135 Try it: a manual clock on a button (BTN0): the flip-flop takes the switch only at a press', E, async (page) => {
  const fx = (f) => fs.readFileSync(path.join(ROOT, 'test/fixtures/open-flow/feat_manual_clock', f), 'utf8');
  await makeProject(env, { name: 'TryManual', board: 'basys2', top: 'top', constraints: 'basys2/constraints/manual.ucf', files: { 'basys2/src/top.vhd': fx('top.vhd'), 'basys2/constraints/manual.ucf': fx('manual.ucf') } });
  await page.openProject('TryManual');
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await page.waitFor((e) => document.querySelector(`${e} .emu-pcb`) && window.Silinx.active?.emulator?.state()?.running, [EMU], { what: 'Try it running', timeout: 120000 });
  assert.match(await page.eval((e) => document.querySelector(`${e} .emu-board-note`)?.textContent ?? document.querySelector(e).textContent, EMU), /Manual clock clk \(BTN\): one edge per press/);
  // SW0 on: LD0 stays off (no clock edge) while it runs
  await page.eval((s) => document.querySelector(s).click(), part('SW0'));
  await runOn(page);
  assert.ok(await led0(page) < 0.5, 'LD0 still off: no edge without a press');
  // a press of BTN0: LD0 on; SW0 off: LD0 stays on until the next press
  await press(page);
  await page.waitFor(() => (window.Silinx.active.emulator.state().boards.basys2?.leds?.[0] ?? 0) > 0.5, [], { what: 'LD0 on at a press' });
  await page.eval((s) => document.querySelector(s).click(), part('SW0'));
  await runOn(page);
  assert.ok(await led0(page) > 0.5, 'LD0 still on');
  await press(page);
  await page.waitFor(() => (window.Silinx.active.emulator.state().boards.basys2?.leds?.[0] ?? 0) < 0.5, [], { what: 'LD0 off at the next press' });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
