// UI (#9329): a drawing's save, a symbol's, an exercise's and I/O Pin Planning's never written over a change made by
// another program that the page was not told of (its events not listened to here, as with the stream broken): the file
// left as it is and "File Changed on Disk" asked, Load from Disk opening the disk's, Keep the Editor's writing the
// editor's; nothing asked for a file nobody else changed, nor for the page's own write. In Portuguese too; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject, readWs, writeWs } from './harness.js';
import { newSymbol, symbolText } from '../../core/symbol-layout.js';
import { newExercise } from '../../core/grade-format.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// (with no link to an HDL file: these projects' drawings are the bench's, which has none, and the page drops the link once
// the file is read, #8219: a write of its own)
const sample = (p) => { const m = JSON.parse(fs.readFileSync(new URL(`../../examples/${p}`, import.meta.url), 'utf8')); delete m.generatedFile; return `${JSON.stringify(m, null, 2)}\n`; };
const PORTS = [{ name: 'sw', dir: 'in', width: 1 }, { name: 'led', dir: 'out', width: 1 }];
const TOP = 'module top(input sw, output led);\n  assign led = sw;\nendmodule\n';
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text);
const asked = (page) => page.eval(() => !!document.querySelector('.disk-change-dlg'));
const untold = (page) => page.eval(async () => (await import('/js/project-watch.js')).stopWatching());

// the open document of `id` marked changed by the user (its autosave does the rest); marked for the test
const change = (page, id) => page.eval(async (i) => {
  const d = window.SilinxApp.findDoc(i);
  d.__seen = true;
  (await import('/js/app.js')).setDirty(d, true, { user: true });
}, id);
const saved = (page, id) => page.waitFor((i) => { const d = window.SilinxApp.findDoc(i); return !!d && !d.dirty && !d._saving && !d._diskHeld; }, [id], { what: `${id} saved` });

// `path` open as the document `id`; `theirs`: another program's version
async function neverOver(page, project, path, id, theirs, { again = true } = {}) {
  // nobody else's change: written, twice, nothing asked
  for (let k = 0; k < 2; k++) { await change(page, id); await saved(page, id); }
  assert.equal(await asked(page), false, `${path}: nothing asked`);
  // another program's: asked, not written over; Load from Disk
  await writeWs(env, project, path, theirs);
  await change(page, id);
  assert.equal(await page.waitDialog('File Changed on Disk'), 'File Changed on Disk', path);
  assert.match(await page.eval(() => document.querySelector('.disk-change-dlg code').textContent), new RegExp(path.split('/').pop().replace(/\./g, '\\.')));
  assert.equal(await readWs(env, project, path), theirs, `${path}: not written over`);
  await page.dialogButton('Load from Disk');
  await page.waitNoDialog();
  // (a drawing opened again from its file: another document)
  await page.waitFor((i, r) => { const d = window.SilinxApp.findDoc(i); return !!d && !d.dirty && !d._diskHeld && (!r || !d.__seen); }, [id, again], { what: `${path} shown from the disk` });
  assert.equal(await readWs(env, project, path), theirs, `${path}: the disk's left as it is`);
  // again: Keep the Editor's (the change first, its save held until the other program has written: a drawing just opened again is
  // looked at once more on the disk, #10113, and with no change of its own is shown the newer text, nothing to ask, #11497)
  await page.eval((i) => { const d = window.SilinxApp.findDoc(i); d._diskHeld = (d._diskHeld || 0) + 1; }, id);
  await change(page, id);
  await writeWs(env, project, path, `${theirs}\n`);
  await page.eval((i) => { window.SilinxApp.findDoc(i)._diskHeld--; }, id);
  await change(page, id);
  await page.waitDialog('File Changed on Disk');
  assert.equal(await readWs(env, project, path), `${theirs}\n`, path);
  await page.dialogButton('Keep the Editor\'s');
  await page.waitNoDialog();
  await saved(page, id);
  assert.notEqual(await readWs(env, project, path), `${theirs}\n`, `${path}: the editor's written`);
  await change(page, id);
  await saved(page, id);
  assert.equal(await asked(page), false, `${path}: asked once`);
}

const DRAWINGS = [
  ['src/a.asm.json', 'asm', () => sample('lock-circuit/src/timer.asm.json')],
  ['src/b.fsm.json', 'fsm', () => sample('lock-circuit/src/lock.fsm.json')],
  ['src/c.pn.json', 'pn', () => sample('lock-circuit/src/alarm.pn.json')],
  ['src/d.bool.json', 'tt', () => sample('lock-circuit/src/digit_ok.bool.json')],
  ['src/e.sch.json', 'sch', () => sample('gates-fpga/src/gates.sch.json')],
  ['src/f.regs.json', 'regs', () => sample('regs-avr/fpga/pwm_regs.regs.json')],
  ['src/g.circ.json', 'circ', () => `${JSON.stringify(newCircuit('g'), null, 2)}\n`],
  ['src/top.sym.json', 'sym', () => symbolText(newSymbol({ name: 'top', ports: PORTS }))],
  ['src/h.exercise.json', 'exercise', () => `${JSON.stringify(newExercise({ top: 'top', ports: PORTS }), null, 2)}\n`],
];
for (const [path, kind, text] of DRAWINGS) {
  uiTest(`#9329 ${path.replace(/^.*?\./, '.')}: a change made outside and not told is asked about, never written over`, E, async (page) => {
    const project = `Saves_${kind}`;
    await makeProject(env, { name: project, start: 'circuit', files: { [path]: text() } });
    await page.openProject(project);
    await untold(page);
    await page.eval((p) => window.SilinxApp.openFile(p), path);
    const id = `${kind}:${path}`;
    await page.waitFor((i) => !!window.SilinxApp.findDoc(i)?.save, [id], { what: 'its editor' });
    await neverOver(page, project, path, id, `${JSON.stringify(JSON.parse(text()), null, 3)}\n`);
    assert.deepEqual(warnings(page), []);
  });
}

// (#11497: the look at the disk that follows a drawing's opening again, held here until the other program has written once more)
for (const edited of [false, true]) {
  uiTest(`#11497 a drawing opened again from the disk and written once more by another program before it is looked at: ${edited ? 'changed here meanwhile, asked about, not written over' : 'not changed here, the newer one shown, nothing asked'}`, E, async (page) => {
    const project = `SavesAgain_${edited ? 'edited' : 'clean'}`, path = 'src/c.pn.json', id = `pn:${path}`;
    const model = JSON.parse(sample('lock-circuit/src/alarm.pn.json')), text = (n, k) => `${JSON.stringify({ ...model, name: `alarm${n}` }, null, k)}\n`;
    await makeProject(env, { name: project, start: 'circuit', files: { [path]: text(0, 2) } });
    await page.openProject(project);
    await untold(page);
    await page.eval((p) => window.SilinxApp.openFile(p), path);
    await page.waitFor((i) => !!window.SilinxApp.findDoc(i)?.save, [id], { what: 'its editor' });
    await writeWs(env, project, path, text(1, 3));
    await change(page, id);
    await page.waitDialog('File Changed on Disk');
    // (from the new document on, each read of the file waits)
    await page.eval((p, i) => {
      const real = window.fetch, go = new Promise((r) => { window.__go = r; });
      window.__held = 0;
      window.fetch = async (url, o) => {
        const d = window.SilinxApp.findDoc(i);
        if (String(url).includes(`/file?path=${encodeURIComponent(p)}`) && (o?.method ?? 'GET') === 'GET' && d && !d.__seen) { window.__held++; await go; }
        return real(url, o);
      };
    }, path, id);
    await page.dialogButton('Load from Disk');
    await page.waitNoDialog();
    await page.waitFor(() => window.__held > 0, [], { what: 'the look after the opening' });
    await writeWs(env, project, path, text(2, 3));
    if (edited) await change(page, id);
    await page.eval((i) => { window.SilinxApp.findDoc(i).__first = true; window.__go(); }, id);
    if (edited) {
      await page.waitDialog('File Changed on Disk');
      assert.equal(await readWs(env, project, path), text(2, 3), 'not written over');
      await page.dialogButton('Load from Disk');
      await page.waitNoDialog();
    }
    // another document, of the newer text
    await page.waitFor((i, n) => { const d = window.SilinxApp.findDoc(i); return !!d?.save && !d.__first && d.petriEditor.getModel().name === n; }, [id, 'alarm2'], { what: 'the newer one shown' });
    assert.equal(await readWs(env, project, path), text(2, 3), 'the disk\'s left as it is');
    // a change from here on is a change of that one: saved, nothing asked, the other program's kept in it
    await change(page, id);
    await saved(page, id);
    assert.equal(await asked(page), false);
    assert.equal(JSON.parse(await readWs(env, project, path)).name, 'alarm2');
    assert.deepEqual(warnings(page), []);
  });
}

uiTest('#9329 I/O Pin Planning: a constraints file changed outside and not told is asked about, never written over; in Portuguese', E, async (page) => {
  const F = 'basys2/constraints/top.ucf', UCF = 'NET "led" LOC = "M5" ;\nNET "sw" LOC = "P11" ;\n';
  await makeProject(env, { name: 'SavesPins', top: 'top', board: 'basys2', constraints: F, files: { 'basys2/src/top.v': TOP, [F]: UCF } });
  await page.openProject('SavesPins');
  await untold(page);
  await page.eval(async () => (await import('/js/impl-views.js')).openPinPlanner());
  await page.waitFor(() => !!window.SilinxApp.findDoc('pins')?.save && document.querySelectorAll('.pp-table tr').length > 1, [], { what: 'I/O Pin Planning' });
  await neverOver(page, 'SavesPins', F, 'pins', `${UCF}# theirs\n`, { again: false });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await writeWs(env, 'SavesPins', F, `${UCF}# theirs 2\n`);
    await change(page, 'pins');
    assert.equal(await page.waitDialog('Ficheiro Alterado no Disco'), 'Ficheiro Alterado no Disco');
    assert.equal(await readWs(env, 'SavesPins', F), `${UCF}# theirs 2\n`);
    await page.dialogButton('Carregar do Disco');
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await saved(page, 'pins');
  assert.equal(await readWs(env, 'SavesPins', F), `${UCF}# theirs 2\n`);
  assert.deepEqual(warnings(page), []);
});
