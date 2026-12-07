// UI (#7780): the project's bench is its root, never a module (core/circuit-modules.js BENCH_NOT_MODULE): a device's
// circuit's Parts panel lists the project's modules but not the bench; a chip of it pasted is refused with its words in
// the console; a circuit holding one already has no row of a module missing, its Check says why. In English and in
// Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const NOT = "the project's bench is its root, not a module: no circuit nor schematic holds it";
const NAO = 'a bancada do projeto é a sua raiz, não um módulo: nenhum circuito nem esquemático a tem';

for (const lang of ['en', 'pt']) {
  uiTest(`#7780 the bench is no module: not in the Parts panel, a chip of it refused, one there already its Check's error (${lang})`, E, async (page) => {
    const name = `BenchMod${lang}`;
    const xpto = { ...newCircuit('xpto'), parts: [{ id: 'U1', type: 'module:bench', x: 0, y: 0 }] };
    await makeProject(env, { name, template: 'uart-fpga-esp32', files: { 'fpga/xpto.circ.json': JSON.stringify(newCircuit('xpto'), null, 2), 'fpga/held.circ.json': JSON.stringify({ ...xpto, name: 'held' }, null, 2) } });
    await page.openProject(name);
    if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    try {
      await page.eval(() => window.SilinxApp.openFile('fpga/xpto.circ.json'));
      await page.waitFor((ed) => window.Silinx.active?.path === 'fpga/xpto.circ.json' && document.querySelector(`${ed} .circ-lib-part[data-part="supply"]`), [ED], { what: 'the Parts panel' });
      await page.eval((ed) => { for (const t of document.querySelectorAll(`${ed} .circ-lib-title:not(.open)`)) t.click(); }, ED);
      // (the project's modules, the bench not among them)
      await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="module:uart_rx"]`), [ED], { what: 'the project\'s modules' });
      assert.equal(await page.eval((ed) => !!document.querySelector(`${ed} .circ-lib-part[data-part="module:bench"]`), ED), false);
      // (pasted: refused, its words in the console, nothing placed)
      const was = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.id));
      await page.eval(async () => {
        (await import('/js/clipboard.js')).writeClip('circuit', { from: 'other', parts: [{ id: 'U9', type: 'module:bench', x: 0, y: 0 }], wires: [] });
        window.Silinx.active.circuitEditor.paste();
      });
      const said = `bench: ${lang === 'pt' ? NAO : NOT}`;
      await page.waitFor((w) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes(w)), [said], { what: 'the refusal' });
      assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.id)), was);
      // (a circuit holding one already: no row of a module missing, its Check's error said)
      await page.leftTab('design');
      await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => r.textContent.startsWith('held')), [], { what: 'the held circuit\'s row' });
      assert.equal(await page.eval(() => [...document.querySelectorAll('#hier .row')].some((r) => /^U1 : bench/.test(r.textContent))), false);
      await page.eval(() => window.SilinxApp.openFile('fpga/held.circ.json'));
      await page.waitFor(() => window.Silinx.active?.path === 'fpga/held.circ.json' && !!window.Silinx.active?.circuitEditor, [], { what: 'the held circuit open' });
      await page.click(`${ED} .circ-check`);
      const check = `U1 (bench): ${lang === 'pt' ? NAO : NOT}`;
      await page.waitFor((w) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes(w)), [check], { what: 'the Check\'s error' });
      assert.ok(!(await page.consoleText()).includes("no part 'module:bench'"));
    } finally {
      if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    }
  });
}
