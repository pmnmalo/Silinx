// UI (#8135: the Board Emulator's #163 in Try it; on the bench's drawing since #8372, #8465): a reload comes back to Try it,
// run again on the bench's drawing: the project's own device's (its Try it, its view key `bench-try:`), a bench's device's
// (its row's Try it, `bench-try:<node>`) and the bench's own (its row's menu's, `trybench:<file>`; a single device's bench's
// toolbar's too, #8597), the bench in front; a Try it
// stopped before the reload not run again; a device no longer on the bench not reopened, no message. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench, stopBench, BENCH_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const docs = (page) => page.eval(() => ({ docs: window.Silinx.docs.map((d) => `${d.id} ${d.title}`), active: window.Silinx.active?.id }));
const keptAs = (page, name, key) => page.waitFor((k, n) => { const v = JSON.parse(localStorage.getItem(`silinx.view.${n}`)); return v?.open.includes(k) && v.active === k; }, [key, name], { what: `${key} kept` });
const opened = (page, name) => page.waitFor((n) => window.SilinxApp.S.project?.name === n && window.SilinxApp.S.modules?.length, [name], { what: 'the project open', timeout: 30000 });
const BENCH = [`${BENCH_DOC} bench.circ.json`];

uiTest('#8135 #8465 a reload comes back to Try it, run again on the bench: the project\'s device\'s, a bench device\'s, the bench\'s own; a stopped one, one gone not', E, async (page) => {
  await makeProject(env, { name: 'TryReopen', template: 'blinky-fpga' });
  await page.openProject('TryReopen');
  await opened(page, 'TryReopen');
  // the project's own device (its Try it)
  await page.eval(() => { import('/js/try-it.js').then((m) => m.tryIt({})); });
  await onBench(page, { what: 'Try it on the bench' });
  assert.deepEqual(await docs(page), { docs: BENCH, active: BENCH_DOC });   // (no Design Summary opened with the project, #8388)
  await keptAs(page, 'TryReopen', 'bench-try:');
  await page.reload();
  await onBench(page, { what: 'Try it on the bench again' });
  assert.deepEqual(await docs(page), { docs: BENCH, active: BENCH_DOC });
  // stopped: its drawing's own key again, a reload does not run it
  await stopBench(page);
  await keptAs(page, 'TryReopen', BENCH_DOC);
  await page.reload();
  await page.waitFor((d) => window.Silinx.active?.id === d && !!window.Silinx.active.circuitEditor, [BENCH_DOC], { what: 'the bench reopened', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await page.eval(() => window.Silinx.active.circuitEditor.simulating()), false, 'not run again');
  // the bench's toolbar's Try it, a single device's bench (#8597): its key `trybench:<file>`, run again on the bench, no
  // "the project has no bench of devices"
  await page.eval((d) => window.SilinxApp.findDoc(d).circuitEditor.toggleSim(), BENCH_DOC);
  await onBench(page, { what: 'the bench\'s toolbar\'s Try it' });
  await keptAs(page, 'TryReopen', 'trybench:bench.circ.json');
  await page.reload();
  await onBench(page, { what: 'the bench\'s toolbar\'s Try it again' });
  assert.deepEqual(await docs(page), { docs: BENCH, active: BENCH_DOC });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-errors .diag')].map((d) => d.textContent)), []);
  await stopBench(page);
  // a bench's device (its row's Try it), a project of several devices: its node's key
  await makeProject(env, { name: 'TryReopenBench', template: 'uart-avr' });
  await page.openProject('TryReopenBench');
  await opened(page, 'TryReopenBench');
  await page.waitFor(async () => !!(await import('/js/design-bench.js')).shownSystem()?.system?.nodes.some((n) => n.id === 'fpga'), [], { what: 'the bench\'s devices', timeout: 60000 });
  await page.eval(async () => { const s = (await import('/js/design-bench.js')).shownSystem(); (await import('/js/try-it.js')).tryIt({ node: s.system.nodes.find((n) => n.id === 'fpga') }); });
  await onBench(page, { what: 'the device\'s Try it' });
  await keptAs(page, 'TryReopenBench', 'bench-try:fpga');
  const node = await docs(page);
  await page.reload();
  await onBench(page, { what: 'the device\'s Try it again' });
  assert.deepEqual(await docs(page), node);
  assert.equal(await page.eval(() => document.querySelectorAll('.doc:not([hidden]) .try-panel .sysemu-fpga').length), 1, 'the FPGA alone');
  // the bench's own Try it (its row's menu's): its key, run again
  await stopBench(page);
  await page.eval(async () => (await import('/js/circuit-try-bench.js')).tryBench());
  await onBench(page, { what: 'the bench\'s Try it' });
  await keptAs(page, 'TryReopenBench', 'trybench:bench.circ.json');
  await page.reload();
  await onBench(page, { what: 'the bench\'s Try it again' });
  assert.deepEqual(await docs(page), node);
  // a device no longer on the bench: not reopened, no message
  await page.eval(() => { const k = 'silinx.view.TryReopenBench'; const v = JSON.parse(localStorage.getItem(k)); v.open = ['summary', 'bench-try:gone']; v.active = 'bench-try:gone'; localStorage.setItem(k, JSON.stringify(v)); });
  await page.reload();
  await opened(page, 'TryReopenBench');
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(!(await docs(page)).docs.some((d) => d.startsWith(BENCH_DOC)), JSON.stringify(await docs(page)));
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay')), null, 'no message');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
