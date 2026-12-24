// UI: the Design pane's one tree (#7429, the two scopes' phase D; the Modules panel of #7198 gone): the project's row, then
// the Library's row (its modules, each with its uses' count, its tip saying where; its [Add Source] a device row's, New
// Source of a Library module), then the device's row (its top's tree, then the modules no top instantiates, greyed). A
// module's row selected marks its instances; opened, the console says how many its change affects; dragged onto the
// bench's row, a virtual chip of it on the bench; onto a device, the Library module in its Modules. In Portuguese. No
// console error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { newDoc, normalizeDoc, symbolPins } from '../../core/schdoc.js';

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
// the drop's menu's item `item` chosen (#7603: a drop that is a move too offers both)
async function pick(page, item) {
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: item });
}
// the Library's rows: each module's name, its uses' count and their tip
const libRows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row[data-key="library"] + ul > li > .row[data-module]')]
  .map((r) => { const u = r.querySelector('.mod-uses'); return `${r.dataset.module} ${u?.textContent}: ${u?.title}`; }));
// the Library's rows waited for as `want`, in one call to the page (#10319: a tree drawn again has its rows at once and their
// uses a moment later, so uses waited for and then read in a second call may be gone); what they are when they never come
async function libRowsAre(page, want) {
  try {
    await page.waitFor((w) => JSON.stringify([...document.querySelectorAll('#hier .row[data-key="library"] + ul > li > .row[data-module]')]
      .map((r) => { const u = r.querySelector('.mod-uses'); return `${r.dataset.module} ${u?.textContent}: ${u?.title}`; })) === w, [JSON.stringify(want)], { what: `the Library's rows: ${want.join('; ')}`, timeout: 30000 });
  } catch (e) { assert.deepEqual(await libRows(page), want); throw e; }
}
// the tree's rows from the project's: each one's label, greyed or not, its depth
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row')].map((r) => {
  let d = 0;
  for (let li = r.parentElement.parentElement.closest('li'); li; li = li.parentElement.closest('li')) d++;
  return `${'  '.repeat(d)}${r.querySelector('.lbl').textContent}${r.classList.contains('unused') ? ' (unused)' : ''}`;
}));

uiTest('#7429 one tree: the Library\'s row with its modules\' uses, the device\'s unused modules greyed; selected, opened, dragged; Portuguese', () => env, async (page) => {
  // (pong-fpga, its debounce moved into the Library, a module no top uses beside its top)
  await makeProject(env, { name: 'OneTree', template: 'pong-fpga', files: { 'basys2/src/spare.v': 'module spare(input a, output y);\n  assign y = a;\nendmodule\n' } });
  await env.server.api('POST', '/api/projects/OneTree/rename', { from: 'basys2/src/debounce.v', to: 'lib/debounce.v' });
  await page.openProject('OneTree');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]'), [], { what: 'the Library\'s row', timeout: 30000 });
  await libRowsAre(page, ['debounce ×4: Used 4 time(s): dbR in pong, dbL in pong, db1 in pong, db2 in pong']);
  assert.equal(await page.eval(() => document.querySelector('#mods, .mods-section, .design-divider')), null, 'no Modules panel');
  // (the project's row, the device's under it: its top's tree, then spare, greyed; the Library's last)
  const r = await rows(page);
  // (the Library's row last under the project's, #7516)
  assert.deepEqual([r[0], ...r.slice(-2)], ['OneTree', '  Library', '    debounce']);
  assert.ok(r.includes('    spare (unused)'), r.join('\n'));
  assert.ok(r.some((x) => /^ {4}pong$/.test(x)), r.join('\n'));
  // (its [Add Source]: the device row's, New Source in lib/)
  const look = (q) => page.eval((s) => { const b = document.querySelector(s), c = getComputedStyle(b); return [b.className, b.parentElement.className, b.textContent, c.backgroundColor, c.color, c.fontSize]; }, q);
  assert.deepEqual(await look('#hier .row[data-key="library"] .row-tag[data-tag=add]'), await look('#hier .row[data-key="device"] .row-tag[data-tag=add]'));
  await page.click('#hier .row[data-key="library"] .row-tag[data-tag=add]');
  await page.waitDialog('Add Source');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // (a click marks its instances: the Library's row and its 4 uses; a double-click opens it, what it affects said)
  // (dispatched: a pointer's click there while the dialog fades out can land on its overlay)
  await page.eval(() => document.querySelector('#hier .row[data-key="library"] + ul .row[data-module="debounce"]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await page.waitFor(() => document.querySelectorAll('#hier .row.same-mod').length === 5, [], { what: 'its instances marked' });
  await page.eval(() => document.querySelector('#hier .row[data-key="library"] + ul .row[data-module="debounce"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'lib/debounce.v', [], { what: 'its source open' });
  await page.waitConsole(/^debounce: this change affects 4 instances$/m);
  // (dragged onto the bench's row: its virtual chip on the bench, #7418)
  await drop(page, 'sevenseg', '#hier .row[data-key="project"]');
  // (no menu, #7801: the chip at once, always; Move to ▸ the bench is the row's menu's)
  await page.waitConsole(/^sevenseg: its virtual chip U1 placed on the bench$/m);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('#hier .row[data-key="library"] .lbl')?.textContent === 'Biblioteca', [], { what: 'Biblioteca' });
    // (the tree drawn again in Portuguese: its Library's uses come after its row's label, #8284)
    await libRowsAre(page, ['debounce ×4: Usado 4 vez(es): dbR em pong, dbL em pong, db1 em pong, db2 em pong']);
    await drop(page, 'sevenseg', '#hier .row[data-key="project"]');
    await page.waitConsole(/^sevenseg: o seu chip virtual U2 colocado na bancada$/m);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  const bench = JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'OneTree', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.filter((p) => p.type === 'module:sevenseg').map((p) => p.id), ['U1', 'U2']);
  assert.ok(fs.existsSync(path.join(env.server.workspace, 'OneTree', 'basys2', 'src', 'sevenseg.v')) && !fs.existsSync(path.join(env.server.workspace, 'OneTree', 'src', 'sevenseg.v')), 'its source where it was');
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);   // (no warnings)
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#7197 #7413 #7428 a Library module dropped on a multi-device project\'s FPGA: in its Modules, its source where it is; the Arduino refuses an HDL module; a module of no Library moved in (#7603); Portuguese', () => env, async (page) => {
  const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
  delete fsm.generatedFile;
  await makeProject(env, { name: 'ModsSys', template: 'uart-avr', files: { 'lib/traffic.fsm.json': JSON.stringify(fsm, null, 2), 'src/stray.vhd': V('stray'), 'lib/extra.vhd': 'library ieee;\nuse ieee.std_logic_1164.all;\nentity extra is port (a : in std_logic; y : out std_logic); end extra;\narchitecture r of extra is begin y <= a; end r;\n' } });
  await page.openProject('ModsSys');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-module="extra"]') && document.querySelector('#hier .row[data-key$=":uno"]'), [], { what: 'the modules and the devices', timeout: 30000 });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await drop(page, 'extra', '#hier .row[data-key$=":uno"]');
    await pick(page, 'Listar nos Seus Módulos');   // (or Move to uno, #7603)
    // (a microcontroller lists drawn modules only, #7413: an HDL module refused, said)
    await page.waitConsole(/extra: uno só lista módulos desenhados \(o seu código feito para os seus pinos\): um módulo em HDL vai para uma FPGA$/m);
    // (a drawn one listed: its code made for the Uno's pins in its build)
    await page.waitFor(() => document.querySelector('#hier .row[data-module="traffic"]'), [], { what: 'the drawn module' });
    await drop(page, 'traffic', '#hier .row[data-key$=":uno"]');
    await pick(page, 'Listar nos Seus Módulos');
    await page.waitConsole(/^traffic colocado em uno: os seus Módulos agora traffic$/m);
    await drop(page, 'extra', '#hier .row[data-key$=":fpga"]');
    await pick(page, 'Listar nos Seus Módulos');
    await page.waitConsole(/^extra colocado em fpga: os seus Módulos agora extra$/m);
    // (a module of no Library, the bench's own in src/: not listed (#7428) but moved into the device, #7603)
    await page.waitFor(() => document.querySelector('#hier .row[data-module="stray"]'), [], { what: 'the bench\'s module' });
    await drop(page, 'stray', '#hier .row[data-key$=":fpga"]');
    await page.waitConsole(/^Mover para fpga: stray \(src\/stray\.vhd → fpga\/stray\.vhd\)\.$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const bench = JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'ModsSys', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.find((p) => p.label === 'fpga').modules, ['extra']);
  assert.deepEqual(bench.parts.find((p) => p.label === 'uno').modules, ['traffic']);
  assert.ok(fs.existsSync(path.join(env.server.workspace, 'ModsSys', 'lib', 'extra.vhd')), 'its source where it is');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

// a schematic of one ADD8 (its HDL with Silinx's own adder module, top_add, beside top's)
function adderDoc() {
  const doc = newDoc('top', 'vhdl');
  const sy = { id: 'S1', type: 'add', x: 400, y: 300, rot: 0, mirror: false, name: 'U1', params: { width: 8, cin: true, cout: true, bits: false } };
  doc.symbols.push(sy);
  for (const q of symbolPins(sy)) { const dx = q.dir === 'in' ? -80 : 80; doc.ports.push({ id: `P${q.name}`, name: q.name, dir: q.dir, width: q.width || 1, x: q.x + dx, y: q.y }); doc.wires.push({ id: `W${q.name}`, points: [{ x: q.x + dx, y: q.y }, { x: q.x, y: q.y }] }); }
  return normalizeDoc(doc);
}
const V = (n, body = '') => `library ieee; use ieee.std_logic_1164.all;\nentity ${n} is port (a : in std_logic; y : out std_logic); end ${n};\narchitecture rtl of ${n} is\n${body ? 'begin\n' + body : 'begin y <= a;'}\nend rtl;\n`;

// #7396 #7397 #7429: a Library module's count the instances a top uses (leaf in top twice, once in orphan, which no top uses:
// ×2), orphan greyed; none of Silinx's own modules (the adder made for a schematic's ADD8) in the tree's Library
uiTest('#7429 a Library module\'s uses: the instances a top uses; a module no top uses greyed; no Library row with none', () => env, async (page) => {
  await makeProject(env, { name: 'ModsUsed', top: 'top', files: {
    'lib/leaf.vhd': V('leaf'),
    'xc3s250e/src/top.vhd': V('top', 'u1 : entity work.leaf port map (a => a, y => open);\nu2 : entity work.leaf port map (a => a, y => y);'),
    'xc3s250e/src/orphan.vhd': V('orphan', 'u3 : entity work.leaf port map (a => a, y => y);') } });
  await page.openProject('ModsUsed');
  await libRowsAre(page, ['leaf ×2: Used 2 time(s): u1 in top, u2 in top']);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row.unused')].map((r) => r.dataset.module)), ['orphan']);
  await makeProject(env, { name: 'ModsAdd', top: 'top', files: { 'xc3s250e/src/top.sch.json': JSON.stringify(adderDoc()) } });
  await page.openProject('ModsAdd');
  await page.waitFor(() => document.querySelector('#hier .row[data-module="top"]'), [], { what: 'its module', timeout: 30000 });
  assert.equal(await page.eval(() => document.querySelector('#hier .row[data-key="library"]')), null);
  assert.equal(await page.eval(() => document.querySelectorAll('#hier .row.unused').length), 0);
});
