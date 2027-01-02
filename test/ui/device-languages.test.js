// UI (#7192): Settings ▸ Device Languages… (web/js/device-languages.js): each kind of device's language chosen, kept by
// the server (config.json's `languages`, as the MCP's set_device_languages), said in the console; a board placed on a
// bench in the Circuit editor takes its kind's on its part; in Portuguese. A save refused: its error, the languages kept
// before back; two OKs, the second while the first is being saved: one save after the other, the first's refusal not
// undoing the second (#12214).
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

uiTest('#12214 Device Languages: a save refused says so and puts the languages back; a second OK meanwhile is kept, the first refused or not', E, async (page) => {
  // (each save held until answered: kept by the server, or refused)
  await page.eval(() => {
    const real = window.__realFetch = window.fetch;
    window.__saves = [];
    window.fetch = (...a) => (a[1]?.method === 'PUT' && /\/api\/toolchain/.test(String(a[0]))
      ? new Promise((done) => window.__saves.push({ keep: () => done(real(...a)), refuse: (error) => done(new Response(JSON.stringify({ error }), { status: 500, headers: { 'Content-Type': 'application/json' } })) }))
      : real(...a));
  });
  const choose = async (v) => {
    await page.eval(() => { import('/js/device-languages.js').then((m) => m.deviceLanguagesDialog()); });
    await page.waitFor(() => document.querySelector('.device-languages-dialog select[data-kind=python]'), [], { what: 'the dialog' });
    await page.eval((x) => { document.querySelector('.device-languages-dialog select[data-kind=python]').value = x; }, v);
    await page.dialogButton('OK');
    await page.waitNoDialog();
  };
  const now = () => page.eval(async () => (await (await import('/js/device-languages.js')).deviceLanguages()).python);
  const server = async () => (await env.server.api('GET', '/api/toolchain')).config.languages?.python ?? 'micropython';
  const saves = (n) => page.waitFor((k) => window.__saves.length === k, [n], { what: `${n} saves asked for` });
  const said = async () => (await page.consoleText()).split('\n').filter((l) => /Device [Ll]anguages:|WARNING|ERROR/.test(l));
  const before = (await said()).length;
  try {
    // one save, refused
    await choose('c');
    await saves(1);
    assert.equal(await now(), 'c');
    await page.eval(() => window.__saves[0].refuse('the disk is full'));
    await page.waitConsole(/^ERROR: Device Languages: the disk is full$/m);
    assert.equal(await now(), 'micropython');
    assert.equal(await server(), 'micropython');
    // a second OK while the first is being saved, the first then refused: the second's stays
    await choose('c');
    await saves(2);
    await choose('circuitpython');
    assert.equal(await page.eval(() => window.__saves.length), 2);   // (the second waits for the first)
    await page.eval(() => window.__saves[1].refuse('the disk is full again'));
    await saves(3);
    assert.equal(await now(), 'circuitpython');
    await page.eval(() => window.__saves[2].keep());
    await page.waitConsole(/^Device languages: FPGA VHDL-93, MicroPython boards CircuitPython, C boards C\.$/m);
    assert.equal(await now(), 'circuitpython');
    assert.equal(await server(), 'circuitpython');
    // both refused: back to the last ones kept, not to the first OK's
    await choose('c');
    await saves(4);
    await choose('micropython');
    await page.eval(() => window.__saves[3].refuse('one'));
    await saves(5);
    await page.eval(() => window.__saves[4].refuse('two'));
    await page.waitConsole(/^ERROR: Device Languages: two$/m);
    assert.equal(await now(), 'circuitpython');
    assert.equal(await server(), 'circuitpython');
    assert.deepEqual((await said()).slice(before), ['ERROR: Device Languages: the disk is full', 'ERROR: Device Languages: the disk is full again',
      'Device languages: FPGA VHDL-93, MicroPython boards CircuitPython, C boards C.', 'ERROR: Device Languages: one', 'ERROR: Device Languages: two']);
  } finally {
    await page.eval(() => { window.fetch = window.__realFetch; });
    await env.server.api('PUT', '/api/toolchain', { languages: { fpga: 'vhdl-93', python: 'micropython', c: 'c' } });
  }
});
