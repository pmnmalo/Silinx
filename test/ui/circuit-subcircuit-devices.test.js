// UI (#7716): the bench's circuits hold devices (core/mode-parts.js benchPlace, core/bench-flatten.js subCircuitRefusal):
// a Library circuit's Parts panel offers the boards; a device's circuit offers neither the boards nor a circuit holding
// devices (its other modules still); a circuit holding devices out of the Library, placed on the bench already, is not
// offered again, and pasted there it is refused with its words in the console; the Design pane's row of a sub-circuit's
// device says where it is ((Arduino Uno, in U1)). In English and in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';
import { generateCircuit } from '../../core/circuit-hdl.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
// a circuit holding an Arduino Uno: the Library's with its generated HDL beside it, the bench's with none (#8219: the bench
// has no HDL; a bench circuit's HDL of before, migrated on open, is test/bench-hdl.test.js's)
const station = (name) => ({ ...newCircuit(name), parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }] });
const files = (dir, name) => (dir === 'lib'
  ? { [`${dir}/${name}.circ.json`]: JSON.stringify({ ...station(name), generatedFile: `${dir}/${name}.vhd` }, null, 2), [`${dir}/${name}.vhd`]: generateCircuit(station(name), 'vhdl').code }
  : { [`${dir}/${name}.circ.json`]: JSON.stringify(station(name), null, 2) });
const offered = (page, types) => page.eval((ed, ts) => ts.map((t) => !!document.querySelector(`${ed} .circ-lib-part[data-part="${t}"]`)), ED, types);
const open = async (page, f) => {
  await page.eval((p) => window.SilinxApp.openFile(p), f);
  await page.waitFor((p) => window.Silinx.active?.path === p && !!window.Silinx.active?.circuitEditor, [f], { what: f });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="supply"]`), [ED], { what: 'the Parts panel' });
  // (every group unfolded)
  await page.eval((ed) => { for (const t of document.querySelectorAll(`${ed} .circ-lib-title:not(.open)`)) t.click(); }, ED);
};
const PLACED = 'probe: it holds devices and is placed already (U3 in bench.circ.json): move it to the Library to place it again';
const COLOCADO = 'probe: tem dispositivos e já está colocado (U3 em bench.circ.json): mova-o para a Biblioteca para o colocar de novo';
// (the device's circuit, as a project of before held one: Open Project's warning, an FPGA taking none, #8042)
const MISPLACED = {
  en: "WARNING: Open Project: fpga/x.circ.json: a circuit is not a source of an FPGA: it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs (left as it is: move it to the bench (its row's Move to ▸ Bench), or remove it from the project)",
  pt: 'WARNING: Abrir Projeto: fpga/x.circ.json: um circuito não é uma fonte de uma FPGA: recebe .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, esquemáticos, diagramas de estados, fluxogramas ASM, redes de Petri, tabelas de verdade, mapas de registos e laboratórios guiados (deixado como está: mova-o para a bancada (Mover para ▸ Bancada da sua linha), ou remova-o do projeto)',
};

for (const lang of ['en', 'pt']) {
  uiTest(`#7716 the bench's circuits hold devices; a device's circuit none; a circuit holding devices out of the Library placed once (${lang})`, E, async (page) => {
    const name = `SubDev${lang}`;
    await makeProject(env, { name, template: 'uart-fpga-esp32', files: { ...files('lib', 'kit'), ...files('src', 'probe'), 'fpga/x.circ.json': JSON.stringify(newCircuit('x'), null, 2) } });
    // (the project's own circuit holding devices on the bench already)
    const bench = await env.server.api('GET', `/api/projects/${name}/file?path=bench.circ.json`);
    const m = JSON.parse(typeof bench === 'string' ? bench : bench.text);
    await env.server.api('PUT', `/api/projects/${name}/file?path=bench.circ.json`, JSON.stringify({ ...m, parts: [...m.parts, { id: 'U3', type: 'module:probe', x: 0, y: 200 }] }, null, 2));
    await page.openProject(name);
    if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    try {
      // (a Library circuit: the boards and the chips)
      await open(page, 'lib/kit.circ.json');
      assert.deepEqual(await offered(page, ['arduino-uno', 'chip:atmega328p-pdip28']), [true, true]);
      // (a device's circuit: no board, no circuit holding devices; its other modules)
      await open(page, 'fpga/x.circ.json');
      assert.deepEqual(await offered(page, ['arduino-uno', 'module:kit', 'module:probe', 'module:uart_rx']), [false, false, false, true]);
      // (the bench: the Library's circuit again, not the project's own placed already; pasted, refused)
      await open(page, 'bench.circ.json');
      assert.deepEqual(await offered(page, ['module:kit', 'module:probe']), [true, false]);
      const was = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.length);
      await page.eval(async () => {
        (await import('/js/clipboard.js')).writeClip('circuit', { from: 'other', parts: [{ id: 'U9', type: 'module:probe', x: 0, y: 0 }], wires: [] });
        window.Silinx.active.circuitEditor.paste();
      });
      const said = lang === 'pt' ? COLOCADO : PLACED;
      await page.waitFor((w) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes(w)), [said], { what: 'the refusal' });
      assert.equal(await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.length), was);
      assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), [MISPLACED[lang], `WARNING: bench.circ.json: ${said}`]);
    } finally {
      if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    }
  });
}

uiTest('#7772 a circuit whose devices are all in its sub-circuits: offered by the Parts panel and placed from it, its devices on the bench; one with no device at any level not offered', E, async (page) => {
  const name = 'SubRack', two = (type) => [{ id: 'U1', type, x: 0, y: 0 }, { id: 'U2', type, x: 0, y: 40 }];
  // (their HDL as a project of before has it: no Devices line in the rack's)
  const lib = (n, parts) => ({ [`lib/${n}.circ.json`]: JSON.stringify({ ...newCircuit(n), parts, generatedFile: `lib/${n}.vhd` }, null, 2), [`lib/${n}.vhd`]: generateCircuit(newCircuit(n), 'vhdl').code });
  await makeProject(env, { name, template: 'uart-fpga-esp32', files: { ...files('lib', 'station'), ...lib('rack', two('module:station')), ...lib('plain', []), ...lib('hollow', two('module:plain')) } });
  await page.openProject(name);
  await open(page, 'bench.circ.json');
  assert.deepEqual(await offered(page, ['module:station', 'module:rack', 'module:plain', 'module:hollow']), [true, true, false, false]);
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="module:rack"]`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="module:rack"]`);
  await page.click(`${ED} .circ-canvas`);
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'module:rack'), [], { what: 'the rack placed' });
  await page.key('Escape');
  await page.leftTab('design');
  await page.waitFor(() => ['U1_U1_uno', 'U1_U2_uno'].every((n) => [...document.querySelectorAll('#hier .row')].some((r) => r.textContent.startsWith(n))), [], { what: 'the rack\'s devices\' rows' });
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
});

uiTest('#9695 a chain of six circuits with no HDL file, a board in the first: the sixth offered by the Parts panel; two holding each other not', E, async (page) => {
  const name = 'SubChain', of = (n, inner) => ({ [`src/${n}.circ.json`]: JSON.stringify({ ...newCircuit(n), parts: [{ id: 'U1', type: `module:${inner}`, x: 0, y: 0 }] }, null, 2) });
  await makeProject(env, { name, template: 'uart-fpga-esp32', files: { ...files('src', 'c1'), ...of('c2', 'c1'), ...of('c3', 'c2'), ...of('c4', 'c3'), ...of('c5', 'c4'), ...of('c6', 'c5'), ...of('p', 'q'), ...of('q', 'p') } });
  await page.openProject(name);
  await open(page, 'bench.circ.json');
  // (the five below it are placed already, each in the next: not offered again, #7716)
  assert.deepEqual(await offered(page, ['module:c6', 'module:p', 'module:q']), [true, false, false]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
});

for (const lang of ['en', 'pt']) {
  uiTest(`#7716 the Design pane: a sub-circuit's device's row says where it is, (Arduino Uno, in U1) (${lang})`, E, async (page) => {
    const name = `SubRows${lang}`;
    await makeProject(env, { name, template: 'uart-fpga-esp32', files: files('lib', 'kit') });
    const bench = await env.server.api('GET', `/api/projects/${name}/file?path=bench.circ.json`);
    const m = JSON.parse(typeof bench === 'string' ? bench : bench.text);
    await env.server.api('PUT', `/api/projects/${name}/file?path=bench.circ.json`, JSON.stringify({ ...m, parts: [...m.parts, { id: 'U1', type: 'module:kit', x: 0, y: 200 }, { id: 'U2', type: 'module:kit', x: 0, y: 240 }] }, null, 2));
    await page.openProject(name);
    if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    try {
      await page.leftTab('design');
      const meta = (id) => page.eval((n) => [...document.querySelectorAll('#hier .row')].find((r) => r.textContent.startsWith(n))?.querySelector('.meta')?.textContent ?? null, id);
      await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => r.textContent.includes('U2_uno')), [], { what: 'the sub-circuits\' devices\' rows' });
      const at = lang === 'pt' ? 'em' : 'in';
      assert.deepEqual([await meta('U1_uno'), await meta('U2_uno')], [`(Arduino Uno, ${at} U1)`, `(Arduino Uno, ${at} U2)`]);
      assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
    } finally {
      if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    }
  });
}
