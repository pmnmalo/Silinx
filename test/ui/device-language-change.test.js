// UI (#7192): a device's language changed in its Properties, on the bench (web/js/device-language-ui.js). A single
// device's FPGA to Verilog: its drawings' HDL made again in Verilog (traffic's state diagram: its .v, no .vhd), its HDL
// written by hand as it was; a Pico's to C refused, its program named, its language as it was; in Portuguese. An Arduino's choices
// C and C++ alone, one that has MicroPython already set right by choosing C (#9619).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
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
  // (the files are on the server before the page has the project again, #12290)
  await page.waitFor(() => window.SilinxApp.S.project.preferredLanguage === 'verilog', [], { what: 'the page\'s language Verilog' });
  assert.ok(!(await tree('TrLang')).includes('basys2/src/traffic.vhd'));
  assert.equal(await readWs(env, 'TrLang', 'basys2/src/top.vhd'), top0, 'its HDL written by hand as it was');
});

const langOf = (page, id) => page.eval((i) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i).lang, id);
const shown = (page) => page.eval((ed) => { const s = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`); return [s.value, [...s.options].map((o) => o.value)]; }, ED);

uiTest('#7192 a Pico\'s language changed to C: refused, its MicroPython program named; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PicoLang', template: 'blinky-pico' });
  await page.openProject('PicoLang');
  await openBench(page, 'RP1');
  await setLang(page, 'c');
  await page.waitFor(() => /its sources pico\/main\.py cannot run in C: not changed/.test(document.body.textContent), [], { what: 'the refusal' });
  assert.equal(await langOf(page, 'RP1'), 'micropython');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await openBench(page, 'RP1');
    await setLang(page, 'c');
    await page.waitFor(() => /as suas fontes pico\/main\.py não correm em C: não mudada/.test(document.body.textContent), [], { what: 'the refusal in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

uiTest('#9619 an Arduino\'s language: C and C++ its only choices; a bench that has MicroPython opens as it is, and C sets it right', E, async (page) => {
  await makeProject(env, { name: 'ArdLang', template: 'blinky-arduino' });
  const bench = JSON.parse(await readWs(env, 'ArdLang', BENCH_PATH)), uno = bench.parts.find((p) => p.type === 'arduino-uno');
  uno.lang = 'micropython';
  await writeWs(env, 'ArdLang', BENCH_PATH, JSON.stringify(bench, null, 2));
  await page.openProject('ArdLang');
  await openBench(page, uno.id);
  assert.equal(await langOf(page, uno.id), 'micropython', 'opened: not changed');
  assert.deepEqual(await shown(page), ['', ['', 'c', 'cpp']]);
  await setLang(page, 'c');
  await page.waitFor((i) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === i).lang === 'c', [uno.id], { what: 'its language C' });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=lang]`)?.value === 'c', [ED], { what: 'C shown' });
});
