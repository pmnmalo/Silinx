// UI (#8135: the Board Emulator's #163 in Try it): a reload comes back to Try it's board, run again: the project's own
// device's (the toolbar's Try it, its view key `try:`), and a bench's device's (its row's Try it, `try:<node>`), the
// document in front kept in front; a device no longer on the bench not reopened, no message. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryDevice } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DOC = 'sysemu:bench.circ.json';
const docs = (page) => page.eval(() => ({ docs: window.Silinx.docs.map((d) => `${d.id} ${d.title}`), active: window.Silinx.active?.id }));
const running = (page, what) => page.waitFor((id) => window.SilinxApp.findDoc(id)?.emulator?.state()?.running, [DOC], { what, timeout: 90000 });
const kept = (page, name) => page.eval((k) => JSON.parse(localStorage.getItem(k)), `silinx.view.${name}`);

uiTest('#8135 a reload comes back to Try it\'s board, run again: the project\'s device\'s, a bench device\'s; one gone not reopened', E, async (page) => {
  await makeProject(env, { name: 'TryReopen', template: 'blinky-fpga' });
  await page.openProject('TryReopen');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'TryReopen' && window.SilinxApp.S.modules?.length, [], { what: 'the project open', timeout: 30000 });
  // the project's own device (the toolbar's Try it)
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await running(page, 'Try it\'s board');
  const before = await docs(page);
  assert.deepEqual(before, { docs: [`${DOC} Try it (top)`], active: DOC });   // (no Design Summary opened with the project, #8388)
  assert.deepEqual([(await kept(page, 'TryReopen')).open, (await kept(page, 'TryReopen')).active], [['try:'], 'try:']);
  await page.reload();
  await running(page, 'Try it\'s board again');
  assert.deepEqual(await docs(page), before);
  // a bench's device (its row's Try it), a project of several devices: its node's key
  await makeProject(env, { name: 'TryReopenBench', template: 'uart-avr' });
  await page.openProject('TryReopenBench');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'TryReopenBench' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await tryDevice(page, 'fpga');
  await page.waitFor(() => JSON.parse(localStorage.getItem('silinx.view.TryReopenBench'))?.open.includes('try:fpga'), [], { what: 'its node\'s key kept' });
  await running(page, 'the device\'s Try it');
  const node = await docs(page);
  await page.reload();
  await running(page, 'the device\'s Try it again');
  assert.deepEqual(await docs(page), node);
  // a device no longer on the bench: not reopened, no message
  await page.eval(() => { const k = 'silinx.view.TryReopenBench'; const v = JSON.parse(localStorage.getItem(k)); v.open = ['summary', 'try:gone']; v.active = 'try:gone'; localStorage.setItem(k, JSON.stringify(v)); });
  await page.reload();
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'TryReopenBench' && window.SilinxApp.S.modules?.length, [], { what: 'the project open', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(!(await docs(page)).docs.some((d) => d.startsWith(DOC)), JSON.stringify(await docs(page)));
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay')), null, 'no message');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
