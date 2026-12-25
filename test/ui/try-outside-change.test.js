// UI (#10378): a source saved by another program (an editor outside Silinx) and Try it started at once, before the page is
// told of it (web/js/project-watch.js: up to half a second later; the notice held back here until the run has taken the
// design): Try it reads the project's files first, so the change runs at once, and its notice, come later, is no change of
// the design: not run again, and on a netlist model not said that the model is the one before (it was made with the
// change). A change saved after that is one, said once. No other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench, untilBenchLeds, BENCH_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const SRC = 'basys2/src/lamps.vhd';
const INV = ['library ieee;', 'use ieee.std_logic_1164.all;', '', 'entity lamps is', '  port (sw : in std_logic; led : out std_logic_vector(1 downto 0));', 'end lamps;', '',
  'architecture rtl of lamps is', 'begin', '  led <= not sw & \'0\';', 'end rtl;', ''].join('\n');
const UCF = 'NET "sw" LOC = "P11";\nNET "led<0>" LOC = "M5";\nNET "led<1>" LOC = "M11";\n';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const AGAIN = 'Try it: basys2: the design changed: run again.';
const BEFORE = 'WARNING: Try it: basys2: the design changed — the Post-Synthesis model tried is the one before; try it again to update it.';

// the project opened, LD1 lit with SW0 off; the source changed outside to light LD0, its notice held back, and Try it (on
// `model`) at once; the notice let go once the console says `taken` (the design taken as run), then a check of the design
async function tryChanged(page, name, model, taken) {
  await makeProject(env, { name, top: 'lamps', board: 'basys2', files: { [SRC]: INV, 'basys2/constraints/lamps.ucf': UCF }, constraints: 'basys2/constraints/lamps.ucf' });
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const events = api.events;
    const held = window.__notice = { on: false, late: [], go() { this.on = false; for (const f of this.late.splice(0)) f(); } };
    api.events = (n, on, signal) => events(n, (ev) => { if (held.on && !ev.watching) held.late.push(() => on(ev)); else on(ev); }, signal);
  });
  await page.openProject(name);
  await page.waitFor(() => window.SilinxApp.S.modules?.some((m) => m.name === 'lamps'), [], { what: 'the project' });
  await page.eval(() => { window.__notice.on = true; });
  fs.writeFileSync(path.join(env.server.workspace, name, SRC), INV.replace("not sw & '0'", "'0' & not sw"));
  await page.eval(async (m) => { (await import('/js/try-it.js')).tryIt({ model: m }); }, model);
  await page.waitConsole(taken, { timeout: 120000 });
  await page.waitFor(() => window.__notice.late.length > 0, [], { what: 'the notice held back' });
  assert.ok(!(await lines(page)).some((l) => /^Changed outside Silinx/.test(l)), 'not told yet as it takes the design');
  await page.eval(() => window.__notice.go());
  await page.waitConsole(/^Changed outside Silinx: basys2\/src\/lamps\.vhd\.$/m);
  await onBench(page, { timeout: 240000 });
}
// the design checked as a change is (web/js/circuit-try-bench.js runAgain: 0.8 s after it), the check over
async function checked(page) {
  await page.eval(async () => { await (await import('/js/project.js')).currentProject(); dispatchEvent(new Event('silinx:design-changed')); await new Promise((r) => setTimeout(r, 2500)); });
}
const boardOf = (page) => page.eval(() => { const p = window.Silinx.active.circuitEditor.getModel().parts.find((q) => q.type?.startsWith('fpga-')); return p.label || p.id; });
const warned = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
const pageWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);

uiTest('#10378 regression: a source saved outside and Try it at once: the change runs, once', E, async (page) => {
  await tryChanged(page, 'OutTry', null, /^Try it: basys2: compiling…$/m);
  await checked(page);
  const l = await lines(page);
  assert.deepEqual([l.filter((x) => x === AGAIN).length, l.filter((x) => x === 'Try it: basys2: compiling…').length], [0, 1]);
  await untilBenchLeds(page, await boardOf(page), (v) => v.slice(0, 2).join() === '1,0', { what: 'LD0 lit, the change' });
  assert.deepEqual(await warned(page), []);
  pageWarnings(page);
}, { timeout: 240000 });

uiTest('#10378 regression: a source saved outside and Try it at once on its Post-Synthesis model: no warning of a model before it; a change saved after, said once', E, async (page) => {
  await tryChanged(page, 'OutModel', 'postsynth', /post-synthesis model is not made yet: its flow makes it first\.$/m);
  await checked(page);
  await untilBenchLeds(page, await boardOf(page), (v) => v.slice(0, 2).join() === '1,0', { what: 'LD0 lit, the change', timeout: 120000 });
  assert.deepEqual(await warned(page), []);
  // a change saved now is one: the model tried is the one before, said once
  for (const from of ["'0' & not sw", "not sw & '0'"]) {
    await page.eval((p) => window.SilinxApp.openFile(p), SRC);
    await page.waitFor((p) => window.Silinx.active?.id === `file:${p}`, [SRC], { what: 'the source' });
    await page.eval(async (f) => { const d = window.Silinx.active; d.editor.setValue(d.editor.getValue().replace(f, "sw & sw")); await d.save(); }, from);
    await page.eval((d) => window.SilinxApp.activateDoc(window.SilinxApp.findDoc(d)), BENCH_DOC);
    await checked(page);
    assert.deepEqual(await warned(page), [BEFORE]);
  }
  pageWarnings(page);
}, { timeout: 480000 });

for (const [name, template] of [['OutSameFpga', 'traffic-fpga'], ['OutSameBench', 'uart-avr']]) {
  uiTest(`#10378 nothing changed outside (${template}): Try it does not read the project again`, E, async (page) => {
    await makeProject(env, { name, template });
    await page.openProject(name);
    await page.waitFor(() => window.SilinxApp.S.modules?.length, [], { what: 'the project' });
    // (a project read again has its drawings' texts in a new object, web/js/project.js reloadProjectNow)
    const [ok, kept] = await page.eval(async () => {
      const { designState } = await import('/js/state-design.js'), { currentProject } = await import('/js/project.js');
      await currentProject();
      const texts = designState.viewTexts, saved = await (await import('/js/try-it.js')).savedFirst();
      await currentProject();
      return [saved, designState.viewTexts === texts];
    });
    assert.deepEqual([ok, kept], [true, true]);
    assert.deepEqual(await warned(page), []);
    pageWarnings(page);
  }, { timeout: 120000 });
}
