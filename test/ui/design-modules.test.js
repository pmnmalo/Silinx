// UI: the Design pane's Modules (#7198, the project model #7189's phase 10): under the Hierarchy, each module once with its
// views' badges and its uses' count (pong-fpga: debounce ×4, pong ×0, sevenseg ×1), its tip saying where; a click
// selects it, a double-click opens its source; folded and its divider dragged, both kept for the project across a
// reload; in Portuguese. Selected, its instances marked in the Hierarchy; opened, the console says how many its change
// affects; dragged onto the bench's row, a chip of it on the bench. No console error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { newDoc, normalizeDoc, symbolPins } from '../../core/schdoc.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
// a module of the Modules dragged and dropped onto the Hierarchy's row `sel`
const drop = (page, name, sel) => page.eval((n, s) => {
  const dt = new DataTransfer(), row = document.querySelector(`#mods .mod-row[data-module="${n}"]`), to = document.querySelector(s);
  row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}, name, sel);
const mods = (page) => page.eval(() => [...document.querySelectorAll('#mods .mod-row')].map((r) => `${r.dataset.module} ${r.querySelector('.mod-uses').textContent}`));

uiTest('#7198 the Design pane\'s Modules: each module once with its uses; selected, opened; folded and resized, kept; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'ModsPj', template: 'pong-fpga' });
  await page.openProject('ModsPj');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelectorAll('#mods .mod-row').length === 3, [], { what: 'the modules', timeout: 30000 });
  assert.deepEqual(await mods(page), ['debounce ×4', 'pong ×0', 'sevenseg ×1']);
  assert.equal(await page.eval(() => document.querySelector('#mods [data-module="sevenseg"] .mod-uses').title), 'Used 1 time(s): display in pong');
  assert.equal(await page.eval(() => document.querySelector('#mods [data-module="pong"] .mod-uses').title), 'Not used: a module of the project no top instantiates');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#mods [data-module="debounce"] .badge')].map((b) => b.textContent)), ['Verilog']);
  // (the Hierarchy's rows untouched: its own, above)
  assert.ok(await page.eval(() => !!document.querySelector('#hier .row[data-key^="m:"]') && !document.querySelector('#hier .mod-row')));
  // (a click selects it, its four instances marked in the Hierarchy; a double-click opens its source, what it affects said)
  await page.click('#mods [data-module="debounce"]');
  assert.equal(await page.eval(() => document.querySelector('#mods .row.sel')?.dataset.module), 'debounce');
  assert.equal(await page.eval(() => document.querySelectorAll('#hier .row.same-mod').length), 4);
  await page.eval(() => document.querySelector('#mods [data-module="debounce"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/debounce.v', [], { what: 'its source open' });
  await page.waitConsole(/^debounce: this change affects 4 instances$/m);
  // (a Hierarchy's instance selected: its module's others marked too)
  await page.click('#hier .row[data-module="sevenseg"]');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.row.same-mod')].map((r) => r.dataset.module)), ['sevenseg', 'sevenseg']);
  // (dragged onto the bench's row: its virtual chip on the bench, #7418)
  await drop(page, 'sevenseg', '#hier .row[data-key="project"]');
  await page.waitConsole(/^sevenseg: its virtual chip U1 placed on the bench$/m);
  // (a virtual chip, #7418: in Portuguese a chip virtual)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await drop(page, 'sevenseg', '#hier .row[data-key="project"]');
    await page.waitConsole(/^sevenseg: o seu chip virtual U2 colocado na bancada$/m);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  const bench = JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'ModsPj', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.filter((p) => p.type === 'module:sevenseg').map((p) => p.id), ['U1', 'U2']);
  // (its divider dragged up: taller; folded; both kept across a reload)
  const h0 = await page.eval(() => document.querySelector('.mods-section').getBoundingClientRect().height);
  const d = await page.eval(() => { const r = document.querySelector('.design-divider').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 2 }; });
  await page.eval(({ x, y }) => {
    const el = document.querySelector('.design-divider');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1 }));
    el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y - 60, pointerId: 1 }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y - 60, pointerId: 1 }));
  }, d);
  const h1 = await page.eval(() => document.querySelector('.mods-section').getBoundingClientRect().height);
  const kept = await page.eval(() => document.querySelector('.mods-section').style.height);   // (what is kept: its height, as set)
  assert.match(kept, /^\d+px$/);
  assert.ok(h1 - h0 >= 55 && h1 - h0 <= 66, `${h0} → ${h1}`);   // (60 px up, from where the divider was grabbed)
  await page.click('.mods-caption');
  assert.equal(await page.eval(() => document.querySelector('.mods-section').classList.contains('folded')), true);
  await page.eval(() => location.reload());
  await page.waitFor(() => window.Silinx?.project?.name === 'ModsPj' && document.querySelector('.mods-section'), [], { what: 'reopened', timeout: 30000 });
  await page.leftTab('design');
  assert.equal(await page.eval(() => document.querySelector('.mods-section').classList.contains('folded')), true, 'still folded');
  await page.click('.mods-caption');
  await page.waitFor(() => document.querySelectorAll('#mods .mod-row').length === 3, [], { what: 'unfolded' });
  // (its height as set kept, not its drawn height, which a smaller window or a slower layout may change: #7270's CI run)
  await page.waitFor((k) => document.querySelector('.mods-section').style.height === k, [kept], { what: `its height kept (${kept})` });
  // Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('.mods-caption').textContent.includes('Módulos'), [], { what: 'Módulos' });
    assert.equal(await page.eval(() => document.querySelector('#mods [data-module="debounce"] .mod-uses').title), 'Usado 4 vez(es): dbR em pong, dbL em pong, db1 em pong, db2 em pong');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});


uiTest('#7197 #7413 #7428 a Library module dropped on a multi-device project\'s FPGA: in its Modules, its source where it is; the Arduino refuses an HDL module; a module of no Library refused; Portuguese', () => env, async (page) => {
  const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
  delete fsm.generatedFile;
  await makeProject(env, { name: 'ModsSys', template: 'uart-avr', files: { 'lib/traffic.fsm.json': JSON.stringify(fsm, null, 2), 'src/stray.vhd': V('stray'), 'lib/extra.vhd': 'library ieee;\nuse ieee.std_logic_1164.all;\nentity extra is port (a : in std_logic; y : out std_logic); end extra;\narchitecture r of extra is begin y <= a; end r;\n' } });
  await page.openProject('ModsSys');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#mods .mod-row[data-module="extra"]') && document.querySelector('#hier .row[data-key$=":uno"]'), [], { what: 'the modules and the devices', timeout: 30000 });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await drop(page, 'extra', '#hier .row[data-key$=":uno"]');
    // (a microcontroller lists drawn modules only, #7413: an HDL module refused, said)
    await page.waitConsole(/extra: uno só lista módulos desenhados \(o seu código feito para os seus pinos\): um módulo em HDL vai para uma FPGA$/m);
    // (a drawn one listed: its code made for the Uno's pins in its build)
    await page.waitFor(() => document.querySelector('#mods .mod-row[data-module="traffic"]'), [], { what: 'the drawn module' });
    await drop(page, 'traffic', '#hier .row[data-key$=":uno"]');
    await page.waitConsole(/^traffic colocado em uno: os seus Módulos agora traffic$/m);
    await drop(page, 'extra', '#hier .row[data-key$=":fpga"]');
    await page.waitConsole(/^extra colocado em fpga: os seus Módulos agora extra$/m);
    // (a module of no Library, the bench's own in src/: refused, said, #7428)
    await page.waitFor(() => document.querySelector('#mods .mod-row[data-module="stray"]'), [], { what: 'the bench\'s module' });
    await drop(page, 'stray', '#hier .row[data-key$=":fpga"]');
    await page.waitConsole(/stray: não é um módulo da Biblioteca: um dispositivo só lista os da Biblioteca \(lib\/\); mova primeiro o seu ficheiro para lib\/$/m);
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

// #7393 #7394 #7395 #7396 #7397 #7398: the Modules' rows as the Hierarchy's (its twisty's place, its source type's icon), its
// source's own type alone, its count the instances a top uses, none of Silinx's own modules, its [Add Source]; Portuguese
uiTest('#7393-#7398 the Modules: rows as the Hierarchy\'s, its own type only, the instances used, no module of Silinx\'s, [Add Source]; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'ModsLook', template: 'traffic-fpga' });
  await page.openProject('ModsLook');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#mods .mod-row[data-module="traffic"]'), [], { what: 'the modules', timeout: 30000 });
  // (its twisty's place first, as a Hierarchy row's; its icon its Hierarchy row's: the state diagram's)
  assert.equal(await page.eval(() => document.querySelector('#mods .mod-row[data-module="traffic"]').firstElementChild.className), 'twisty');
  const ico = (sel) => page.eval((s) => document.querySelector(s)?.children[1]?.outerHTML, sel);
  assert.equal(await ico('#mods .mod-row[data-module="traffic"]'), await ico('#hier .row[data-module="traffic"]'));
  // (its source's own type alone: [FSM], no ⁞VHDL-93⁞)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#mods [data-module="traffic"] .badge')].map((b) => [b.textContent, b.classList.contains('base')])), [['FSM', true]]);
  // (its source's file after its badges, #7415: its drawing's for a drawn module, its HDL file's else, as its Hierarchy
  // row's "(file)": the same element and look)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#mods .mod-row')].map((r) => `${r.dataset.module} ${r.querySelector('.meta')?.textContent}`)),
    ['lamps (lamps.bool.json)', 'sevenseg (sevenseg.v)', 'timer (timer.vhd)', 'top (top.vhd)', 'traffic (traffic.fsm.json)']);
  const metaOf = (sel) => page.eval((q) => { const m = document.querySelector(q); const c = getComputedStyle(m); return [m.tagName, m.className, m.textContent, c.color, c.fontSize, m.previousElementSibling.className]; }, sel);
  assert.deepEqual(await metaOf('#mods .mod-row[data-module="traffic"] .meta'), await metaOf('#hier .row[data-module="traffic"] .meta'));
  // (its [Add Source] the device row's, #7412: the same element, class and look, right of its title as the device's is
  // right of its name; New Source)
  assert.deepEqual(await page.eval(() => [...document.querySelector('.mods-caption').children].map((c) => c.textContent)), ['▾', 'Modules', 'Add Source']);
  const sameTag = () => page.eval(() => {
    const mine = document.querySelector('.mods-caption .row-tags > .row-tag[data-tag=add]'), dev = document.querySelector('#hier .row-tags > .row-tag[data-tag=add]');
    const look = (b) => { const c = getComputedStyle(b); return [b.tagName, b.className, b.parentElement.className, b.textContent, c.backgroundColor, c.color, c.fontSize, c.fontWeight, c.textTransform, c.borderRadius]; };
    const left = (b) => b.getBoundingClientRect().left > b.parentElement.previousElementSibling.getBoundingClientRect().right;
    return { mine: look(mine), dev: look(dev), right: [left(mine), left(dev)], text: mine.innerText };
  });
  const t = await sameTag();
  assert.deepEqual(t.mine, t.dev);
  assert.deepEqual([t.right, t.text, t.mine[1], t.mine[2]], [[true, true], 'ADD SOURCE', 'row-tag', 'row-tags']);
  await page.click('.mods-caption [data-tag=add]');
  await page.waitDialog('Add Source');
  await page.dialogButton('Cancel');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('.mods-caption [data-tag=add]')?.textContent === 'Adicionar Fonte', [], { what: 'its button in Portuguese' });
    const p = await sameTag();
    assert.deepEqual([p.mine, p.right, p.text], [p.dev, [true, true], 'ADICIONAR FONTE']);
    // (a file's name not translated, #7415)
    assert.equal(await page.eval(() => document.querySelector('#mods .mod-row[data-module="traffic"] .meta').textContent), '(traffic.fsm.json)');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // (its count the instances a top uses: leaf in top twice, and once in orphan, which no top uses: ×2)
  await makeProject(env, { name: 'ModsUsed', top: 'top', files: {
    'xc3s250e/src/leaf.vhd': V('leaf'),
    'xc3s250e/src/top.vhd': V('top', 'u1 : entity work.leaf port map (a => a, y => open);\nu2 : entity work.leaf port map (a => a, y => y);'),
    'xc3s250e/src/orphan.vhd': V('orphan', 'u3 : entity work.leaf port map (a => a, y => y);') } });
  await page.openProject('ModsUsed');
  await page.waitFor(() => document.querySelector('#mods .mod-row[data-module="leaf"]'), [], { what: 'its modules', timeout: 30000 });
  assert.deepEqual(await mods(page), ['leaf ×2', 'orphan ×0', 'top ×0']);
  // (none of Silinx's own: the adder made for a schematic's ADD8, top_add, not listed)
  await makeProject(env, { name: 'ModsAdd', top: 'top', files: { 'xc3s250e/src/top.sch.json': JSON.stringify(adderDoc()) } });
  await page.openProject('ModsAdd');
  await page.waitFor(() => document.querySelector('#mods .mod-row[data-module="top"]'), [], { what: 'its module', timeout: 30000 });
  assert.deepEqual(await mods(page), ['top ×0']);
});
