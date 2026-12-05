// UI (#7192): a device's language changed in its Properties, on the bench (web/js/device-language-ui.js). A single
// device's FPGA to Verilog: its drawings' HDL made again in Verilog (traffic's state diagram: its .v, no .vhd), its HDL
// written by hand as it was; an Arduino's to MicroPython refused, its sketch named, its language as it was; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const tree = async (name) => (await env.server.api('GET', `/api/projects/${name}`)).fileTree;

async function openBench(page, part) {
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed, id) => document.querySelector(`${ed} .circ-canvas [data-id="${id}"]`), [ED, part], { what: 'the bench' });
  await page.eval((id) => window.Silinx.active.circuitEditor.select({ id }), part);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`), [ED], { what: 'its language' });
}
const setLang = (page, v) => page.eval((ed, x) => { const s = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`); s.value = x; s.dispatchEvent(new Event('change', { bubbles: true })); }, ED, v);

uiTest('#7192 a single device\'s language changed to Verilog in its Properties: its drawings\' HDL made again in it', E, async (page) => {
  await makeProject(env, { name: 'TrLang', template: 'traffic-fpga' });
  const top0 = await readWs(env, 'TrLang', 'basys2/src/top.vhd');
  await page.openProject('TrLang');
  await openBench(page, 'F1');
  await setLang(page, 'verilog');
  for (let t = Date.now(); !(await tree('TrLang')).includes('basys2/src/traffic.v'); await new Promise((r) => setTimeout(r, 200))) if (Date.now() - t > 20000) assert.fail('traffic.v made');
  assert.ok(!(await tree('TrLang')).includes('basys2/src/traffic.vhd'));
  assert.equal(await readWs(env, 'TrLang', 'basys2/src/top.vhd'), top0, 'its HDL written by hand as it was');
  assert.equal(await page.eval(() => window.SilinxApp.S.project.preferredLanguage), 'verilog');
});

uiTest('#7192 an Arduino\'s language changed to MicroPython: refused, its sketch named; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ArdLang', template: 'blinky-arduino' });
  await page.openProject('ArdLang');
  const id = JSON.parse(await readWs(env, 'ArdLang', BENCH_PATH)).parts.find((p) => p.type === 'arduino-uno').id;
  await openBench(page, id);
  await setLang(page, 'micropython');
  await page.waitFor(() => /its sources uno\/blinky\.ino cannot run in MicroPython: not changed/.test(document.body.textContent), [], { what: 'the refusal' });
  assert.equal(await page.eval((i) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i).lang, id), 'c');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await openBench(page, id);
    await setLang(page, 'micropython');
    await page.waitFor(() => /as suas fontes uno\/blinky\.ino não correm em MicroPython: não mudada/.test(document.body.textContent), [], { what: 'the refusal in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
