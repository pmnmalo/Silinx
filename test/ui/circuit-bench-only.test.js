// UI (#6809): a board, a shield or an instrument goes on the project's bench alone (core/mode-parts.js): an FPGA design's
// circuit (breadboard-fpga's src/breadboard.circ.json, a module inside the FPGA) offers no Boards, Shields nor
// Instruments in its Parts panel, a board pasted there is refused with its words in the console, and one there anyway
// is the Check's warning; a bench still offers them (a System's; an Arduino's its shields). In English and in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const F = 'basys2/src/breadboard.circ.json';
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
const groups = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-parts-side .asm-cap, ${ed} .circ-lib-title > span:first-child`)].map((e) => e.textContent.replace(/\s*\(\d+\)$/, '')), ED);
const ONLY = "only the project's bench (bench/bench.circ.json) holds boards, shields and instruments, not another circuit (breadboard.circ.json)";
const SO = 'só a bancada do projeto (bench/bench.circ.json) tem placas, shields e instrumentos, não outro circuito (breadboard.circ.json)';
// a board on the editor's clipboard, then Paste
const pasteUno = (page) => page.eval(async () => {
  (await import('/js/clipboard.js')).writeClip('circuit', { from: 'other', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }], wires: [] });
  window.Silinx.active.circuitEditor.paste();
});
const parts = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type));

for (const lang of ['en', 'pt']) {
  uiTest(`#6809 an FPGA design's circuit offers no board, shield nor instrument; a board pasted there refused; one there anyway the Check's warning (${lang})`, E, async (page) => {
    const name = `BenchOnly${lang}`;
    await makeProject(env, { name, template: 'breadboard-fpga', board: 'basys2' });
    await page.openProject(name);
    if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    try {
      await page.eval((p) => window.SilinxApp.openFile(p), F);
      await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the circuit open' });
      const g = await groups(page);
      for (const no of lang === 'pt' ? ['Placas', 'Shields', 'Instrumentos'] : ['Boards', 'Shields', 'Instruments']) assert.ok(!g.includes(no), `${no}: ${g.join(', ')}`);
      assert.ok(g.includes(lang === 'pt' ? 'Entradas' : 'Inputs'), g.join(', '));
      // (pasted: refused, its words in the console, nothing placed)
      const was = await parts(page);
      await pasteUno(page);
      await page.waitFor((w) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes(w)), [lang === 'pt' ? SO : ONLY], { what: 'the refusal' });
      assert.deepEqual(await parts(page), was);
      assert.deepEqual(await warnings(page), [lang === 'pt' ? `WARNING: breadboard.circ.json: Arduino Uno: ${SO}` : `WARNING: breadboard.circ.json: Arduino Uno: ${ONLY}`]);
      // (one there anyway, written as it is: kept, its Check's warning)
      const m = await page.eval(() => window.Silinx.active.circuitEditor.getModel());
      await page.eval(async (n, f, t) => { const { api } = await import('/js/api.js'); await api.writeFile(n, f, t); }, name, F, JSON.stringify({ ...m, parts: [...m.parts, { id: 'A9', type: 'arduino-uno', x: 200, y: 200 }] }, null, 2));
      await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
      await page.eval((p) => window.SilinxApp.openFile(p), F);
      await page.waitFor(() => window.Silinx.active?.circuitEditor?.getModel().parts.some((p) => p.id === 'A9'), [], { what: 'the board kept' });
      await page.click(`${ED} .circ-check`);
      const check = lang === 'pt' ? `A9 (Arduino Uno): ${SO}` : `A9 (Arduino Uno): ${ONLY}`;
      await page.waitFor((w) => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes(w)), [check], { what: 'the Check\'s warning' });
    } finally {
      if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    }
  });
}

uiTest('#6809 the bench still offers them: a System\'s its boards, shields and instruments; an Arduino\'s single device project its shields (its one board placed)', E, async (page) => {
  await makeProject(env, { name: 'BenchSys', template: 'adc-pmod' });
  await page.openProject('BenchSys');
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  const g = await groups(page);
  assert.ok(['Boards', 'Shields', 'Instruments'].every((x) => g.includes(x)), g.join(', '));
  await makeProject(env, { name: 'BenchUno', template: 'clock-arduino' });
  await page.openProject('BenchUno');
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  await page.waitFor(() => window.Silinx.project?.name === 'BenchUno' && !!window.Silinx.active?.circuitEditor, [], { what: 'the Uno\'s bench open' });
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .circ-lib-title > span:first-child')].some((e) => /^Shields/.test(e.textContent)), [], { what: 'its Shields' });
  assert.deepEqual(await warnings(page), []);
});
