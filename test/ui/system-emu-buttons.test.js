// UI (#5619; on the bench's Try it since #8372): a bench FPGA's Basys2 push-buttons as the Board Emulator's. It runs once
// ready (it opened paused, and a button let go, held until the design saw a real press, stayed pressed); BTN0 clicked on
// the board's drawing: drawn pressed, then let go (its input back to 0) once the design saw it, its message sent once; at
// 1/100 of real time the press lasts 100 ms of the user's time, 1 ms of the board's, not 100 ms of the board's (10 s):
// measured in the board's time.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryDeviceOnBench, boardArtOf, clickOnBoard } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };
const BAR = '.doc:not([hidden]) .try-panel';
const now = (page) => page.eval(() => window.Silinx.active.circuitEditor.sim().time);   // (ns)
// BTN0 drawn pressed
const pressed = (page, sel) => page.eval((s) => !!document.querySelector(`${s} [data-part=btn0] .circ-bd-pressed`), sel);
const letGo = (page, sel, what, timeout) => page.waitFor((s) => !document.querySelector(`${s} [data-part=btn0] .circ-bd-pressed`), [sel], { what, timeout });
// BTN0 clicked on the drawing (pressed, let go): whether it is drawn pressed then
const click = async (page, sel) => { await clickOnBoard(page, sel, 'btn0'); return pressed(page, sel); };
const term = (page) => page.eval((b) => document.querySelector(`${b} .sys-term-out`)?.textContent ?? '', BAR);

uiTest('#5619 a bench FPGA\'s BTN0: running once ready; clicked, let go once the design saw it, its message sent once; at 1/100 of real time too', E, async (page) => {
  await makeProject(env, { name: 'SysButtons', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.openProject('SysButtons');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'SysButtons' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  // (the FPGA alone, its UART's other end its box's serial terminal: BTN0's message there)
  await tryDeviceOnBench(page, 'fpga');
  const sel = await boardArtOf(page, 'fpga');
  // running once ready, as the Board Emulator (before #5619: paused, until ▶ Run)
  assert.equal(await page.eval((b) => document.querySelector(`${b} .sysemu-run`).textContent, BAR), '⏸ Pause');
  // BTN0 clicked: drawn pressed, let go once the design saw a real press (100 ms of the board's time), its message once
  assert.equal(await click(page, sel), true, 'drawn pressed');
  await letGo(page, sel, 'let go', 30000);
  await page.waitFor((b) => document.querySelector(`${b} .sys-term-out`)?.textContent === 'Hello from Silinx!\r\n', [BAR], { what: 'its message', timeout: 60000 });
  const t = await now(page);
  await new Promise((r) => setTimeout(r, 1500));   // (nothing more comes: its message once)
  assert.equal(await term(page), 'Hello from Silinx!\r\n', 'its message once: the button not held');
  await page.waitFor((t0) => window.Silinx.active.circuitEditor.sim().time > t0, [t], { what: 'still running', timeout: 30000 });   // (#6286)
  // at 1/100 of real time: let go after 100 ms of the user's time, 1 ms of the board's (50,000 cycles at 50 MHz), not
  // 100 ms of the board's (10 s of the user's); measured in the board's time, whatever the machine's speed
  await page.fill(`${BAR} .sysemu-speed`, '0.01');
  // (two runs at its new rate first: a run in flight at real time goes ahead up to 50 ms, a release seen after it)
  for (let k = 0; k < 2; k++) {
    const t1 = await now(page);
    await page.waitFor((x) => window.Silinx.active.circuitEditor.sim().time > x, [t1], { what: 'a run at 1/100', timeout: 30000 });
  }
  const at = await now(page);
  assert.equal(await click(page, sel), true);
  await letGo(page, sel, 'let go at 1/100', 60000);
  const held = await now(page) - at;
  assert.ok(held >= 1e6 && held < 20e6, `held for ${held / 1e6} ms of the board's time (1 ms and a run's slice; 100 ms before #5619)`);
  assert.equal(await pressed(page, sel), false);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
