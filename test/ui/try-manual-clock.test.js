// UI (#8135: the Board Emulator's #347 in Try it): a manual clock on a button (test/fixtures/open-flow/feat_manual_clock:
// a D flip-flop clocked by BTN0, CLOCK_DEDICATED_ROUTE = FALSE): Try it, on the bench's drawing (#8372), does not drive
// the clk port at the board's clock: LD0 takes SW0 only at a press of BTN0, both clicked on the board's drawing. No
// warnings.
// (The Board Emulator's own test, in test/ui/sim-emu.test.js, goes with it: #8051 phase 6.)
import fs from 'node:fs';
import path from 'node:path';
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard, benchLeds, untilBenchLeds } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const now = (page) => page.eval(() => window.Silinx.active.circuitEditor.sim().time);
const led0 = async (page, node) => (await benchLeds(page, node))?.[0] ?? 0;
const runOn = async (page) => { const t = await now(page); await page.waitFor((x) => window.Silinx.active.circuitEditor.sim().time > x + 2e3, [t], { what: 'Try it running on', timeout: 30000 }); };

uiTest('#8135 Try it: a manual clock on a button (BTN0): the flip-flop takes the switch only at a press', E, async (page) => {
  const fx = (f) => fs.readFileSync(path.join(ROOT, 'test/fixtures/open-flow/feat_manual_clock', f), 'utf8');
  await makeProject(env, { name: 'TryManual', board: 'basys2', top: 'top', constraints: 'basys2/constraints/manual.ucf', files: { 'basys2/src/top.vhd': fx('top.vhd'), 'basys2/constraints/manual.ucf': fx('manual.ucf') } });
  await page.openProject('TryManual');
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  // SW0 on (clicked on the board's drawing): LD0 stays off (no clock edge) while it runs
  await clickOnBoard(page, sel, 'sw0');
  await runOn(page);
  assert.equal(await led0(page, node), 0, 'LD0 still off: no edge without a press');
  // a press of BTN0 (on the drawing; held for the design, #8457): LD0 on; SW0 off: LD0 stays on until the next press
  await clickOnBoard(page, sel, 'btn0');
  await untilBenchLeds(page, node, (l) => l[0] === 1, { what: 'LD0 on at a press' });
  await clickOnBoard(page, sel, 'sw0');
  await runOn(page);
  assert.equal(await led0(page, node), 1, 'LD0 still on');
  await clickOnBoard(page, sel, 'btn0');
  await untilBenchLeds(page, node, (l) => l[0] === 0, { what: 'LD0 off at the next press' });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
