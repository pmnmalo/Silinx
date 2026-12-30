// UI (#7570, the maintainer's decision): a device deleted from the bench. With sources (uart-avr's fpga): its row's Delete asks,
// naming them (they leave the project, its folder stays in the Files view, to be added back); Cancel does nothing; Delete:
// its part off the bench, its sources out of silinx.json, its folder kept, the console's line; one Undo puts it all back, its
// top too. With none (its Arduino: its program no HDL source): no question. The Circuit editor's part menu: Properties…
// and Delete. Placed again: its sources back, its top found. In Portuguese: the question. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'DevDelete';
const SRC = ['fpga/debounce.vhd', 'fpga/sevenseg.vhd', 'fpga/uart.vhd', 'fpga/uart_rx.vhd', 'fpga/uart_tx.vhd'];
const disk = (f) => path.join(env.server.workspace, NAME, f);
const listed = () => JSON.parse(fs.readFileSync(disk('silinx.json'), 'utf8')).files.map((f) => f.path).sort();
const part = (label) => JSON.parse(fs.readFileSync(disk('bench.circ.json'), 'utf8')).parts.find((p) => p.label === label) ?? null;
const cables = () => (JSON.parse(fs.readFileSync(disk('bench.circ.json'), 'utf8')).cables ?? []).map((c) => c.id);
const until = async (f, what) => { for (let t0 = Date.now(); Date.now() - t0 < 15000; await new Promise((r) => setTimeout(r, 100))) if (f()) return; assert.fail(`timed out waiting for ${what}`); };
const LINE = `Delete: fpga: its sources ${SRC.join(', ')} leave the project; its folder fpga/ stays on the disk and in the Files view (Add to Project, or a device named fpga placed again, brings them back).`;
async function rowDelete(page, row, item = 'Delete') {
  await page.leftTab('design');
  await page.treeRow('#hier', row, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
}
const question = (page) => page.eval(() => document.querySelector('.dlg-overlay .msg-text')?.textContent ?? null);

uiTest('#7570 a device deleted from the bench: asked when it has sources, its folder kept, one Undo; none: no question; placed again; Portuguese', E, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-avr' });
  await page.openProject(NAME);
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uart'), [], { what: 'its rows' });
  assert.deepEqual(listed(), SRC);
  // with sources: asked, naming them; Cancel: nothing done
  await rowDelete(page, 'fpga');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the question' });
  assert.equal(await question(page), `fpga: its sources ${SRC.join(', ')} leave the project; its folder fpga/ stays on the disk and in the Files view (Add to Project, or a device named fpga placed again, brings them back)\nfpga: its cables deleted with it: serial.\n\nDelete fpga? One Undo brings it back.`);
  await page.click('.dlg-overlay button', { text: 'Cancel' });
  assert.deepEqual([listed(), part('fpga')?.module], [SRC, 'uart']);
  // Delete: its part off the bench, its sources out, its folder kept, said
  await page.eval(() => { const real = window.fetch; window.__sent = 0; window.fetch = (u, o) => { if (/\/change$/.test(String(u))) window.__sent++; return real(u, o); }; });
  await rowDelete(page, 'fpga');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the question again' });
  await page.click('.dlg-overlay button', { text: 'Delete' });
  await page.waitConsole(new RegExp(`^${LINE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
  await until(() => !part('fpga') && !listed().length, 'deleted');
  // (its cable with it, said, #11685)
  await page.waitConsole(/^Delete: fpga: its cables deleted with it: serial\.$/m);
  assert.deepEqual(cables(), []);
  assert.ok(fs.existsSync(disk('fpga/uart.vhd')), 'its folder kept');
  assert.equal(await page.eval(() => window.__sent), 1, 'one request (#11717)');
  await page.waitFor(() => ![...document.querySelectorAll('#hier .row .lbl')].some((l) => ['fpga', 'uart'].includes(l.textContent.trim())), [], { what: 'its rows gone' });
  // one Undo: the device, its sources and its top back
  await page.menu('Edit', 'Undo Delete fpga');
  await until(() => part('fpga')?.module === 'uart' && listed().length === SRC.length, 'undone');
  assert.deepEqual(cables(), ['serial']);
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uart'), [], { what: 'its rows back' });
  // (Redo, then Undo: the same again, #11717)
  await page.menu('Edit', 'Redo Delete fpga');
  await until(() => !part('fpga') && !listed().length, 'deleted again');
  await page.menu('Edit', 'Undo Delete fpga');
  await until(() => part('fpga')?.module === 'uart' && listed().length === SRC.length, 'undone again');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uart'), [], { what: 'its rows back again' });
  // none (the Arduino: its program, no HDL source): no question
  await rowDelete(page, 'uno');
  await until(() => !part('uno'), 'the Arduino deleted');
  assert.equal(await page.dialogCount(), 0, 'no question');
  assert.deepEqual(listed(), SRC);
  await page.menu('Edit', 'Undo Delete uno');
  await until(() => !!part('uno'), 'the Arduino back');
  // the Circuit editor's part menu: Properties…, Change… (#7604) and Delete
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .circuit-editor [data-kind=part][data-id=F1]'), [], { what: 'the bench' });
  // (its centre once the editor is laid out: the same twice, the part there, #7959: on a slow CPU the part moved after it
  // appeared, the editor drawn again, the click landing beside it)
  const centre = () => page.eval(() => { const e = document.querySelector('.doc:not([hidden]) .circuit-editor [data-kind=part][data-id=F1]'); if (!e) return { on: null }; const r = e.getBoundingClientRect(); const c = { x: r.x + r.width / 2, y: r.y + r.height / 2 }; return { ...c, on: document.elementFromPoint(c.x, c.y)?.closest('[data-kind=part]')?.getAttribute('data-id') ?? null }; });
  let at = await centre();
  for (const t0 = Date.now(); ; ) {
    await new Promise((r) => setTimeout(r, 250));
    const now = await centre();
    if (now.on === 'F1' && now.x === at.x && now.y === at.y) break;
    if (Date.now() - t0 > 15000) assert.fail(`timed out waiting for the bench laid out (${JSON.stringify(now)})`);
    at = now;
  }
  await page.click(at, { button: 'right' });
  await page.waitForSelector('body > .menu-popup');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi .lbl')].map((m) => m.textContent.trim())), ['Part Info…', 'Properties…', 'Change…', 'Identify…', 'Rotate', 'Rotate Left', 'Delete']);   // (an FPGA's Change…, #7604)
  await page.click('body > .menu-popup .mi', { text: 'Delete' });
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the part menu\'s question' });
  await page.click('.dlg-overlay button', { text: 'Delete' });
  await until(() => !part('fpga') && !listed().length, 'deleted from its part\'s menu');
  // placed again (its default label fpga, its folder's): its sources back, its top found
  await page.waitFor(() => { const d = window.SilinxApp.findDoc('circ:bench.circ.json'); return !d?.dirty && d?.circuitEditor && !d.circuitEditor.getModel().parts.some((p) => p.id === 'F1'); }, [], { what: 'the bench shown as written' });
  await page.eval(async () => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: [...m.parts, { id: 'F1', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga' }] }, { mine: true });
    await (await import('/js/app.js')).flushDoc(d);
  });
  await until(() => listed().length === SRC.length && part('fpga')?.module === 'uart', 'its sources and its top back');
  await page.waitConsole(/^fpga: its folder's sources .+ back in the project, uart its top module\.$/m);
  // in Portuguese: the question
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await rowDelete(page, 'fpga', 'Apagar');
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'a pergunta' });
    assert.match(await question(page), /^fpga: as suas fontes fpga\/debounce\.vhd, .+ saem do projeto; a sua pasta fpga\/ fica no disco e na vista Ficheiros .+\n\nApagar fpga\? Um Anular trá-lo de volta\.$/);
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .dlg-title span')?.textContent ?? null), 'Apagar Dispositivo');
    await page.click('.dlg-overlay button', { text: 'Cancelar' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

uiTest('#11685 a bench saved with a cable of a device it has not: opened as it is, Check Bench names it; the Properties list it, their Delete takes it off; Portuguese', E, async (page) => {
  const name = 'StrayCable', file = path.join(env.server.workspace, name, 'bench.circ.json');
  await makeProject(env, { name, template: 'uart-avr' });
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...m, parts: m.parts.filter((p) => p.label !== 'fpga') }, null, 2));
  const kept = () => (JSON.parse(fs.readFileSync(file, 'utf8')).cables ?? []).map((c) => c.id), stray = () => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .circ-stray-cable span')].map((x) => x.textContent));
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitForSelector('.doc:not([hidden]) .circ-stray-cable');
  assert.deepEqual([kept(), await stray()], [['serial'], ["Cable serial: no device 'fpga' on the bench"]]);
  await page.eval(() => import('/js/bench-open.js').then((b) => b.checkBench('bench.circ.json')));
  await page.waitConsole(/^ERROR:.* its cable serial: no device 'fpga' on the bench$/m);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => /^Cabo serial: /.test(document.querySelector('.doc:not([hidden]) .circ-stray-cable span')?.textContent ?? ''), [], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await page.click('.doc:not([hidden]) .circ-stray-cable button');
  await page.waitFor(() => !document.querySelector('.doc:not([hidden]) .circ-stray-cable'), [], { what: 'off the list' });
  await page.eval(() => window.SilinxApp.saveAll());
  await until(() => !kept().length, 'saved without it');
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

uiTest('#11685 a device cut: its cable gone with it, said; pasted, that device again with its cable; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CutCable', template: 'uart-avr' });
  await page.openProject('CutCable');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  const now = () => page.eval(() => { const m = window.Silinx.active.circuitEditor.getModel(); return [m.parts.some((p) => p.label === 'fpga'), m.cables ?? []]; });
  const [, cables] = await now();
  assert.deepEqual(cables.map((c) => c.id), ['serial']);
  await page.eval(() => { const ed = window.Silinx.active.circuitEditor; ed.select({ kind: 'part', id: ed.getModel().parts.find((p) => p.label === 'fpga').id }); ed.cut(); });
  await page.waitConsole(/fpga: its cables deleted with it: serial$/m);
  assert.deepEqual(await now(), [false, []]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.eval(() => window.Silinx.active.circuitEditor.paste());
    await page.waitConsole(/Colar: os seus cabos repostos com ele: serial$/m);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await now(), [true, cables]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)\b/.test(l)), []);
});

uiTest('#11717 a device alone on its bench deleted: the project has no constraints file, top nor test bench; one Undo puts the three back; Redo', E, async (page) => {
  const N = 'LoneDelete';
  await makeProject(env, { name: N, template: 'traffic-fpga' });
  // (its settings as the project is read, its bench's part's; its sources)
  const now = async () => { const pj = await env.server.api('GET', `/api/projects/${N}`); return { constraints: pj.constraints || null, top: pj.top || '', simTop: pj.simTop || '', files: pj.files.map((f) => f.path).sort() }; };
  const is = async (want, what) => { let at; for (const t0 = Date.now(); Date.now() - t0 < 15000; await new Promise((r) => setTimeout(r, 100))) { at = await now(); if (JSON.stringify(at) === JSON.stringify(want)) return; } assert.deepEqual(at, want, what); };
  const bench = () => fs.readFileSync(`${env.server.workspace}/${N}/bench.circ.json`, 'utf8');
  await page.openProject(N);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.circuitEditor && window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the bench open' });
  const was = await now(), text = bench(), none = { constraints: null, top: '', simTop: '', files: [] };
  assert.deepEqual([was.constraints, was.top, was.simTop, was.files.length > 0], ['basys2/constraints/top.ucf', 'top', 'tb_traffic', true]);
  await page.eval(() => { const ed = window.Silinx.active.circuitEditor, id = ed.getModel().parts.find((p) => p.label === 'basys2').id; window.__deleting = import('/js/device-remove-ui.js').then((m) => m.deleteDevices(ed, [id])); });
  await page.waitForSelector('.dlg-overlay .msg-text');
  await page.click('.dlg-overlay button', { text: 'Delete' });
  await page.eval(() => window.__deleting);
  await is(none, 'deleted');
  await page.menu('Edit', 'Undo Delete basys2');
  await is(was, 'undone');
  assert.deepEqual(JSON.parse(bench()), JSON.parse(text));
  await page.menu('Edit', 'Redo Delete basys2');
  await is(none, 'deleted again');
}, { timeout: 120000 });
