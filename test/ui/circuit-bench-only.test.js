// UI (#6809): a board, a shield or an instrument goes on the project's bench alone (core/mode-parts.js): an FPGA design's
// circuit (a module inside the FPGA: breadboard-circuit's circuit written into gates-fpga's device folder as
// basys2/src/breadboard.circ.json, as a project of before held one, #8041; Open Project's warning for it, #8042) offers
// no Boards, Shields nor Instruments in its Parts panel, a board pasted there is refused with its words in the console,
// and one there anyway is the Check's warning; a bench still offers them (a System's; an Arduino's its shields). In English and in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const F = 'basys2/src/breadboard.circ.json';
// (breadboard-circuit's circuit, named breadboard, the device's own)
const CIRC = JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/breadboard-circuit/bench/bench.circ.json'), 'utf8')), name: 'breadboard' }, null, 2);
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
const groups = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-parts-side .asm-cap, ${ed} .circ-lib-title > span:first-child`)].map((e) => e.textContent.replace(/\s*\(\d+\)$/, '')), ED);
const ONLY = "only the project's bench (bench.circ.json) and its circuits hold boards, shields and instruments, not a device's circuit (breadboard.circ.json)";
const SO = 'só a bancada do projeto (bench.circ.json) e os seus circuitos têm placas, shields e instrumentos, não o circuito de um dispositivo (breadboard.circ.json)';
// (a circuit in an FPGA's folder, an FPGA taking none since #8042: Open Project's warning, the file left as it is)
const MISPLACED = { en: `WARNING: Open Project: ${F}: a circuit is not a source of an FPGA: it takes .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, schematics, state diagrams, ASM charts, Petri nets, truth tables, register maps and guided labs (left as it is: move it to the bench (its row's Move to ▸ Bench), or remove it from the project)`,
  pt: `WARNING: Abrir Projeto: ${F}: um circuito não é uma fonte de uma FPGA: recebe .v, .sv, .vh, .vhd, .vhdl, .ucf, .mem, .hex, .c, .cpp, .h, .hpp, esquemáticos, diagramas de estados, fluxogramas ASM, redes de Petri, tabelas de verdade, mapas de registos e laboratórios guiados (deixado como está: mova-o para a bancada (Mover para ▸ Bancada da sua linha), ou remova-o do projeto)` };
// a board on the editor's clipboard, then Paste
const pasteUno = (page) => page.eval(async () => {
  (await import('/js/clipboard.js')).writeClip('circuit', { from: 'other', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }], wires: [] });
  window.Silinx.active.circuitEditor.paste();
});
const parts = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type));

for (const lang of ['en', 'pt']) {
  uiTest(`#6809 an FPGA design's circuit offers no board, shield nor instrument; a board pasted there refused; one there anyway the Check's warning (${lang})`, E, async (page) => {
    const name = `BenchOnly${lang}`;
    await makeProject(env, { name, template: 'gates-fpga', board: 'basys2', files: { [F]: CIRC } });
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
      assert.deepEqual(await warnings(page), [MISPLACED[lang], lang === 'pt' ? `WARNING: breadboard.circ.json: Arduino Uno: ${SO}` : `WARNING: breadboard.circ.json: Arduino Uno: ${ONLY}`]);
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
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  const g = await groups(page);
  assert.ok(['Boards', 'Shields', 'Instruments'].every((x) => g.includes(x)), g.join(', '));
  await makeProject(env, { name: 'BenchUno', template: 'clock-arduino' });
  await page.openProject('BenchUno');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.project?.name === 'BenchUno' && !!window.Silinx.active?.circuitEditor, [], { what: 'the Uno\'s bench open' });
  await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .circ-lib-title > span:first-child')].some((e) => /^Shields/.test(e.textContent)), [], { what: 'its Shields' });
  assert.deepEqual(await warnings(page), []);
});
