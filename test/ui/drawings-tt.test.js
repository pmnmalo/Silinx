// UI: the truth tables' module (#405: web/js/drawings-tt.js out of web/js/drawings.js): a new table opened in its editor,
// its VHDL module made with it and following it (the HDL simulates to the table), the HDL read-only (#1176: no edit
// of it reaches the file nor the table), and the table's schematic (a view generated from it, no errors in its netlist), with the console's
// lines. The table editor itself, its K-map and its forms: test/ui/truthtable.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { truthTableFromModule } from '../../core/logic.js';
import { netlist } from '../../core/schdoc.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const T = '.doc:not([hidden]) .tt-editor';
const fileText = (page, p) => page.eval(async (f) => (await fetch(`/api/projects/TtMod/file?path=${encodeURIComponent(f)}`)).text(), p);
const cells = (page) => page.eval((t) => [...document.querySelectorAll(`${t} .tt-cell[data-out=f]`)].map((c) => c.textContent).join(''), T);

uiTest('Truth tables\' module: a new table, its HDL following it, read-only (#1176), its schematic', E, async (page) => {
  await makeProject(env, { name: 'TtMod', files: {} });
  await page.openProject('TtMod');
  await page.menu('Tools', 'Boolean Algebra / Karnaugh Map…');
  await page.waitDialog('Add Source');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'maj3');
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.active?.id === 'tt:xc3s250e/src/maj3.bool.json' && document.querySelector('.doc:not([hidden]) .tt-editor'), [], { what: 'truth table editor' });
  for (const r of [3, 5, 6, 7]) await page.click(`${T} .tt-cell[data-out=f][data-row="${r}"]`);
  assert.equal(await cells(page), '00010111');

  // the table -> its VHDL module, linked
  await page.waitFor(() => window.Silinx.hdlToSch?.['xc3s250e/src/maj3.vhd'] === 'xc3s250e/src/maj3.bool.json', [], { what: 'linked HDL' });
  await page.waitFor(async () => /f = Σm\(3, 5, 6, 7\)/.test(await (await fetch('/api/projects/TtMod/file?path=xc3s250e%2Fsrc%2Fmaj3.vhd')).text()), [], { what: 'the HDL follows the table', timeout: 15000 });
  assert.equal(truthTableFromModule([{ path: 'maj3.vhd', text: await readWs(env, 'TtMod', 'xc3s250e/src/maj3.vhd') }], 'maj3').table.f, '00010111');
  assert.equal(JSON.parse(await fileText(page, 'xc3s250e/src/maj3.bool.json')).generatedFile, 'xc3s250e/src/maj3.vhd');
  const lines = (await page.consoleText()).split('\n');
  assert.deepEqual(lines.slice(lines.findIndex((l) => /^Project ".*" opened/.test(l)) + 1), [
    'xc3s250e/src/maj3.vhd generated from xc3s250e/src/maj3.bool.json (every source has its HDL)',
    "Created Boolean Algebra 'xc3s250e/src/maj3.bool.json'.",
  ]);

  // the HDL is read-only (#1176): typed text, a paste or a template change nothing, a save writes nothing; the table
  // stays as it is
  const hdl = await fileText(page, 'xc3s250e/src/maj3.vhd');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/maj3.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:xc3s250e/src/maj3.vhd' && window.Silinx.active.editor, [], { what: 'HDL editor' });
  assert.equal(await page.eval(() => window.Silinx.active.editor.readOnly()), true);
  await page.click('.doc:not([hidden]) .cm-content');
  await page.type('-- typed');
  await page.eval(() => { const ed = window.Silinx.active.editor; ed.replaceSelection('pasted'); ed.insertText('template'); ed.exec('toggleComment'); });
  await page.key('Tab');
  assert.equal(await page.eval(() => window.Silinx.active.editor.getValue()), hdl);
  assert.equal(await page.eval(() => !!window.Silinx.active.dirty), false);
  // (its text replaced by a program, as a generation does, then saved: the file is not written from the editor)
  await page.eval(async () => { const d = window.Silinx.active; d.editor.setValue('-- not the table'); await d.save(); });
  assert.equal(await page.eval(() => !!window.Silinx.active.dirty), false);
  assert.equal(await fileText(page, 'xc3s250e/src/maj3.vhd'), hdl);
  assert.equal(JSON.parse(await fileText(page, 'xc3s250e/src/maj3.bool.json')).table.f, '00010111');

  // its schematic: a view generated from the table
  await page.eval(() => window.SilinxApp.openTtSchematic('xc3s250e/src/maj3.bool.json'));
  await page.waitFor(() => window.Silinx.active?.id === 'ttsch:xc3s250e/src/maj3.bool.json' && window.Silinx.active.viewer, [], { what: 'schematic opened' });
  assert.match(await page.eval(() => document.querySelector('.doc:not([hidden]) .se-banner').textContent), /^Read-only, generated from maj3\.bool\.json$/);   // (at the end of its toolbar, #1193)
  const sch = await page.eval(() => window.Silinx.active.viewer.getDoc());
  assert.deepEqual(netlist(sch).diagnostics, []);
  assert.ok(sch.symbols.length > 0);
});
