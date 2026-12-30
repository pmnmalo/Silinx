// UI (#11282): the Design, Simulation and Implementation tabs' trees are one. The same project in the three tabs, with one
// device and with several: the project's, a device's and a module's rows have their arrow, icon and name at the same x, the
// same height, font and icon size; in every row the arrow, the icon, the name, the state's mark right after it, then the
// badges, the brackets and the tags; in a narrow panel the brackets give way, then the name, its tip the whole of it, the
// mark and the badges whole. The test benches under whose they are (#11308): one of a name in each device, in the bench's
// own and in the Library's, each simulated and opened from its own row and menu. Simulate Device of an FPGA alone on the
// bench. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const gate = (m) => `module ${m}(input a, output y);\n  assign y = ~a;\nendmodule\n`;
const tb = (uut) => `\`timescale 1ns/1ps\nmodule tb;\n  reg a = 0; wire y;\n  ${uut} uut(.a(a), .y(y));\n  initial #10 $finish;\nendmodule\n`;
const TABS = [['design', '#hier'], ['sim', '#task-sim-page'], ['impl', '#procs']];

// the rows shown of the tree in `box`: each its depth, name and the places of its parts, from the tree's left edge
const rowsOf = (page, box) => page.eval((s) => [...document.querySelectorAll(`${s} .tree li > .row`)].filter((r) => r.getClientRects().length && r.querySelector('.lbl')).map((r) => {
  const o = r.closest('ul.tree').getBoundingClientRect().left, x = (e) => (e ? Math.round((e.getBoundingClientRect().left - o) * 10) / 10 : null), q = (c) => r.querySelector(`:scope > ${c}`);
  let d = 0; for (let p = r.parentElement.parentElement.closest('li'); p; p = p.parentElement.closest('li')) d++;
  const lbl = q('.lbl'), css = getComputedStyle(lbl);
  const text = document.createRange(); text.selectNodeContents(lbl);
  return { d, name: lbl.textContent, loose: lbl.getBoundingClientRect().width - text.getBoundingClientRect().width > 1, meta: q('.meta')?.textContent ?? '', parts: [...r.children].map((c) => ['twisty', 'ico', 'lbl', 'status', 'badges', 'meta', 'mod-uses', 'row-tags', 'git-mark'].find((k) => c.classList.contains(k)) ?? c.className),
    look: { arrow: x(q('.twisty')), icon: x(q('.ico')), name: x(lbl), height: Math.round(r.getBoundingClientRect().height * 10) / 10, ico: q('.ico').getBoundingClientRect().width, font: css.fontSize + css.fontFamily, cursor: getComputedStyle(r).cursor } };
}), box);
const names = (rows) => rows.map((r) => `${'  '.repeat(r.d)}${r.name}${r.meta ? ` ${r.meta}` : ''}`);
const ORDER = ['twisty', 'ico', 'lbl', 'status', 'badges', 'meta', 'mod-uses', 'row-tags', 'git-mark'];
/** Every row's parts in the one order, the next one right after the name (a short one's too). */
function ordered(rows, what) {
  assert.ok(rows.length > 2, `${what}: ${rows.length} rows`);
  for (const r of rows) assert.deepEqual(r.parts, ORDER.filter((k) => r.parts.includes(k)), `${what}: ${r.name}`);
  assert.deepEqual(rows.filter((r) => r.loose).map((r) => r.name), [], `${what}: no place left after a name`);
}
const show = async (page, tab) => {
  if (tab === 'design') await page.click('#left-tabs .tab[data-page="design"]'); else await page.task(tab);
  await page.waitFor((s) => [...document.querySelectorAll(`${s} .tree .lbl`)].filter((l) => l.getClientRects().length).length > 2, [TABS.find((t) => t[0] === tab)[1]], { what: `the ${tab} tab` });
};
const states = (page) => page.eval(() => { Object.assign(window.SilinxApp.S.status, { synth: 'ok', impl: 'stale', bitgen: 'err' }); window.SilinxApp.renderProcesses(); });
/** The rows `of(rows)` picks have the same look in the three tabs. */
async function alike(page, what, of) {
  const looks = {};
  for (const [tab, box] of TABS) {
    await show(page, tab);
    const rows = await rowsOf(page, box);
    ordered(rows, `${what}, ${tab}`);
    looks[tab] = of(rows, tab).map((r) => { assert.ok(r, `${what}, ${tab}: a row is missing: ${names(rows)}`); return r.look; });
  }
  assert.deepEqual(looks.sim, looks.design, `${what}: Simulation as Design`);
  assert.deepEqual(looks.impl, looks.design, `${what}: Implementation as Design`);
}
const act = (page, at, name, type = 'dblclick') => page.eval((a, n, t) => document.querySelector(`#task-sim-page li[data-proc="${a}"] li[data-bench="${n}"] > .row, #task-sim-page li[data-proc="sim-tb-${a}-${n}"] > .row`)
  .dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, clientX: 60, clientY: 200 })), at, name, type);
// the simulation in front the test bench tb's whose unit under test is `uut`
const simulated = (page, uut) => page.waitFor((u) => { const v = /^isim:(\w+\/)?tb$/.test(window.Silinx.active?.id) && window.Silinx.active.view; return v && !v.state.running && [...document.querySelectorAll('#task-sim-host .isim-tree .row.sel .lbl')].some((l) => l.textContent === `tb : ${u}`); }, [uut], { what: `tb of ${uut} simulated`, timeout: 60000 });

uiTest('#11282 one device: the three tabs\' rows alike, a process\'s mark right after its name; a narrow panel; Simulate Device', E, async (page) => {
  const LONG = 'a_module_whose_name_is_far_too_long_for_a_narrow_side_panel_of_the_window';
  await makeProject(env, { name: 'Alike', board: 'basys2', top: LONG, files: { [`basys2/src/${LONG}.v`]: gate(LONG), 'basys2/sim/tb.v': tb(LONG) }, roles: { 'basys2/sim/tb.v': 'sim' } });
  await page.openProject('Alike');
  await states(page);
  const picked = (rows) => [rows[0], rows.find((r) => r.name === 'Basys2'), rows.find((r) => r.d === 2)];
  await alike(page, 'wide', picked);
  const marks = () => page.eval(() => [...document.querySelectorAll('#procs .status')].map((s) => [s.previousElementSibling.className, s.dataset.status, s.getAttribute('aria-label'), Math.round(s.getBoundingClientRect().width)]));
  assert.deepEqual(await marks(), [['lbl', 'ok', 'Done', 16], ['lbl', 'stale', 'Out of date', 16], ['lbl', 'err', 'Failed', 16]]);
  // narrow, the panel's minimum (220 px: the badges that do not fit are scrolled to), then 300 px: the brackets gone first,
  // then the name cut, its tip the whole of it; the marks and the badges whole
  const width = (w) => page.eval((x) => { document.getElementById('left').style.width = x; }, w);
  await width('220px');
  await alike(page, 'the narrowest', picked);
  assert.deepEqual((await marks()).map((m) => m[3]), [16, 16, 16]);
  await width('300px');
  await alike(page, 'narrow', picked);
  assert.deepEqual((await marks()).map((m) => m[3]), [16, 16, 16]);
  for (const [tab, box] of TABS) {
    await show(page, tab);
    const cut = await page.eval((s, n) => { const l = [...document.querySelectorAll(`${s} .lbl`)].find((e) => e.getClientRects().length && e.textContent.includes(n)), row = l.parentElement, tree = row.closest('ul.tree');
      row.dispatchEvent(new PointerEvent('pointerenter')); const right = tree.parentElement.getBoundingClientRect().right;
      return { cut: l.scrollWidth > l.clientWidth, tip: l.title === l.textContent, inside: [...row.children].filter((c) => !c.classList.contains('meta')).every((c) => c.getBoundingClientRect().right <= right + 1) }; }, box, LONG);
    assert.deepEqual(cut, { cut: true, tip: true, inside: true }, tab);
  }
  await width('');
  // the FPGA alone on its bench simulated: its document
  await show(page, 'sim');
  await page.eval(() => [...document.querySelectorAll('#task-sim-page .row')].find((r) => r.querySelector('.lbl')?.textContent === 'Simulate Device').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.id === 'syssim:bench.circ.json' && /^t = [1-9]/.test(window.Silinx.active.el.querySelector('.doc-status')?.textContent), [], { what: 'the device simulated', timeout: 90000 });
  assert.deepEqual(await problems(page), []);
}, { timeout: 240000 });

uiTest('#11282 #11308 several devices: the three tabs\' rows alike; a test bench of one name in each device, the bench and the Library, each run, opened and shown under its own; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Places', template: 'uart-two-fpga' });
  const put = (f, text) => env.server.api('PUT', `/api/projects/Places/file?path=${encodeURIComponent(f)}`, text);
  const { cables: _, ...own } = JSON.parse(await env.server.api('GET', '/api/projects/Places/file?path=bench.circ.json', undefined, { text: true }));
  const part = (id, label, x) => ({ id, type: 'fpga-basys2', x, y: 0, label });
  const files = { 'bench.circ.json': JSON.stringify({ ...own, parts: [part('N1', 'aa', 0), part('N2', 'bb', 400)], wires: [] }, null, 2),
    'aa/src/ga.v': gate('ga'), 'aa/sim/tb.v': tb('ga'), 'bb/src/gb.v': gate('gb'), 'bb/sim/tb.v': tb('gb'), 'src/gc.v': gate('gc'), 'sim/tb.v': tb('gc'), 'lib/gd.v': gate('gd'), 'lib/sim/tb.v': tb('gd') };
  for (const [f, text] of Object.entries(files)) await put(f, text);
  await page.openProject('Places');
  await alike(page, 'several', (rows) => [rows[0], rows.find((r) => r.name === 'aa')]);
  await show(page, 'sim');
  const shut = (d, m) => [`${d}tb : ${m}`, `${d}  uut : ${m}`], open = (d, m) => [`${d}tb : ${m}`, `${d}  uut : ${m}`, `${d}    assign_2`, `${d}  initial_5`];
  const list = (of, run = 'Simulate Device') => { const b = (d, m) => (m === of ? open : shut)(d, m); return ['Places', '  Simulation Properties…', '  Simulate Bench', '  aa (Digilent Basys2)', ...b('    ', 'ga'), `    ${run}`,
    '  bb (Digilent Basys2)', ...b('    ', 'gb'), `    ${run}`, ...b('  ', 'gc'), '  Library (lib/)', ...b('    ', 'gd')]; };
  const now = async () => names(await rowsOf(page, '#task-sim-page')).map((r) => r.replace(/(assign|always)_\d+/, 'assign_2').replace(/initial_\d+/, 'initial_5'));
  assert.deepEqual(await now(), list(null));
  for (const [at, uut, file] of [['aa', 'ga', 'aa/sim/tb.v'], ['bench', 'gc', 'sim/tb.v'], ['lib', 'gd', 'lib/sim/tb.v'], ['bb', 'gb', 'bb/sim/tb.v']]) {
    await act(page, at, 'tb');
    await simulated(page, uut);
    const rows = await rowsOf(page, '#task-sim-page');
    ordered(rows, at);
    assert.deepEqual(await now(), list(uut), at);
    // (its row's menu: its own file opened)
    await act(page, at, 'tb', 'contextmenu');
    await page.click('.menu-popup .mi, .isim-menu-root > .isim-menu-item', { text: 'Open' });
    await page.waitFor((f) => window.Silinx.active?.id === `file:${f}`, [file], { what: file });
    await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  }
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-page .lbl')].some((l) => l.textContent === 'Biblioteca'), [], { what: 'Portuguese' });
  assert.deepEqual(await now(), list('gb', 'Simular Dispositivo').map((r) => r.replace('Simulation Properties…', 'Propriedades da Simulação…').replace('Simulate Bench', 'Simular a Bancada').replace('Library', 'Biblioteca')));
  assert.deepEqual(await problems(page), []);
}, { timeout: 240000 });

// (the row kept its old file: the list was drawn again only when a name in it changed)
uiTest('#11282 a test bench\'s file renamed and moved, its module\'s name kept, then a second one of its name: each row\'s menu acts on its own file', E, async (page) => {
  await makeProject(env, { name: 'Renamed', board: 'basys2', top: 'ga', files: { 'basys2/src/ga.v': gate('ga'), 'basys2/sim/tb.v': tb('ga') }, roles: { 'basys2/sim/tb.v': 'sim' } });
  await page.openProject('Renamed');
  await show(page, 'sim');
  const data = () => page.eval(() => [...document.querySelectorAll('#task-sim-page li[data-bench="tb"]')].map((l) => [l.dataset.file, l.dataset.place ?? null]));
  const open = async (k, file) => {
    await page.rightClick('#task-sim-page li[data-bench="tb"] > .row > .lbl', { index: k });
    await page.click('.menu-popup .mi', { text: 'Open' });
    await page.waitFor((f) => window.Silinx.active?.id === `file:${f}`, [file], { what: `${file} open` });
    await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  };
  assert.deepEqual(await data(), [['basys2/sim/tb.v', null]]);
  // renamed, then moved to another folder
  for (const to of ['basys2/sim/other.v', 'basys2/sim/more/other.v']) {
    await page.rightClick('#task-sim-page li[data-bench="tb"] > .row > .lbl');
    await page.click('.menu-popup .mi', { text: 'Rename…' });
    await page.waitDialog('Rename');
    await page.eval((f) => { const i = [...document.querySelectorAll('.dlg-overlay .form-grid input[type="text"]')].at(-1); i.value = f; i.dispatchEvent(new Event('input')); }, to);
    await page.dialogButton('Rename');
    await page.waitNoDialog();
    await page.waitFor((f) => document.querySelector('#task-sim-page li[data-bench="tb"]')?.dataset.file === f, [to], { what: `the row of ${to}` });
    await open(0, to);
  }
  // a second test bench of its name, the bench's own: each row its place's
  await env.server.api('PUT', '/api/projects/Renamed/file?path=sim/tb.v', tb('ga'));
  await page.eval(() => window.SilinxApp.reloadProject());
  await page.waitFor(() => document.querySelectorAll('#task-sim-page li[data-bench="tb"]').length === 2, [], { what: 'the two rows' });
  assert.deepEqual(await data(), [['basys2/sim/more/other.v', 'basys2'], ['sim/tb.v', 'bench']]);
  await open(0, 'basys2/sim/more/other.v');
  await open(1, 'sim/tb.v');
  assert.deepEqual(await problems(page), []);
});

uiTest('#11282 several devices: the project\'s row\'s [Add], before a run and with a simulation open, makes the bench\'s own test bench, whatever is selected; its menu; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AddTb', template: 'uart-two-fpga' });
  for (const [f, text] of Object.entries({ 'src/gc.v': gate('gc'), 'src/gd.v': gate('gd') })) await env.server.api('PUT', `/api/projects/AddTb/file?path=${encodeURIComponent(f)}`, text);
  await page.openProject('AddTb');
  // (a device's module selected in the Design pane: no matter)
  await page.click('#hier .row[data-key^="node:"] + ul .row[data-module] > .lbl');
  await show(page, 'sim');
  const TOP = '#task-sim-page li[data-proc="sim-system"] > .row';
  const tag = () => page.eval((t) => [...document.querySelectorAll(`${t} .row-tag`)].filter((x) => x.getClientRects().length).map((x) => [x.textContent, x.title]), TOP);
  assert.deepEqual(await tag(), [['Add', 'New Test Bench…']]);
  // the wizard from `open()`: its place, its module; made, with the name `name`
  const make = async (open, name) => {
    await open();
    await page.waitDialog('Test Bench Wizard');
    const field = (label) => page.eval((l) => [...document.querySelectorAll('.dlg-overlay .form-grid label')].find((x) => x.textContent === l).nextElementSibling.value, label);
    assert.deepEqual([await field('Location:'), await field('Module to test:')], ['sim', 'gc']);
    await page.eval((n) => { const i = [...document.querySelectorAll('.dlg-overlay .form-grid label')].find((x) => x.textContent === 'Test bench name:').nextElementSibling; i.value = n; i.dispatchEvent(new Event('input')); }, name);
    for (let k = 0; k < 4; k++) await page.dialogButton('Next >');
    await page.dialogButton('Finish');
    await page.waitNoDialog();
    await page.waitFor((n) => document.querySelector(`#task-sim-page li[data-proc="sim-tb-bench-${n}"]`)?.dataset.file.replace(/\.\w+$/, '') === `sim/${n}`, [name], { what: `${name}'s row` });
  };
  await make(() => page.click(`${TOP} .row-tag`), 'tb_one');
  const rows = await rowsOf(page, '#task-sim-page');
  assert.equal(rows.find((r) => r.name === 'tb_one : gc').d, 1, 'under the project, at the devices\' step');
  // its menu
  const items = () => page.eval(() => [...document.querySelectorAll('.menu-popup .mi')].map((m) => m.textContent.trim()));
  await page.rightClick(`${TOP} > .lbl`);
  assert.deepEqual(await items(), ['New Test Bench…', 'Import Test Bench…', 'Simulate Bench', 'Simulation Properties…', 'Verification Plan…', 'Run Regression']);
  await page.closeMenus();
  // with a simulation open: the same button, another test bench
  await act(page, 'bench', 'tb_one');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_one' && !window.Silinx.active.view.state.running, [], { what: 'tb_one simulated', timeout: 60000 });
  assert.deepEqual(await tag(), [['Add', 'New Test Bench…']]);
  await make(async () => { await page.rightClick(`${TOP} > .lbl`); await page.click('.menu-popup .mi', { text: 'New Test Bench…' }); }, 'tb_two');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((t) => document.querySelector(`${t} .row-tag`)?.textContent === 'Adicionar', [TOP], { what: 'Portuguese' });
  assert.deepEqual(await tag(), [['Adicionar', 'Nova Bancada de Teste…']]);
  assert.deepEqual(await problems(page), []);
}, { timeout: 180000 });
