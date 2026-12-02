// UI: the bench decides what the project is (#6906's phase 1, core/bench-shape.js, web/js/bench-shape-ui.js): a board
// placed on a circuit's bench makes the project its single device, the console saying so; a device taken off asks first,
// No putting it back (the editor's Undo), Yes deleting its sources (to the trash) and making it a circuit; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const problems = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l));
async function openBench(page, name) {
  await page.openProject(name);
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-key="project"]'), [], { what: 'the project\'s row' });
  await page.eval(() => document.querySelector('#hier .row[data-key="project"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'bench/bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench opened' });
}
const types = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type));
const files = async (name) => (await env.server.api('GET', `/api/projects/${name}`)).fileTree;

uiTest('#6906 a board placed on a circuit\'s bench: the project its single device, its board the board placed, the console says it', E, async (page) => {
  await makeProject(env, { name: 'ShapeC', kind: 'design' });
  await openBench(page, 'ShapeC');
  assert.deepEqual(await types(page), ['breadboard-half', 'supply']);
  await page.eval(async () => {
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.setModel({ ...m, parts: [...m.parts, { id: 'F1', type: 'fpga-basys2', x: 0, y: 40, label: 'fpga' }] });
    const app = await import('/js/app.js');
    app.setDirty(d, true);
    setTimeout(() => app.flushDoc(d));   // (its save goes on after: the project opened again)
  });
  await page.waitFor(() => window.Silinx.project?.board === 'basys2', [], { what: 'the project its board' });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === 'ShapeC: a single device now.'), [], { what: 'the console\'s line' });
  const l = await lines(page), at = l.indexOf('ShapeC: a single device now.');
  assert.deepEqual(l.slice(at, at + 3), ['ShapeC: a single device now.', 'its board basys2', 'its constraints file constraints/top.ucf, to be written']);
  assert.deepEqual(await problems(page), []);
});

uiTest('#6906 a device taken off the bench asks first: Keep It puts it back; Delete deletes its sources (to the trash), the project a circuit', E, async (page) => {
  await makeProject(env, { name: 'ShapeB', template: 'blinky-fpga' });
  await openBench(page, 'ShapeB');
  const del = async () => {
    await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'F1' }));
    await page.click(`${ED} svg`);
    await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'F1' }));
    await page.key('Delete');
    await page.eval(async () => { const app = await import('/js/app.js'), d = window.Silinx.active; setTimeout(() => app.flushDoc(d)); });
  };
  await del();
  await page.waitDialog('Take Device Off the Bench');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay').textContent), /Take fpga off the bench\?[\s\S]*src\/top\.vhd[\s\S]*constraints\/top\.ucf/);
  await page.dialogButton('Keep It');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.getModel().parts.some((p) => p.id === 'F1'), [], { what: 'the board put back' });
  assert.equal(await page.eval(() => window.Silinx.project.board), 'basys2');
  assert.ok((await files('ShapeB')).includes('src/top.vhd'));
  await del();
  await page.waitDialog('Take Device Off the Bench');
  await page.dialogButton('Delete');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.profile === 'logic', [], { what: 'the project a circuit' });
  const f = await files('ShapeB');
  assert.ok(!f.includes('src/top.vhd') && !f.includes('constraints/top.ucf') && f.includes('src/speed_ctrl.asm.json'), f.join(', '));
  await page.waitFor((l) => [...document.querySelectorAll('#console-log .ln')].some((x) => x.textContent === l), ['ShapeB: a circuit (no device on its bench) now, fpga taken off its bench with its sources.'], { what: 'the console\'s line' });
  assert.deepEqual((await problems(page)).filter((x) => !/^WARNING: lost: /.test(x)), []);
  // (in Portuguese: the dialog's)
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const t = await page.eval(async () => (await import('/js/i18n.js')).t('Take Device Off the Bench'));
    assert.equal(t, 'Retirar Dispositivo da Bancada');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});
