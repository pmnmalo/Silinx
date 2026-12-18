// UI (#7192): Settings ▸ Device Languages… (web/js/device-languages.js): each kind of device's language chosen, kept by
// the server (config.json's `languages`, as the MCP's set_device_languages), said in the console; a board placed on a
// bench in the Circuit editor takes its kind's on its part; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/bench-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';

uiTest('#7192 Settings ▸ Device Languages…: chosen, kept by the server, said; a board placed takes its kind\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Langs', start: 'circuit' });
  await page.openProject('Langs');
  const open = () => page.eval(() => { import('/js/device-languages.js').then((m) => m.deviceLanguagesDialog()); });
  await open();
  await page.waitFor(() => document.querySelector('.device-languages-dialog select[data-kind=fpga]'), [], { what: 'the dialog' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.device-languages-dialog select')].map((s) => [s.dataset.kind, s.value])), [['fpga', 'vhdl-93'], ['python', 'micropython'], ['c', 'c']]);
  await page.eval(() => { const s = document.querySelector('.device-languages-dialog select[data-kind=fpga]'); s.value = 'verilog'; });
  await page.dialogButton('OK');
  await page.waitConsole(/Device languages: FPGA Verilog, MicroPython boards MicroPython, C boards C\./);
  assert.equal((await env.server.api('GET', '/api/toolchain')).config.languages.fpga, 'verilog');
  // (a board placed on the bench: its part's language Verilog)
  await page.eval((f) => import('/js/drawings.js').then((m) => m.openCircuit(f)), BENCH_PATH);
  await page.waitFor((ed) => document.querySelector(ed), [ED], { what: 'the bench' });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="fpga-basys2"]`), [ED], { what: 'the Boards' });
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="fpga-basys2"]`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="fpga-basys2"]`);
  await page.click(await page.eval((ed) => { const m = document.querySelector(`${ed} .circ-world`).getScreenCTM(); return { x: m.a * 10 * 20 + m.e, y: m.d * 10 * 20 + m.f }; }, ED));
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'fpga-basys2'), [], { what: 'the board placed' });
  assert.equal(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type === 'fpga-basys2').lang), 'verilog');
  // (in Portuguese)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await open();
    await page.waitFor(() => /Linguagens dos Dispositivos/.test(document.querySelector('.dlg-overlay')?.textContent ?? ''), [], { what: 'its title in Portuguese' });
    assert.ok(await page.eval(() => /Placas MicroPython/.test(document.querySelector('.device-languages-dialog').textContent)));
    await page.dialogButton('Cancelar');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await env.server.api('PUT', '/api/toolchain', { languages: { fpga: 'vhdl-93', python: 'micropython', c: 'c' } });
});
