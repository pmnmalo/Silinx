// UI (#7988): the browser edition's build plan and Build All, on the real site (scripts/build-standalone.mjs): the uart-avr
// example (a Basys2 and an Arduino Uno) with a micro:bit beside them, whose MicroPython firmware is the local server's. The
// Implementation tab's tree has the plan's marks (none: not built; ✓ up to date; ! out of date) and its lines as tips.
// Build Plan; Build All: the FPGA built by the Silinx toolchain in the page, then the Uno by the assembler, the micro:bit said why
// not, the run's exact lines and its end; the marks after it, after an edit, after a build that fails and after a reload (the
// Uno's .hex kept; the bitstream, of the page's session, not built again); Stop while the FPGA is built: nothing built,
// the next build runs; the same lines, tips and ends in Portuguese. Its only
// warning the micro:bit's program not checked (the site has no MicroPython compiler).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { buildSite } from './site-lib.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
// the runs' own lines: Silinx's, not the toolchain's nor the assembler's
const OWN = /^(Build plan|Plano de construção|(fpga|uno|mb): |Build: |Construção: |ERROR|ERRO|WARNING|AVISO|Process |Processo |O processo )/;
const ownSince = async (page, from) => (await lines(page)).slice(from).filter((l) => OWN.test(l));
// each device's row: its mark (its status: '' none) and its tip, its plan's line
const marks = (page) => page.eval(() => Object.fromEntries(['fpga', 'uno', 'mb'].map((id) => {
  const r = [...document.querySelectorAll('#procs .row')].find((x) => x.querySelector('.lbl').textContent === id);
  return [id, r ? [r.querySelector('.status')?.dataset.status || '', r.title] : null];
})));
// (a build opens the bench again, the Design tab in front with it: the Implementation tab chosen again)
const marked = (page, want, what) => page.waitFor((w) => {
  const tab = document.querySelector('#left-tabs .tab[data-page="impl"]');
  if (document.getElementById('left')?.dataset.page !== 'impl') { tab?.click(); return false; }
  return Object.entries(w).every(([id, [mark, tip]]) => {
  const r = [...document.querySelectorAll('#procs .row')].find((x) => x.querySelector('.lbl').textContent === id);
  return r && (r.querySelector('.status')?.dataset.status || '') === mark && r.title.startsWith(tip);
  });
}, [want], { what, timeout: 20000 }).catch(async (e) => { throw new Error(`${e.message}: ${JSON.stringify(await marks(page), null, 1)}`); });
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const END = /^(Process ("Build|failed|stopped)|Processo |O processo )/.source;
// the process `label` run to its end: its own lines
async function ran(page, label, during) {
  const from = (await lines(page)).length;
  await run(page, label);
  if (during) await during(from);
  await page.waitFor((n, re) => [...document.querySelectorAll('#console-log .ln')].slice(n).some((l) => new RegExp(re).test(l.textContent.trim())), [from, END], { what: `the end of ${label}`, timeout: 300000 })
    .catch(async (e) => { throw new Error(`${e.message}:\n${(await lines(page)).slice(-15).join('\n')}`); });
  return ownSince(page, from);
}
// the file `f` changed in its editor and saved
const edit = (page, f, from, to) => page.eval(async (path, a, b) => {
  await window.SilinxApp.openFile(path);
  const { view } = window.Silinx.active.editor, text = view.state.doc.toString(), at = text.lastIndexOf(a);
  if (at < 0) throw new Error(`no '${a}' in ${path}`);
  view.dispatch({ changes: { from: at, to: at + a.length, insert: b } });
  await window.SilinxApp.saveAll();
}, f, from, to);
const BIT = 'build/nodes/fpga/build/uart.bit', HEX = 'uno/build/hello.hex';
const MB_WHY = 'mb: its .hex needs MicroPython\'s firmware: MicroPython\'s firmware for the micro:bit is the local server\'s (HTTP 404)';
// (the site has no MicroPython compiler)
const MB_WARNING = 'WARNING: mb: MicroPython\'s compiler is not here: mb/main.py was not checked';

uiTest('#7988 the browser edition: a bench\'s Build Plan and Build All, a device it cannot build, the marks after an edit, a failed build and a reload, Stop; Portuguese', E, async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices, [], { what: 'site boot', timeout: 60000 });
  await page.waitConsole(/Browser edition: projects are stored/);
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.click('.dlg-overlay .kind-card[data-start=multi] input');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'All');
  await page.fill('.dlg-overlay .wiz-main select', 'uart-avr', { index: 0 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'All');
  // (a micro:bit beside them, with a program)
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor, [], { what: 'the bench open' });
  await page.eval(async () => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: [...m.parts, { id: 'M1', type: 'microbit-v2', x: 900, y: 0, label: 'mb' }] }, { mine: true });
    window.SilinxApp.setDirty(d, true);
    await window.SilinxApp.saveAll();
  });
  await page.waitFor(() => ['fpga', 'uno', 'mb'].every((id) => [...document.querySelectorAll('#hier .lbl')].some((l) => l.textContent === id)), [], { what: 'the three devices' });
  // (its program written in the browser's storage, where the project is kept: read as it opens again)
  await page.eval(() => {
    const key = Object.keys(localStorage).find((k) => { try { const p = JSON.parse(localStorage.getItem(k)); return !!p.files['uno/hello.asm']; } catch { return false; } });
    const p = JSON.parse(localStorage.getItem(key));
    p.files['mb/main.py'] = 'from microbit import *\n\ndisplay.show("7")\n';
    localStorage.setItem(key, JSON.stringify(p));
  });
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.project?.name === 'All' && [...document.querySelectorAll('#hier .lbl')].some((l) => l.textContent === 'mb'), [], { what: 'the project again', timeout: 60000 });
  // (the page hidden until the project reopened is back as it was, #1403: a click before goes nowhere)
  await page.waitFor(() => !document.documentElement.hasAttribute('data-starting'), [], { what: 'the page shown' });
  await page.implementation();
  await marked(page, { fpga: ['', `fpga: not built (no ${BIT} yet); `], uno: ['', `uno: not built (no ${HEX} yet); `], mb: ['', 'mb: not built (no '] }, 'nothing built');
  // Build Plan, then Build All
  const plan = await ran(page, 'Build Plan');
  assert.equal(plan[0], 'Build plan (the FPGA devices first, then the microcontrollers):');
  assert.deepEqual(plan.slice(1, 4), Object.values(await marks(page)).map(([, tip]) => tip));
  assert.equal(plan.at(-1), 'Process "Build Plan" completed successfully');
  const all = await ran(page, 'Build All'), after = all.slice(4);
  assert.deepEqual(all.slice(0, 4), plan.slice(0, 4));
  assert.deepEqual(after.slice(0, 7), ['fpga: building (not built).', 'fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.', `fpga: built, ${BIT}.`,
    'uno: building (not built).', 'uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', `uno: its firmware ${HEX}, 148 bytes of the flash.`, `uno: built, ${HEX}.`]);
  assert.equal(after[7], 'mb: building (not built).');
  assert.deepEqual(after.slice(8), ['mb: its MicroPython program (1 file(s) of mb/) for the BBC micro:bit v2, checked by MicroPython\'s compiler (a Python program is not compiled: the board runs it as it is).',
    MB_WARNING, `ERROR: ${MB_WHY.replace(/its \.hex needs MicroPython's firmware: /, '')}`, `ERROR: mb: ${MB_WHY}`, 'Build: 2 device(s) built (fpga, uno), 1 failed (mb), 0 left as they were.', 'ERROR: the device(s) mb failed', 'Process failed: the device(s) mb failed']);
  await marked(page, { fpga: ['ok', 'fpga: up to date; '], uno: ['ok', 'uno: up to date; '], mb: ['', 'mb: not built '] }, 'two built');
  // an edit: its device alone out of date; a build that fails leaves it so, the others as they were
  await edit(page, 'uno/hello.asm', '\n', '\n  bogus r1\n');
  await page.implementation();
  await marked(page, { fpga: ['ok', 'fpga: up to date; '], uno: ['stale', 'uno: out of date (uno/hello.asm changed since its last build); '] }, 'the edit');
  const bad = await ran(page, 'Build All');
  assert.deepEqual(bad.filter((l) => /^(Build:|Process)/.test(l)), ['Build: 0 device(s) built, 2 failed (uno, mb), 1 left as they were (fpga).', 'Process failed: the device(s) uno, mb failed']);
  assert.ok(bad.some((l) => /^ERROR: .*uno\/hello\.asm.*bogus/i.test(l)), bad.join('\n'));
  await marked(page, { fpga: ['ok', 'fpga: up to date; '], uno: ['stale', 'uno: out of date '] }, 'the failed build');
  // mended: the text it was built from, up to date with no build
  await edit(page, 'uno/hello.asm', '\n  bogus r1\n', '\n');
  await page.implementation();
  await marked(page, { uno: ['ok', 'uno: up to date; '] }, 'the program as it was built');
  assert.deepEqual((await lines(page)).filter((l) => /^WARNING/.test(l)), [MB_WARNING, MB_WARNING], 'the micro:bit\'s alone, once a build');
  // a reload, in Portuguese: the Uno's .hex is the project's, the bitstream was the page's session's
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && document.documentElement.lang === 'pt', [], { what: 'Portuguese', timeout: 60000 });
  if (await page.eval(() => window.Silinx.project?.name !== 'All')) await page.eval(() => window.SilinxApp.openProject('All'));
  await page.waitFor(() => window.Silinx.project?.name === 'All', [], { what: 'All' });
  await page.implementation();
  await marked(page, { fpga: ['', `fpga: não construído (ainda não há ${BIT}); `], uno: ['ok', 'uno: atualizado; '], mb: ['', 'mb: não construído '] }, 'after the reload');
  // Stop while the FPGA is built: nothing built, no other device started
  const stopped = await ran(page, 'Construir Tudo', async (from) => {
    await page.waitFor((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).some((l) => /^fpga: o seu módulo uart/.test(l.textContent.trim())), [from], { what: 'the FPGA being built', timeout: 60000 });
    await page.eval(() => document.querySelector('#toolbar [data-cmd="stop"]').click());
  });
  assert.equal(stopped.at(-1), 'Processo parado pelo utilizador.');
  assert.deepEqual(stopped.filter((l) => /^(uno|mb): a construir|construído, |^Construção/.test(l)), []);
  await marked(page, { fpga: ['', 'fpga: não construído '], uno: ['ok', 'uno: atualizado; '] }, 'the stopped build');
  // again: the FPGA built, the Uno left as it was, the micro:bit said why not
  const pt = await ran(page, 'Construir Tudo');
  assert.equal(pt[0], 'Plano de construção (primeiro as FPGAs, depois os microcontroladores):');
  assert.ok(pt.includes(`fpga: construído, ${BIT}.`), pt.join('\n'));
  assert.ok(pt.includes('Construção: 1 dispositivo(s) construído(s) (fpga), 1 falhado(s) (mb), 1 deixado(s) como estava(m) (uno).'), pt.join('\n'));
  assert.deepEqual(pt.filter((l) => /firmware for|needs|local server|building|built/.test(l)), [], 'none left in English');
  assert.ok(pt.some((l) => l.includes('o firmware do MicroPython para o micro:bit é do servidor local (HTTP 404)')), pt.join('\n'));
  assert.equal(pt.at(-1), 'O processo falhou: o(s) dispositivo(s) mb falhou(aram)');
  await marked(page, { fpga: ['ok', 'fpga: atualizado; '], uno: ['ok', 'uno: atualizado; '], mb: ['', 'mb: não construído '] }, 'built again');
  await page.eval(() => localStorage.removeItem('silinx.lang'));
}, { url: () => 'about:blank', timeout: 600000 });
