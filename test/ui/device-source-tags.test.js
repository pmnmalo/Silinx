// UI (#5873, #6417): the Design pane's [Add Source] on each device's row (web/js/design-system.js sourceTags), the
// buttons above the tree gone: Add Source for that device, its New Source tab's types and its Import Files tab's files
// its own only (core/source-types.js), in its node's folder, a file imported for real; no Implementation Constraints File
// in New Source. An FPGA project's device row, a Circuit
// project's own row (its bench, #6834: no Design row), a System's FPGA node and Arduino node, a PIC24's node and a single device project on the Explorer 16/32
// (#6093: its C, assembly, headers and drawings). In Portuguese. The console's lines exact.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { importTab, importFiles } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FPGA = ['Boolean Algebra', 'Digital Electronic Circuit', 'Module (HDL)', 'Schematic', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net',
  'Register Map', 'Clock Manager (DCM / PLL)', 'Block Memory', 'Test Bench', 'Memory Initialization File (.mem)', 'Guided Lab', 'C Function (HLS)', 'C++ Function (HLS)'];
// (the bench's own modules, #7427)
const BENCH = ['Boolean Algebra', 'Digital Electronic Circuit', 'Module (HDL)', 'Schematic', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net', 'Test Bench', 'Guided Lab'];
const CIRCUIT = ['Boolean Algebra', 'Digital Electronic Circuit', 'Schematic', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net', 'Guided Lab'];
const AVR = ['Arduino Sketch', 'C Source', 'C++ Source', 'Assembly', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net', 'Boolean Algebra'];

// each row's tags: [its label, [its tags' texts], [their tips]]
const tags = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].filter((r) => r.querySelector('.row-tags'))
  .map((r) => [r.querySelector('.lbl').textContent.trim(), [...r.querySelectorAll('.row-tag')].map((b) => b.textContent), [...r.querySelectorAll('.row-tag')].map((b) => b.title)]));
const clickTag = (page, label, tag) => page.eval((l, t) => [...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl')?.textContent.trim() === l).querySelector(`.row-tag[data-tag=${t}]`).click(), label, tag);
const types = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map((r) => [...r.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')));   // (its label, not its icon's)
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|Created)/.test(l)));

// Add Source opened by a row's [Add Source]: its New Source tab's types; then its File Name and Location page's location and whether it offers a
// language (More options, #7592); cancelled
async function newSourceOf(page, label) {
  await clickTag(page, label, 'add');
  await page.waitDialog('Add Source');
  const list = await types(page);
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .form-grid'), [], { what: 'the File Name and Location page' });
  // (its Location the list's choice, its language More options', a device's only, #7592)
  const at = await page.eval(() => { const g = document.querySelector('.dlg-overlay .form-grid'); const m = document.querySelector('.dlg-overlay .more-options'); return [g.querySelector('select').value, !!m && !m.hidden]; });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  return { list, at };
}
// Add Source opened by a row's [Add Source], its Import Files tab: its title and the files it takes; cancelled
async function importOf(page, label) {
  await clickTag(page, label, 'add');
  await importTab(page);
  const title = await page.waitFor(() => document.querySelector('.dlg-overlay .dlg-title span')?.textContent, [], { what: 'the dialog' });
  const accept = await page.eval(() => document.querySelector('.dlg-overlay input[type=file]').accept);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  return { title, accept };
}

// a file `name` (its text `text`) imported by the row `label`'s [Add Source] ▸ Import Files; its path in the project
async function importByTag(page, label, name, text) {
  const dir = path.join(env.tmp, 'add-source');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), text);
  const before = await page.eval(() => [...window.Silinx.fileTree]);
  await importFiles(page, [path.join(dir, name)], { open: () => clickTag(page, label, 'add') });
  await page.waitNoDialog();
  return page.waitFor((b) => window.Silinx.fileTree.find((f) => !b.includes(f)), [before], { what: `${name} imported` });
}

uiTest('#5873 #6417 an FPGA project: [Add Source] on its device row, none above the tree; New Source without a constraints file; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TagsFpga', template: 'gates-fpga' });
  await page.openProject('TagsFpga');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row-tags'), [], { what: 'the tags' });
  assert.equal(await page.eval(() => document.getElementById('task-src-bar')), null);
  // (the project's row, its bench's: its own modules' [Add Source], #7427; the device's row its own)
  const [[project, ptexts], [device, texts, tips], ...others] = await tags(page);
  assert.deepEqual([ptexts, texts, tips, others], [['Add'], ['Add'], ['Add Source…'], []]);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row-tags')].map((t) => t.closest('.row').dataset.key)), ['project', 'device']);
  // (the bench's own modules: a design's types, HDL modules, test benches and packages too, at the project's root, #7427)
  // (the bench's: no Language, a module's language its device's when it is part of one, #7483)
  assert.deepEqual(await newSourceOf(page, project), { list: BENCH, at: ['src', false] });
  assert.deepEqual(await newSourceOf(page, device), { list: FPGA, at: ['basys2/src', true] });
  assert.deepEqual(await importOf(page, device), { title: 'Add Source', accept: '.v,.sv,.vh,.vhd,.vhdl,.ucf,.mem,.hex,.c,.cpp,.h,.hpp,.json' });
  // the menu's Add Source: the same types
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  assert.deepEqual(await types(page), FPGA);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // a VHDL file imported by its [Add Source]: in src/, a design source; Finish with no file picked refused on the page
  assert.equal(await importByTag(page, device, 'extra.vhd', 'entity extra is end extra;\narchitecture a of extra is begin end a;\n'), 'basys2/src/extra.vhd');
  await page.waitConsole(/^Added 1 source file\(s\)\.$/m);
  await clickTag(page, device, 'add');
  await importTab(page);
  await page.dialogButton('Finish');
  await page.waitFor(() => /Select the files to import\./.test(document.querySelector('.dlg-overlay .wiz-main')?.parentElement.innerText || ''), [], { what: 'no file: refused' });
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#hier .row-tag')?.textContent === 'Adicionar', [], { what: 'Portuguese' });
    assert.deepEqual((await tags(page)).map(([, t, ti]) => [t, ti]), [[['Adicionar'], ['Adicionar Fonte…']], [['Adicionar'], ['Adicionar Fonte…']]]);
    // (its tabs; the Import Files tab's)
    await clickTag(page, device, 'add');
    await page.waitDialog('Adicionar Fonte');
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .add-source-tabs .tab')].map((b) => b.textContent)), ['Nova Fonte', 'Importar Ficheiros']);
    await page.click('.dlg-overlay .add-source-tabs [data-tab=import]');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .add-source-import').innerText), /Selecione os ficheiros a copiar para o projeto\.[\s\S]*Ficheiros:/);
    await page.dialogButton('Concluir');
    await page.waitFor(() => /Selecione os ficheiros a importar\./.test(document.querySelector('.dlg-overlay .wiz-main')?.parentElement.innerText || ''), [], { what: 'no file: refused, in Portuguese' });
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
    await clickTag(page, device, 'add');
    await page.waitDialog('Adicionar Fonte');
    const pt = await types(page);
    assert.equal(pt.length, FPGA.length);
    assert.ok(pt.includes('Módulo (HDL)') && !pt.some((t) => /Restri/.test(t)), pt.join());
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await lines(page), []);
});

uiTest('#5873 #6417 #6834 a Circuit project: its project\'s row\'s [Add Source] (no Design row), its drawings and labs only, its drawings\' files', E, async (page) => {
  await makeProject(env, { name: 'TagsCircuit', template: 'traffic-circuit' });
  await page.openProject('TagsCircuit');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row-tags'), [], { what: 'the tags' });
  assert.deepEqual(await tags(page), [['TagsCircuit', ['Add'], ['Add Source…']]]);
  assert.deepEqual(await newSourceOf(page, 'TagsCircuit'), { list: CIRCUIT, at: ['src', false] });
  assert.deepEqual((await importOf(page, 'TagsCircuit')).accept, '.json');
  assert.deepEqual(await lines(page), []);
});

uiTest('#5873 #6417 a System: its FPGA node\'s and its Arduino\'s [Add Source], each its own types and files, in its folder; an Arduino Sketch made', E, async (page) => {
  await makeProject(env, { name: 'TagsSys', template: 'uart-avr' });
  await page.openProject('TagsSys');
  await page.leftTab('design');
  // (the project's row first: its bench's own [Add Source], #7593)
  await page.waitFor(() => document.querySelectorAll('#hier .row-tags').length === 3, [], { what: 'the nodes\' tags' });
  assert.deepEqual(await tags(page), [['TagsSys', ['Add'], ['Add Source…']], ['uno', ['Add'], ['Add Source…']], ['fpga', ['Add'], ['Add Source…']]]);
  assert.deepEqual(await newSourceOf(page, 'uno'), { list: AVR, at: ['uno', false] });
  assert.deepEqual(await newSourceOf(page, 'fpga'), { list: FPGA, at: ['fpga', true] });
  assert.deepEqual((await importOf(page, 'uno')).accept, '.ino,.c,.cc,.cpp,.cxx,.h,.hh,.hpp,.S,.asm,.hex,.json');
  assert.deepEqual((await importOf(page, 'fpga')).accept, '.v,.sv,.vh,.vhd,.vhdl,.ucf,.mem,.hex,.c,.cpp,.h,.hpp,.json');
  // an Arduino Sketch in the Arduino's folder: Next, its name, Next (the summary), Finish
  await clickTag(page, 'uno', 'add');
  await page.waitDialog('Add Source');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .form-grid input[type=text]', 'morse');
  await page.dialogButton('Next >');
  await page.waitFor(() => /Source Type: Arduino Sketch\nSource Name: morse\.ino/.test(document.querySelector('.dlg-overlay pre.code-box')?.textContent || ''), [], { what: 'the summary' });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitConsole(/Created Arduino Sketch/);
  assert.equal(await env.server.api('GET', `/api/projects/TagsSys/file?path=${encodeURIComponent('uno/morse.ino')}`, undefined, { text: true }), '// morse.ino: an Arduino sketch.\n\nvoid setup() {\n}\n\nvoid loop() {\n}\n');
  // a header imported by the Arduino's [Add Source]: in its folder
  assert.equal(await importByTag(page, 'uno', 'pins.h', '#define LED 13\n'), 'uno/pins.h');
  assert.deepEqual(await lines(page), ['Created Arduino Sketch \'uno/morse.ino\'.']);
});

const PIC24 = ['C Source', 'Assembly', 'C Header', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net', 'Boolean Algebra'];
const PIC24_PT = ['Fonte C', 'Código Assembly', 'Cabeçalho C', 'Máquina de Estados Finitos (FSM)', 'Máquina de Estados Algorítmica (ASM)', 'Rede de Petri', 'Álgebra Booleana'];

// a source made by a row's [Add Source]: its type picked by its label, its name, Next (the summary), Finish; the summary's lines
async function makeSource(page, label, type, name) {
  await clickTag(page, label, 'add');
  await page.waitDialog('Add Source');
  await page.eval((t) => [...document.querySelectorAll('.dlg-overlay .src-types .st')].find((r) => [...r.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('') === t).click(), type);
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .form-grid input[type=text]', name);
  await page.dialogButton('Next >');
  const summary = await page.waitFor(() => document.querySelector('.dlg-overlay pre.code-box')?.textContent, [], { what: 'the summary' });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  return summary;
}

uiTest('#6093 #6417 a PIC24 node: [Add Source], its C, assembly, headers and drawings, in its folder; an Assembly a .s in xc16-as\'s syntax, a C Header; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TagsPic', template: 'uart-fpga-pic24' });
  await page.openProject('TagsPic');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelectorAll('#hier .row-tags').length === 3, [], { what: 'the nodes\' tags' });
  assert.deepEqual(await tags(page), [['TagsPic', ['Add'], ['Add Source…']], ['pic', ['Add'], ['Add Source…']], ['fpga', ['Add'], ['Add Source…']]]);   // (the project's first, #7593)
  assert.deepEqual(await newSourceOf(page, 'pic'), { list: PIC24, at: ['pic', false] });
  assert.deepEqual((await importOf(page, 'pic')).accept, '.c,.h,.s,.asm,.hex,.json');
  // an Assembly: pic/blink.s, xc16-as's; a C Header: pic/io.h
  assert.match(await makeSource(page, 'pic', 'Assembly', 'blink'), /Source Type: Assembly\nSource Name: blink\.s/);
  await page.waitConsole(/Created Assembly/);
  const file = (p) => env.server.api('GET', `/api/projects/TagsPic/file?path=${encodeURIComponent(p)}`, undefined, { text: true });
  assert.match(await file('pic/blink.s'), /^; blink\.s: a PIC24 assembly program \(xc16-as\)\.\n    \.include "p24FJ1024GB610\.inc"\n    \.global __reset\n/);
  assert.match(await makeSource(page, 'pic', 'C Header', 'io'), /Source Type: C Header\nSource Name: io\.h/);
  await page.waitConsole(/Created C Header/);
  assert.equal(await file('pic/io.h'), '// io.h: a C header of the program.\n#ifndef IO_H\n#define IO_H\n\n#endif\n');
  assert.deepEqual(await lines(page), ['Created Assembly \'pic/blink.s\'.', 'Created C Header \'pic/io.h\'.']);
  // in Portuguese: New Source's list
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await clickTag(page, 'pic', 'add');
  await page.waitDialog('Adicionar Fonte');
  assert.deepEqual(await types(page), PIC24_PT);
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
});

uiTest('#6093 #6417 a single device project on the Explorer 16/32: its row\'s [Add Source] its PIC24\'s list, a C Source its main.c XC16\'s starter in pic/', E, async (page) => {
  await makeProject(env, { name: 'TagsBoard', template: 'clock-pic24' });
  await page.openProject('TagsBoard');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelectorAll('#hier .row-tags').length === 1, [], { what: 'its row\'s tags' });
  assert.deepEqual(await tags(page), [['pic', ['Add'], ['Add Source…']]]);
  assert.deepEqual(await newSourceOf(page, 'pic'), { list: PIC24, at: ['pic', false] });
  assert.match(await makeSource(page, 'pic', 'C Source', 'main'), /Source Type: C Source\nSource Name: main\.c/);
  await page.waitConsole(/Created C Source/);
  const main = await env.server.api('GET', `/api/projects/TagsBoard/file?path=${encodeURIComponent('pic/main.c')}`, undefined, { text: true });
  assert.match(main, /^\/\/ main\.c: the PIC24's program \(XC16\)\.\n#include <xc\.h>\n\n#pragma config JTAGEN = OFF /);
  // a C file imported by its row's [Add Source]: in pic/
  assert.equal(await importByTag(page, 'pic', 'util.c', 'int twice(int x) { return 2 * x; }\n'), 'pic/util.c');
  assert.deepEqual(await lines(page), ['Created C Source \'pic/main.c\'.']);
});

uiTest('#6096 #6095 #6112 #6417 Add Source\'s Import Files takes the device\'s files: a Zybo Z7\'s XDC only of the constraints files, a Pico\'s CircuitPython files, an ESP32\'s data files', E, async (page) => {
  await makeProject(env, { name: 'TagsZybo', board: 'zybo-z7' });
  await page.openProject('TagsZybo');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row-tags'), [], { what: 'the tags' });
  const [, [device]] = await tags(page);   // (the project's row first, the bench's, #7427)
  assert.equal((await importOf(page, device)).accept, '.v,.sv,.vh,.vhd,.vhdl,.xdc,.mem,.hex,.c,.cpp,.h,.hpp,.json');
  await makeProject(env, { name: 'TagsPico', template: 'blinky-pico' });
  await page.openProject('TagsPico');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row-tags'), [], { what: 'the tags' });
  const [, [pico]] = await tags(page);   // (the project's row first, its bench's [Add Source], #7593)
  assert.equal((await importOf(page, pico)).accept, '.py,.toml,.txt,.csv,.json');
  // (an ESP32's: its MicroPython's file system's data files too, #6112)
  await makeProject(env, { name: 'TagsEsp32', template: 'blinky-esp32' });
  await page.openProject('TagsEsp32');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row-tags'), [], { what: 'the tags' });
  const [, [esp]] = await tags(page);   // (the project's row first, #7593)
  assert.equal((await importOf(page, esp)).accept, '.py,.toml,.txt,.csv,.json');
  assert.deepEqual(await lines(page), []);
});

// a device row's tags' look: [their texts as shown (in capitals), their labels, background, text colour, weight]
const tagLook = (page) => page.eval(() => [...document.querySelectorAll('#hier .row-tag')].map((b) => {
  const c = getComputedStyle(b);
  return [b.innerText, b.textContent, c.backgroundColor, c.color, c.fontWeight];
}));

uiTest('#6155 #6417 a device\'s [Add Source] set apart from the badges: in capitals, the theme\'s text colour their background, its panel\'s their text (light and dark themes); Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TagsLook', template: 'gates-fpga' });
  await page.openProject('TagsLook');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row-tags'), [], { what: 'the tags' });
  const setTheme = (t) => page.eval(async (x) => (await import('/js/silinx.js')).setTheme(x), t);
  // (the theme's --fg and --panel as computed colours, rgb(…))
  const theme = () => page.eval(() => ['--fg', '--panel'].map((v) => { const e = document.createElement('i'); e.style.color = `var(${v})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; }));
  try {
    for (const t of ['light', 'dark']) {
      await setTheme(t);
      const [fg, panel] = await theme();
      assert.notEqual(fg, panel, t);
      assert.deepEqual(await tagLook(page), [['ADD', 'Add', fg, panel, '700'], ['ADD', 'Add', fg, panel, '700']], t);   // (the bench's and the device's, #7427)
      // (a module's badge stays as it was: not filled)
      assert.notEqual(await page.eval(() => getComputedStyle(document.querySelector('#hier .badge')).backgroundColor), fg, t);
    }
  } finally {
    await setTheme('light');
  }
  // in Portuguese: its labels in capitals
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#hier .row-tag')?.textContent === 'Adicionar', [], { what: 'Portuguese' });
    assert.deepEqual((await tagLook(page)).map(([shown, label]) => [shown, label]), [['ADICIONAR', 'Adicionar'], ['ADICIONAR', 'Adicionar']]);   // (the bench's and the device's, #7427)
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await lines(page), []);
});
