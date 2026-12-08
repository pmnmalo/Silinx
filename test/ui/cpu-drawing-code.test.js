// UI (#7645, the maintainer's): a drawing in a CPU node, an FSM on a PIC (uart-fpga-pic24's Explorer 16/32), its C kept in
// step with it. Made empty (as Add Source makes it: its C at once, the skeleton of no states, #7839) and drawn in its
// editor: its C made again when it is saved, the drawing
// linked to it, its open editor too, so that the next edit's save keeps the link and its C follows it (it was lost
// before, the C never updated again, "has no C file: … exists already"). Its Properties' base language: C alone (an
// Explorer 16/32 runs XC16's C). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'PicFsm';
const disk = (f) => path.join(env.server.workspace, NAME, f);
const read = (f) => (fs.existsSync(disk(f)) ? fs.readFileSync(disk(f), 'utf8') : null);
const until = async (f, what) => { for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 100))) if (f()) return; assert.fail(`timed out waiting for ${what}`); };
const TRAFFIC = JSON.parse(fs.readFileSync(new URL('../../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8'));
const EMPTY = { version: 1, kind: 'fsm', name: 'blink', lang: 'vhdl', type: 'moore', clock: 'clk', reset: { name: 'rst', active: 'high', sync: false }, encoding: 'binary', style: '3process', inputs: [], outputs: [], states: [], transitions: [], initial: '' };
// the open FSM editor's model changed by `fn` (as drawn), then saved
const draw = (page, fn) => page.eval(async (src) => {
  const d = window.Silinx.active, ed = d.fsmEditor, m = structuredClone(ed.getModel());
  new Function('m', src)(m);
  ed.applyModel(m, { mine: true });
  await (await import('/js/app.js')).flushDoc(d);
}, fn);

uiTest('#7645 an FSM on a PIC: drawn and saved, its C made and linked; the next edit\'s save updates it; its base language C alone', E, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-fpga-pic24', files: { 'pic/blink.fsm.json': JSON.stringify(EMPTY, null, 2) } });
  await page.openProject(NAME);
  await page.eval(() => window.SilinxApp.openFile('pic/blink.fsm.json'));
  await page.waitFor(() => window.Silinx.active?.id === 'fsm:pic/blink.fsm.json' && !!window.Silinx.active.fsmEditor, [], { what: 'its editor' });
  // (empty: its C made at once, its module's skeleton of no states, #7839)
  await until(() => /^void blink_tick\(void\) \{\n {2}stepMachine\(\);\n\}$/m.test(read('pic/blink.c') ?? ''), 'its empty C');
  assert.ok(!/CARS/i.test(read('pic/blink.c')), 'no state yet');
  // (drawn: the traffic light's states; saved: its C made again, the drawing linked)
  await draw(page, `const t = ${JSON.stringify(TRAFFIC)}; for (const k of ['inputs', 'outputs', 'states', 'transitions', 'initial', 'type']) m[k] = t[k];`);
  await until(() => /CARS_YELLOW/i.test(read('pic/blink.c') ?? '') && JSON.parse(read('pic/blink.fsm.json')).generatedFile === 'pic/blink.c', 'its C made, linked');
  await page.waitConsole(/^pic\/blink\.c generated from pic\/blink\.fsm\.json$/m);
  // (the next edit: its link kept by the editor's save, its C following)
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  await draw(page, 'm.states[0].name = "ZZTOP";');
  await until(() => /ZZTOP/i.test(read('pic/blink.c') ?? ''), 'its C following the edit');
  assert.equal(JSON.parse(read('pic/blink.fsm.json')).generatedFile, 'pic/blink.c', 'still linked');
  assert.ok(!(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent))).some((l) => /has no C file/.test(l)));
  // (its board's Properties: its base language C alone)
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const ED = '.doc:not([hidden]) .circuit-editor';
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`), [ED], { what: 'the bench' });
  if (await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED)) await page.click(`${ED} .circ-comp-btn`);
  const id = JSON.parse(read('bench.circ.json')).parts.find((p) => p.label === 'pic').id;
  await page.waitFor((ed, i) => document.querySelector(`${ed} .circ-canvas [data-id=${i}]`), [ED, id], { what: 'its parts' });
  await page.eval((i) => window.Silinx.active.circuitEditor.select({ id: i }), id);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`), [ED], { what: 'its base language' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`).options].map((o) => o.value).filter(Boolean), ED), ['c']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
