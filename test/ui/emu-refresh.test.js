// UI (#1401): Try it follows the design (#8051 phase 6b: the Board Emulator's test moved to Try it; on the bench's Try it
// since #8372, its pins read again, #8456: the LED lit by SW0 clicked on the drawing the one on its new pin): a source saved with a
// change, or the constraints (the pins) changed, run it again, its settings kept, behind the document in front (whose
// task stays in front); a save with no change runs nothing again; a change saved while the run is first prepared runs again
// (#8405); an edit Try it itself saves as it starts does not (#10135). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryOwnOnBench, onBench, boardArtOf, clickOnBoard, BENCH_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const INV = 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (sw : in std_logic; led : out std_logic); end inv;\narchitecture r of inv is begin led <= not sw; end r;\n';
const UCF = 'NET "sw" LOC = "P11";\nNET "led" LOC = "M5";\n';
const AGAIN = '^Try it: (basys2|bench): the design changed: run again\\.$';   // (the device's own Try it's, the bench's own: #10766)
const runs = (page) => page.eval((t) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(t).test(l.textContent)).length, AGAIN);
const ran = (page, n, what, timeout = 60000) => page.waitFor((t, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(t).test(l.textContent)).length === k
  && window.Silinx.active?.circuitEditor?.simulating?.() !== false, [AGAIN, n], { what, timeout });
const readies = (page, n, what) => page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => / ready, 1 board\(s\)\.$/.test(l.textContent)).length === k, [n], { what, timeout: 60000 });
// (the board's drawn LD0 and LD1 lit: led on M5 is LD0, on M11 LD1)
const drawn = (page, sel, want, what) => page.waitFor((s, w) => ['led0', 'led1'].map((p) => (document.querySelector(`${s} [data-part="${p}"]`)?.classList.contains('circ-bd-on') ? 1 : 0)).join('') === w, [sel, want], { what, timeout: 30000 });

uiTest('#1401 Try it runs the design again when a source or the constraints change, behind the document in front', E, async (page) => {
  await makeProject(env, { name: 'EmuRefresh', top: 'inv', board: 'basys2', files: { 'basys2/src/inv.vhd': INV, 'basys2/constraints/inv.ucf': UCF }, constraints: 'basys2/constraints/inv.ucf' });
  await page.openProject('EmuRefresh');
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  await drawn(page, sel, '10', 'LD0 lit: led <= not sw, sw off');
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
  // design, the pins read after its Check Syntax: on a slow machine; its LED on its new pin either way: SW0 on lights LD1)
  await ran(page, 2, 'run again with the new pins');
  await readies(page, 3, 'run again ready');
  assert.equal(await page.eval(() => window.Silinx.active.id), 'file:basys2/constraints/inv.ucf');
  // (the bench brought to the front, SW0 clicked on its drawing: LD1 lit, the LED on its new pin)
  await page.eval((d) => window.SilinxApp.activateDoc(window.SilinxApp.findDoc(d)), BENCH_DOC);
  await clickOnBoard(page, sel, 'sw0');
  await drawn(page, sel, '01', 'led on M11: LD1 lit by SW0');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });

// #8177: the run again held after it has read its pins from disk (web/js/try-it.js withOwnPins), the constraints changed
// then and read again by a check (processes.js loadUcfText, as the debounced check does): the design as run is the one
// before that change, so the change runs again, on its new pins
// (SW0 clicked on the bench's drawing, the bench in front: the LED lit on its pin, LD0 on M5, LD1 on M11; clicked again)
async function ledOn(page, sel, want, what) {
  await page.eval((d) => window.SilinxApp.activateDoc(window.SilinxApp.findDoc(d)), BENCH_DOC);
  await clickOnBoard(page, sel, 'sw0');
  await drawn(page, sel, want, what);
  await clickOnBoard(page, sel, 'sw0');
  await drawn(page, sel, '00', `${what}: SW0 off again`);
}
uiTest('#8177 Try it: constraints changed while a run again is being prepared run again, on the new pins', E, async (page) => {
  await makeProject(env, { name: 'EmuHold', top: 'inv', board: 'basys2', files: { 'basys2/src/inv.vhd': INV, 'basys2/constraints/inv.ucf': UCF }, constraints: 'basys2/constraints/inv.ucf' });
  await page.openProject('EmuHold');
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  await drawn(page, sel, '10', 'LD0 lit: led <= not sw, sw off');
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
  await readies(page, 2, 'the held run ready');
  await drawn(page, sel, '00', 'the held run running, LD0 off');
  await ledOn(page, sel, '10', 'the held run on the pins it read: M5, LD0');
  await page.eval(() => dispatchEvent(new CustomEvent('silinx:design-changed')));
  await readies(page, 3, 'run again with the new pins');
  await ledOn(page, sel, '01', 'run again on the new pins: M11, LD1');
  assert.ok(await runs(page) >= 2, 'run again for the change saved while it was prepared');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });

// #8405: the bench's Try it held as it starts, once it has taken the design as run (its pins read, web/js/circuit-try-bench.js
// startBenchTry), a change of the source saved then (its event fired before the run listens): the run, once ready, runs again
uiTest('#8405 Try it: a source saved while the run is first prepared runs again', E, async (page) => {
  await makeProject(env, { name: 'EmuStartHold', top: 'inv', board: 'basys2', files: { 'basys2/src/inv.vhd': INV, 'basys2/constraints/inv.ucf': UCF }, constraints: 'basys2/constraints/inv.ucf' });
  await page.openProject('EmuStartHold');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/inv.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/inv.vhd', [], { what: 'the source' });
  // (the pins' read of the bench's run, as it starts, held until released)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const read = api.readFile;
    window.__hold = { armed: true, release: null };
    api.readFile = async (...a) => {
      const st = new Error().stack, pins = /withOwnPins/.test(st) && /startBenchTry/.test(st);
      const r = await read(...a);
      if (pins && window.__hold.armed) { window.__hold.armed = false; await new Promise((res) => { window.__hold.release = res; }); }
      return r;
    };
  });
  await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({})); });
  await page.waitFor(() => !!window.__hold.release, [], { what: 'the run held as it starts', timeout: 120000 });
  // a change saved meanwhile: led <= sw
  await page.eval(async () => { const d = window.SilinxApp.findDoc('file:basys2/src/inv.vhd'); d.editor.setValue(d.editor.getValue().replace('led <= not sw;', 'led <= sw;')); await d.save(); });
  await page.eval(() => window.__hold.release());
  // (run again once, and ready after it: on a slow machine the run again comes while the first run still compiles, which it
  // replaces, so one ready line or two)
  await page.waitFor((t) => { const l = [...document.querySelectorAll('#console-log .ln')].map((x) => x.textContent), i = l.findIndex((x) => new RegExp(t).test(x));
    return i >= 0 && l.slice(i + 1).some((x) => / ready, 1 board\(s\)\.$/.test(x)); }, [AGAIN], { what: 'the run again for the change, ready', timeout: 60000 });
  assert.equal(await runs(page), 1, 'run again once');
  const node = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((q) => q.type?.startsWith('fpga-'))), sel = await boardArtOf(page, node.label || node.id);
  // (the change runs: SW0 off, LD0 off; SW0 on lights it)
  await drawn(page, sel, '00', 'led <= sw: LD0 off');
  await ledOn(page, sel, '10', 'led <= sw: SW0 lights LD0');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });

// #10135: the bench edited and its Try it started before the edit is saved: Try it saves it first, no change of the design
// after it. The check of the design 0.8 s after the run starts (web/js/circuit-try-bench.js runAgain) held until
// checkNow(), whatever the machine's speed.
// (led <= sw; the board moved on the bench and Try it started at once, the edit's autosave still to come) Returns the board's
// drawing's selector, once it runs, LD0 off.
async function tryUnsaved(page, name) {
  await makeProject(env, { name, top: 'inv', board: 'basys2', files: { 'basys2/src/inv.vhd': INV.replace('not sw', 'sw'), 'basys2/constraints/inv.ucf': UCF }, constraints: 'basys2/constraints/inv.ucf' });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((d) => { const b = document.querySelector('.doc:not([hidden]) .circ-sim-btn'); return window.Silinx.active?.id === d && b && !b.disabled; }, [BENCH_DOC], { what: 'the bench, its Try it enabled', timeout: 60000 });
  const r = await page.eval(() => {
    const later = window.setTimeout, check = window.__check = { run: null, later };
    window.setTimeout = (f, ms, ...a) => (ms === 800 && /circuit-try-bench/.test(new Error().stack) ? later(() => { check.run = f; }, 0) : later(f, ms, ...a));
    const d = window.Silinx.active, ed = d.circuitEditor, m = ed.getModel(), p = m.parts.find((q) => q.type?.startsWith('fpga-'));
    ed.applyModel({ ...m, parts: m.parts.map((q) => (q === p ? { ...q, x: q.x + 40 } : q)) }, { mine: true });
    const unsaved = d.dirty;
    ed.toggleSim();
    return { node: p.label || p.id, unsaved };
  });
  assert.equal(r.unsaved, true, 'the bench not saved as Try it starts');
  await onBench(page);
  const sel = await boardArtOf(page, r.node);
  await drawn(page, sel, '00', 'led <= sw: LD0 off');
  await page.waitFor(() => !!window.__check.run, [], { what: 'the design\'s check held' });
  return sel;
}
const checkNow = (page) => page.eval(async () => { const f = window.__check.run; window.__check.run = null; await f(); });
// (the source made led <= not sw and saved, behind the bench, back in front)
async function saveNotSw(page) {
  await page.eval(() => window.SilinxApp.openFile('basys2/src/inv.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/src/inv.vhd', [], { what: 'the source' });
  await page.eval(async () => { const d = window.Silinx.active; d.editor.setValue(d.editor.getValue().replace('led <= sw;', 'led <= not sw;')); await d.save(); });
  await page.eval((d) => window.SilinxApp.activateDoc(window.SilinxApp.findDoc(d)), BENCH_DOC);
}
async function noWarnings(page) {
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}

uiTest('#10135 Try it started on a bench edited and not saved yet: run once, a switch moved before the design is checked keeps its position', E, async (page) => {
  const sel = await tryUnsaved(page, 'EmuUnsaved');
  await clickOnBoard(page, sel, 'sw0');
  await drawn(page, sel, '10', 'SW0 on: LD0 lit');
  await checkNow(page);
  assert.equal(await runs(page), 0, 'not run again: nothing changed since it took the design');
  await readies(page, 1, 'one run');
  await drawn(page, sel, '10', 'SW0 still on: LD0 lit');
  assert.equal(await page.eval(() => window.Silinx.active.circuitEditor.sim().shared().running), true);
  await noWarnings(page);
}, { timeout: 240000 });

uiTest('#10135 Try it started on a bench not saved yet, the source changed by the user before the design is checked: run again, once, the change running', E, async (page) => {
  const sel = await tryUnsaved(page, 'EmuUnsavedEdit');
  await clickOnBoard(page, sel, 'sw0');
  await drawn(page, sel, '10', 'SW0 on: LD0 lit');
  await saveNotSw(page);
  await page.waitFor(() => !!window.__check.run, [], { what: 'the design\'s check held again' });
  assert.equal(await runs(page), 0, 'not checked yet');
  await checkNow(page);
  await ran(page, 1, 'run again for the change');
  await readies(page, 2, 'run again ready');
  // (its switches off, as every run again's, #8508)
  await drawn(page, sel, '10', 'led <= not sw, SW0 off again: LD0 lit');
  await clickOnBoard(page, sel, 'sw0');
  await drawn(page, sel, '00', 'led <= not sw, SW0 on: LD0 off');
  await noWarnings(page);
}, { timeout: 240000 });
