// UI: a circuit of the library's chips the first thing opened after a reload (#10009): its Verilog needs the VHDL to Verilog
// translator, loaded on first use. The project opened from a cold page has the circuit's module, no message. A load that
// fails (no network): the project opens all the same, a warning says the real cause, in Portuguese too, and the circuit
// is made once the load works.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { msiBench } from '../circuit-helpers.mjs';
import { PARTS } from '../../core/circuit-parts.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const loaded = (page) => page.eval(() => !!globalThis[Symbol.for('silinx.translator')]);
const drawn = (page) => page.eval(async () => {
  const { designState: d } = await import('/js/state-design.js');
  return { modules: d.modules.map((m) => m.name), failed: d.failedDrawings, text: d.sources.map((s) => s.text).join('\n') };
});

uiTest('#10009 a circuit with library chips the first thing opened after a reload', () => env, async (page) => {
  assert.ok(PARTS['7442'].core?.vhdl && !PARTS['7442'].core.verilog);   // (a chip that is translated)
  const model = { ...msiBench('7442'), name: 'one_chip', lang: 'verilog' };
  await makeProject(env, { name: 'LazyCirc', board: 'basys2', preferredLanguage: 'verilog', top: 'one_chip', files: { 'src/one_chip.circ.json': JSON.stringify(model, null, 2) } });
  await page.reload();
  await page.booted();
  await page.openProject('LazyCirc');
  await page.waitFor(() => window.Silinx.project?.name === 'LazyCirc', [], { what: 'the project open' });
  const d = await drawn(page);
  assert.deepEqual([d.modules, d.failed], [['one_chip'], []]);
  assert.match(d.text, /module one_chip_sn74ls42_core\b/);
  assert.equal(await loaded(page), true);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR|not loaded/);
}, { timeout: 120000 });

uiTest('#10009 the translator that cannot be loaded: the project opens, the cause said, no fault of the circuit\'s; made once it loads', () => env, async (page) => {
  const model = { ...msiBench('7446'), name: 'one_chip', lang: 'verilog' };
  await makeProject(env, { name: 'LazyFail', board: 'basys2', preferredLanguage: 'verilog', top: 'plain', files: {
    'src/plain.v': 'module plain(input a, output y);\n  assign y = a;\nendmodule\n', 'src/one_chip.circ.json': JSON.stringify(model, null, 2) } });
  // (a Circuit project, its bench the circuit: a design module of the simulation, #9135)
  await makeProject(env, { name: 'LazyBench', start: 'circuit', preferredLanguage: 'verilog', files: { 'bench.circ.json': JSON.stringify({ ...msiBench('7449'), lang: 'verilog' }, null, 2) } });
  let refused = 0;
  const off = page.cdp.on((m) => {
    if (m.sessionId !== page.sessionId || m.method !== 'Fetch.requestPaused') return;
    refused++;
    page.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'InternetDisconnected' }).catch(() => {});
  });
  const open = async (name = 'LazyFail') => {
    await page.reload();
    await page.booted();
    await page.openProject(name);
    await page.waitFor((n) => window.Silinx.project?.name === n, [name], { what: 'the project open' });
    await page.eval(async () => { await (await import('/js/project.js')).currentProject(); });   // (its reads done)
  };
  const warnings = async () => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
  try {
    await page.send('Network.enable');
    await page.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*translate-to-verilog*', requestStage: 'Request' }] });
    await open();
    const d = await drawn(page);
    assert.ok(refused > 0, 'the load was refused');
    assert.ok(d.modules.includes('plain'), d.modules.join());
    assert.deepEqual(d.failed.map((f) => [f.path, f.notLoaded]), [['src/one_chip.circ.json', true]]);
    const w = await warnings();
    assert.equal(w.length, 1, w.join('\n'));
    assert.match(w[0], /WARNING: src\/one_chip\.circ\.json: its HDL cannot be made: the VHDL to Verilog translator could not be loaded \(.+\): check the connection and reload the page$/);
    await open('LazyBench');
    // (the last one: the page reloaded opens the last project first)
    assert.match((await warnings()).at(-1), /WARNING: bench\.circ\.json: its HDL cannot be made: the VHDL to Verilog translator could not be loaded \([^\n]+$/);
    await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
    await open();
    assert.match((await warnings()).join('\n'), /src\/one_chip\.circ\.json: o seu HDL não pode ser gerado: o tradutor de VHDL para Verilog não pôde ser carregado \(.+\): verifique a ligação e recarregue a página$/);
  } finally {
    await page.eval(() => localStorage.removeItem('silinx.lang'));
    await page.send('Fetch.disable');
    off();
  }
  await open('LazyBench');
  assert.deepEqual([(await drawn(page)).text.includes('_sn74ls49_core'), await warnings()], [true, []]);
  await open();
  const d = await drawn(page);
  assert.deepEqual([d.failed, d.modules.includes('one_chip'), await warnings()], [[], true, []]);
}, { timeout: 120000 });
