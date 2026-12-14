// UI (#1401): Try it follows the design (#8051 phase 6b: the Board Emulator's test moved to Try it): a source saved with a
// change, or the constraints (the pins) changed, run it again, its settings kept, behind the document in front (whose
// task stays in front); a save with no change runs nothing again. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryOwn, TRY_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const INV = 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (sw : in std_logic; led : out std_logic); end inv;\narchitecture r of inv is begin led <= not sw; end r;\n';
const UCF = 'NET "sw" LOC = "P11";\nNET "led" LOC = "M5";\n';
const AGAIN = 'Try it: the design changed: run again.';
const runs = (page) => page.eval((t) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length, AGAIN);
const ran = (page, n, what, timeout = 60000) => page.waitFor((t, k, d) => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent === t).length === k
  && window.SilinxApp.findDoc(d)?.emulator?.boards().length === 1, [AGAIN, n, TRY_DOC], { what, timeout });

uiTest('#1401 Try it runs the design again when a source or the constraints change, behind the document in front', E, async (page) => {
  await makeProject(env, { name: 'EmuRefresh', top: 'inv', board: 'basys2', files: { 'basys2/src/inv.vhd': INV, 'basys2/constraints/inv.ucf': UCF }, constraints: 'basys2/constraints/inv.ucf' });
  await page.openProject('EmuRefresh');
  await tryOwn(page);
  // the source opened in front, saved with no change: nothing run again
  await page.eval(() => window.SilinxApp.openFile('basys2/src/inv.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/inv.vhd', [], { what: 'the source' });
  await page.eval(async () => { await window.Silinx.active.save(); });
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await runs(page), 0, 'a save with no change');
  // a change saved: run again, behind the source, which stays in front
  await page.eval(async () => { const d = window.Silinx.active; d.editor.setValue(d.editor.getValue().replace('led <= not sw;', 'led <= sw;')); await d.save(); });
  await ran(page, 1, 'run again');
  assert.equal(await page.eval(() => window.Silinx.active.id), 'file:basys2/src/inv.vhd', 'the source still in front');
  // the constraints changed (the LED on another pin): run again
  await page.eval(() => window.SilinxApp.openFile('basys2/constraints/inv.ucf'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/constraints/inv.ucf', [], { what: 'the UCF' });
  await page.eval(async () => { const d = window.Silinx.active; d.editor.setValue(d.editor.getValue().replace('M5', 'M11')); await d.save(); });
  // (run again with them: by a run of their own, or already by the source's when they were saved while it checked the
  // design, the pins read after its Check Syntax: on a slow machine; its LED on its new pin either way)
  await page.waitFor((d) => window.SilinxApp.findDoc(d)?.emulator?.state()?.running
    && window.SilinxApp.findDoc(d).emulator.boards()[0]?.wiring.bits.find((b) => b.port === 'led')?.loc === 'M11', [TRY_DOC], { what: 'run again with the new pins', timeout: 60000 });
  assert.ok(await runs(page) >= 1);
  assert.equal(await page.eval(() => window.Silinx.active.id), 'file:basys2/constraints/inv.ucf');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });

// #8177: the run again held after it has read its pins from disk (web/js/try-it.js withOwnPins), the constraints changed
// then and read again by a check (processes.js loadUcfText, as the debounced check does): the design as run is the one
// before that change, so the change runs again, on its new pins
const loc = (page) => page.eval((d) => window.SilinxApp.findDoc(d)?.emulator?.boards()[0]?.wiring.bits.find((b) => b.port === 'led')?.loc ?? null, TRY_DOC);
uiTest('#8177 Try it: constraints changed while a run again is being prepared run again, on the new pins', E, async (page) => {
  await makeProject(env, { name: 'EmuHold', top: 'inv', board: 'basys2', files: { 'basys2/src/inv.vhd': INV, 'basys2/constraints/inv.ucf': UCF }, constraints: 'basys2/constraints/inv.ucf' });
  await page.openProject('EmuHold');
  const node = await tryOwn(page);
  await page.waitFor((d, n) => Math.round(window.SilinxApp.findDoc(d)?.emulator?.state()?.boards?.[n]?.leds?.[0] ?? 0) === 1, [TRY_DOC, node], { what: 'LD0 lit: led <= not sw, sw off' });
  // (the next pins' read of a run held, until released)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const read = api.readFile;
    window.__hold = { armed: true, release: null };
    api.readFile = async (...a) => {
      const pins = /withOwnPins/.test(new Error().stack);
      const r = await read(...a);
      if (pins && window.__hold.armed) { window.__hold.armed = false; await new Promise((res) => { window.__hold.release = res; }); }
      return r;
    };
  });
  // a change of the source saved: run again, held once it has read the pins (M5)
  await page.eval(() => window.SilinxApp.openFile('basys2/src/inv.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/inv.vhd', [], { what: 'the source' });
  await page.eval(async () => { const d = window.Silinx.active; d.editor.setValue(d.editor.getValue().replace('led <= not sw;', 'led <= sw;')); await d.save(); });
  await page.waitFor(() => !!window.__hold.release, [], { what: 'the run again held after its pins', timeout: 60000 });
  // the LED moved to M11 meanwhile, on disk, and read again by a check
  await page.eval(async (u) => {
    const { api } = await import('/js/api.js');
    const { S } = await import('/js/app.js');
    await api.writeFile(S.project.name, 'basys2/constraints/inv.ucf', u);
    await (await import('/js/processes.js')).loadUcfText();
  }, UCF.replace('M5', 'M11'));
  // the held run ends, on the pins it read (M5: LD0, off now, led <= sw); the change's check then runs it again, on M11
  await page.eval(() => window.__hold.release());
  await page.waitFor((d, n) => Math.round(window.SilinxApp.findDoc(d)?.emulator?.state()?.boards?.[n]?.leds?.[0] ?? 1) === 0, [TRY_DOC, node], { what: 'the held run running, LD0 off', timeout: 60000 });
  assert.equal(await loc(page), 'M5');
  await page.eval(() => dispatchEvent(new CustomEvent('silinx:design-changed')));
  await page.waitFor((d) => window.SilinxApp.findDoc(d)?.emulator?.state()?.running
    && window.SilinxApp.findDoc(d).emulator.boards()[0]?.wiring.bits.find((b) => b.port === 'led')?.loc === 'M11', [TRY_DOC], { what: 'run again with the new pins', timeout: 60000 });
  assert.equal(await loc(page), 'M11');
  assert.ok(await runs(page) >= 2, 'run again for the change saved while it was prepared');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });
