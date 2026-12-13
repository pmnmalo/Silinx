// UI (#7575, the last part of #7429): the bench's row in the Design pane's one tree. Its virtual chips, each `label :
// module` tagged Virtual (a Library module's Library too), then its own modules (the root's src/, #7427) that no chip
// uses; no target language's badge (#7516); none of them under a device, in a single device project and in a multi-device
// one. In Portuguese. No console error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
// a module's row of the tree (its first) dragged and dropped onto the tree's row `sel`
const drop = (page, name, sel) => page.eval((n, s) => {
  const dt = new DataTransfer(), row = document.querySelector(`#hier .row[data-module="${n}"]`), to = document.querySelector(s);
  row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}, name, sel);
// the tree's rows: each one's depth, label, its badges' and tags' texts
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => {
  let d = 0;
  for (let li = r.parentElement.parentElement.closest('li'); li; li = li.parentElement.closest('li')) d++;
  return `${'  '.repeat(d)}${r.querySelector('.lbl').textContent} [${[...r.querySelectorAll('.badge, .row-tag')].map((t) => t.textContent).join(', ')}]`;
}));
const V = 'module helper(input a, output y);\n  assign y = a;\nendmodule\n';

uiTest('#7575 the bench\'s row: its virtual chips tagged Virtual, its own modules no chip uses, none under the device; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'BenchRows', template: 'gates-fpga', files: { 'src/helper.v': V, 'lib/shared.v': V.replace('helper', 'shared') } });
  await page.openProject('BenchRows');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-module="helper"]'), [], { what: 'the bench\'s module', timeout: 30000 });
  // (helper the bench's: under its row, after the device's, its Verilog alone, no VHDL-2008 of the device's; the top's
  // constraints its [I/O Pins] tag, no row of their own, #8302)
  assert.deepEqual(await rows(page), ['BenchRows [Circuit, Add]', '  Basys2 [VHDL-2008, Add]', '    gates [Schematic, VHDL-2008, I/O Pins]', '  helper [Verilog]', '  Library [Add]', '    shared [Verilog, Library]']);
  await drop(page, 'helper', '#hier .row[data-key="project"]');
  await page.waitConsole(/^helper: its virtual chip U1 placed on the bench$/m);
  // (a Library module's: its chip at once too, no menu, #7801; its file left in lib/)
  await drop(page, 'shared', '#hier .row[data-key="project"]');
  await page.waitConsole(/^shared: its virtual chip U2 placed on the bench$/m);
  assert.equal(await page.eval(() => document.querySelector('body > .menu-popup')), null);
  assert.deepEqual(await page.eval(() => (window.Silinx.fileTree || []).filter((f) => /\/(shared|helper)\.v$/.test(f)).sort()), ['lib/shared.v', 'src/helper.v']);
  // (the warnings: the fixture's module named shared, a reserved word of VHDL; none of the drops)
  assert.deepEqual([...new Set((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)))],
    ['WARNING:Silinx - "lib/shared.v" Line 1: The module name \'shared\' is a reserved word of VHDL: rename it (Rename in the Design pane), or its HDL may not compile.']);
  // (its chips, each its row; helper used by one, no row of its own then)
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:chip:U2"]') && !document.querySelector('#hier .row[data-key="m:bench:helper"]'), [], { what: 'the chips\' rows' });
  assert.deepEqual(await rows(page), ['BenchRows [Circuit, Add]', '  Basys2 [VHDL-2008, Add]', '    gates [Schematic, VHDL-2008, I/O Pins]', '  U1 : helper [Verilog, Virtual]', '  U2 : shared [Verilog, Library, Virtual]', '  Library [Add]', '    shared [Verilog, Library]']);
  assert.equal(await page.eval(() => document.querySelector('#hier .row[data-key="m:chip:U1"] .row-tag').title), 'A virtual chip of the bench: its module simulated on the bench, no device\'s');
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('#hier .row[data-key="library"] .lbl')?.textContent === 'Biblioteca', [], { what: 'Biblioteca' });
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row[data-key="m:chip:U2"] .row-tag')].map((t) => [t.textContent, t.title])),
      [['Biblioteca', 'Um módulo da Biblioteca (lib/): um só ficheiro, partilhado pelos dispositivos e pela bancada que o listam'], ['Virtual', 'Um chip virtual da bancada: o seu módulo simulado na bancada, de nenhum dispositivo']]);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#7575 a multi-device project: the bench\'s own module under the bench\'s row once, after the devices\'', () => env, async (page) => {
  await makeProject(env, { name: 'BenchSys', template: 'uart-avr', files: { 'src/helper.v': V } });
  await page.openProject('BenchSys');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-module="helper"]') && document.querySelector('#hier .row[data-key$=":fpga"]'), [], { what: 'the bench\'s module', timeout: 30000 });
  const r = await rows(page);
  assert.deepEqual(r.filter((x) => /helper/.test(x)), ['  helper [Verilog]']);
  assert.equal(r.at(-1), '  helper [Verilog]', r.join('\n'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
