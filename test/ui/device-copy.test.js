// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#11299): a board copied and pasted on the bench: a device of its own, its folder with its own copies of the original's files,
// said in the console, in Portuguese; one Undo takes them away; one cut and pasted is that device again.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const dir = (p) => `${env.server.workspace}/${p}`;
const parts = (p) => JSON.parse(fs.readFileSync(`${dir(p)}/bench.circ.json`, 'utf8')).parts;
const filesIn = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => !f.isDirectory()).map((f) => f.name) : []);
const select = (page, id) => page.eval((id) => window.Silinx.active.circuitEditor.select({ kind: 'part', id }), id);

uiTest('#11299 a board pasted on the bench has its own files; one Undo; cut and pasted: the same device; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CopyBoard', template: 'gates-fpga' });
  const [board] = parts('CopyBoard').filter((p) => /^fpga-/.test(p.type)), was = board.label, to = `${was}_2`;
  const ucf = fs.readFileSync(`${dir('CopyBoard')}/${board.constraints}`, 'utf8');
  await page.openProject('CopyBoard');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await select(page, board.id);
    await page.eval(() => window.Silinx.active.circuitEditor.copy());
    // (one request, the files and the bench, #11716)
    await page.eval(() => { const real = window.fetch; window.__sent = 0; window.fetch = (u, o) => { if (/\/change$/.test(String(u))) window.__sent++; return real(u, o); }; });
    await page.eval(() => window.Silinx.active.circuitEditor.paste());
    await page.waitConsole(new RegExp(`^Colar: ${to}: uma cópia de ${was}, com os seus próprios ficheiros: .+\\.$`, 'm'));
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.equal(await page.eval(() => window.__sent), 1);
  const copy = parts('CopyBoard').find((p) => p.label === to);
  assert.equal(copy.constraints, board.constraints.replace(was, to));
  assert.equal(fs.readFileSync(`${dir('CopyBoard')}/${copy.constraints}`, 'utf8'), ucf);
  await page.waitFor((to) => window.Silinx.active?.circuitEditor?.getModel().parts.some((p) => p.label === to), [to], { what: 'the copy on the open bench' });
  await page.menu('Edit', `Undo Paste ${to}`);
  await page.waitConsole(new RegExp(`^Undo: Paste ${to}\\.$`, 'm'));
  assert.deepEqual([parts('CopyBoard').length, fs.existsSync(`${dir('CopyBoard')}/${copy.constraints}`)], [parts('CopyBoard').filter((p) => p.label !== to).length, false]);
  // (Redo: the same files again, #11716; then taken away again)
  await page.menu('Edit', `Redo Paste ${to}`);
  await page.waitConsole(new RegExp(`^Redo: Paste ${to}\\.$`, 'm'));
  assert.equal(fs.readFileSync(`${dir('CopyBoard')}/${copy.constraints}`, 'utf8'), ucf);
  assert.ok(parts('CopyBoard').some((p) => p.label === to));
  await page.menu('Edit', `Undo Paste ${to}`);
  await page.waitFor((to) => window.SilinxApp.history.settled() && !window.Silinx.active?.circuitEditor?.getModel().parts.some((p) => p.label === to), [to], { what: 'the copy undone again' });
  // (cut, then pasted: that device again, its settings and its files as they were)
  await select(page, board.id);
  await page.eval(() => window.Silinx.active.circuitEditor.cut());
  await page.waitFor((was) => !window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.label === was), [was], { what: 'the board cut' });
  await page.eval(() => window.Silinx.active.circuitEditor.paste());
  const again = await page.waitFor((was) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === was), [was], { what: 'the board again' });
  assert.deepEqual([again.constraints, again.module], [board.constraints, board.module]);
  assert.deepEqual(filesIn(`${dir('CopyBoard')}/${to}`), []);   // (no copy of its files; the undone one's folder may stay, empty)
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l)), []);
});
