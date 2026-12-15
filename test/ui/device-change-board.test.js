// UI (#7604, the maintainer's decisions): Change… a device. A multi-device project's FPGA (uart-fpga-pico's Basys2): its
// Design pane row's Change… opens the dialog, New Project's fields (its board, its device's, its language: a board's device
// locked but a board of variants' Device; None Specified, all enabled), what changes; a Nexys2: its part the
// new board's on the bench, its cable kept, its constraints remapped, the console's lines; one Undo gives the Basys2 and
// its constraints back. A single device (gates-fpga's Basys2): its part's menu on the bench, Change… a Nexys2, its folder
// renamed with its board, its constraints the new board's. In Portuguese: the menu's item, the dialog, the console's line.
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const disk = (name, f) => path.join(env.server.workspace, name, f);
const read = (name, f) => (fs.existsSync(disk(name, f)) ? fs.readFileSync(disk(name, f), 'utf8') : null);
const part = (name, label) => JSON.parse(read(name, 'bench.circ.json')).parts.find((p) => p.label === label) ?? null;
const until = async (f, what) => { for (let t0 = Date.now(); Date.now() - t0 < 20000; await new Promise((r) => setTimeout(r, 100))) if (f()) return; assert.fail(`timed out waiting for ${what}`); };
const loc = (text, net) => new RegExp(`NET "${net.replace(/[<>]/g, '\\$&')}"\\s+LOC = "(\\w+)"`).exec(text)?.[1] ?? null;
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
async function rowMenu(page, row, item) {
  await page.leftTab('design');
  await page.treeRow('#hier', row, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
}
// the dialog (New Project's fields): its board, its device's part (a board of variants'), its language chosen; its fields'
// labels, which are enabled, what changes read
async function choose(page, { board, part = null, lang = null }) {
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .form-grid select').length === 6, [], { what: 'the Change dialog' });
  return page.eval((b, pt, l) => {
    const [bs, , ps, , , ls] = document.querySelectorAll('.dlg-overlay .form-grid select');
    const set = (s, v) => { s.value = v; s.dispatchEvent(new Event('change')); };
    set(bs, b);
    if (pt) set(ps, pt);
    if (l) set(ls, l);
    return { boards: [...bs.options].map((x) => x.textContent), labels: [...document.querySelectorAll('.dlg-overlay .form-grid label')].map((x) => x.textContent),
      enabled: [...document.querySelectorAll('.dlg-overlay .form-grid select')].map((x) => !x.disabled),
      said: [...document.querySelectorAll('.dlg-overlay .chg-lines li')].map((x) => x.textContent), title: document.querySelector('.dlg-overlay .dlg-title span')?.textContent };
  }, board, part, lang);
}

uiTest('#7604 Change… a device: a multi-device FPGA from its row, one Undo; a single device from its part, its folder; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChgMd', template: 'uart-fpga-pico' });
  await page.openProject('ChgMd');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'uart'), [], { what: 'its rows' });
  const ucf = read('ChgMd', 'fpga/uart.ucf');
  await rowMenu(page, 'fpga', 'Change…');
  const d = await choose(page, { board: 'nexys2' });
  assert.equal(d.title, 'Change Device');
  assert.deepEqual(d.labels, ['Evaluation Development Board:', 'Family:', 'Device:', 'Package:', 'Speed:', 'Preferred Language:']);
  assert.deepEqual(d.enabled, [true, false, true, false, false, true], 'a board of variants: its Device says which');
  assert.ok(d.boards.includes('None Specified') && d.boards.includes('Digilent Basys 3 (experimental)') && !d.boards.some((o) => /Pico|Arduino/.test(o)), 'New Project\'s FPGA boards');
  assert.deepEqual(d.said, ['its constraints remapped onto the Digilent Nexys2\'s pins by their names, the others by Auto-assign from Board']);
  // (None Specified: its device's fields enabled, on its own chip; then the Nexys2 again)
  assert.deepEqual((await choose(page, { board: '' })).enabled, [true, true, true, true, true, true]);
  await choose(page, { board: 'nexys2' });
  await page.click('.dlg-overlay button', { text: 'Change' });
  await page.waitConsole(/^fpga: fpga\/uart\.ucf written for the Digilent Nexys2: 23 I\/O\(s\) on the pins of the same names, 1 by Auto-assign from Board$/m);
  assert.ok((await lines(page)).includes('fpga: its Digilent Basys2 the Digilent Nexys2 (500) now, where it was'));
  await until(() => part('ChgMd', 'fpga')?.type === 'fpga-nexys2', 'the Nexys2 on the bench');
  assert.deepEqual(JSON.parse(read('ChgMd', 'bench.circ.json')).cables, [{ id: 'serial', a: 'pico.UART0', b: 'fpga.uart' }]);
  assert.notEqual(loc(read('ChgMd', 'fpga/uart.ucf'), 'tx'), loc(ucf, 'tx'), 'tx on the Nexys2\'s JA2');
  // one Undo: the Basys2 and its constraints back (once its command is done)
  await page.waitFor(() => { const h = window.SilinxApp.history; return (h.settled() && h.undoLabel() === 'Change Device fpga'); }, [], { what: 'the command done' });
  await page.menu('Edit', 'Undo Change Device fpga');
  await until(() => part('ChgMd', 'fpga')?.type === 'fpga-basys2' && read('ChgMd', 'fpga/uart.ucf') === ucf, 'undone');
  // a single device, from its part's menu on the bench: its folder renamed with its board
  await makeProject(env, { name: 'ChgSd', template: 'gates-fpga' });
  await page.openProject('ChgSd');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const sel = '.doc:not([hidden]) .circuit-editor [data-kind=part][data-id=F1]';
  await page.waitFor((s) => !!document.querySelector(s), [sel], { what: 'the bench' });
  const at = await page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  await page.click(at, { button: 'right' });
  await page.waitForSelector('body > .menu-popup');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi .lbl')].map((m) => m.textContent.trim())), ['Part Info…', 'Properties…', 'Change…', 'Identify…', 'Rotate', 'Rotate Left', 'Delete']);
  await page.click('body > .menu-popup .mi', { text: 'Change…' });
  await choose(page, { board: 'nexys2' });
  await page.click('.dlg-overlay button', { text: 'Change' });
  await page.waitConsole(/^nexys2: nexys2\/constraints\/gates\.ucf written for the Digilent Nexys2: 6 I\/O\(s\) on the pins of the same names, 0 by Auto-assign from Board$/m);
  await until(() => !!read('ChgSd', 'nexys2/constraints/gates.ucf') && !fs.existsSync(disk('ChgSd', 'basys2')), 'its folder renamed');
  // (its bench's part and silinx.json written as the command ends: waited for, a slow run's, #7665; its board the part's
  // alone, format 5, #7892: none in silinx.json)
  await until(() => part('ChgSd', 'nexys2')?.type === 'fpga-nexys2' && !('board' in JSON.parse(read('ChgSd', 'silinx.json'))), 'its part and its board the Nexys2');
  assert.ok((await lines(page)).includes('Its device\'s folder basys2/ renamed nexys2/ with its board.'));
  // (the command ended before the next: its files are on disk before it reloads the project and opens the bench again on
  // what it wrote; a Change… chosen meanwhile read the bench of before, its Basys2, on a slow run, #7976)
  await page.waitFor(() => !window.Silinx.actions, [], { what: 'the Change command done' });
  // in Portuguese: its item, its dialog, its line
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await rowMenu(page, 'Nexys2', 'Alterar…');   // (its row its board's name)
    const p = await choose(page, { board: 'nexys2', part: 'xc3s1200e' });
    assert.equal(p.title, 'Mudar o Dispositivo');
    assert.deepEqual(p.labels.slice(0, 2), ['Placa de Desenvolvimento:', 'Família:']);
    assert.deepEqual(p.said, ['as suas restrições passadas para os pinos da Digilent Nexys2 pelos seus nomes, as outras pela Atribuição Automática da Placa']);
    await page.click('.dlg-overlay button', { text: 'Mudar' });
    await page.waitConsole(/^nexys2: a sua Digilent Nexys2 é agora a Digilent Nexys2 \(1200\), onde estava$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
