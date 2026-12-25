// UI (#8949): the editors' right-click menus (the schematic's canvas, the truth table's columns, SSim's waves, names,
// objects and instances, I/O Pin Planning's pins, the bench's Cable on a board) and the toolbars test/ui/mcp-parity-surfaces.test.js
// did not reach (the register map's, the Symbol Editor's, I/O Pin Planning's, the FPGA View's) have their MCP tools or their
// reason in core/mcp-parity-surfaces.js (#2674), as the menu bar's, the Design pane's rows' and the other toolbars' do: an item
// the table does not know fails, so a new one gets its tool or its reason.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupUi, uiTest, makeProject } from './harness.js';
import { toolbarItems, menuItems } from './parity-walk.js';
import { cableTool } from './bench-view.js';
import { SURFACE_PARITY } from '../../core/mcp-parity-surfaces.js';
import * as P from '../../server/projects.js';

let env;
let handle;
before(async () => {
  env = await setupUi();
  // (the MCP on the UI server's workspace, as test/ui/board-constraints-parity.test.js reaches it)
  if (env.server?.workspace) {
    process.env.SILINX_WORKSPACE = env.server.workspace;
    ({ handle } = await import('../../server/mcp.js'));
  }
});
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const D = '.doc:not([hidden])';

// an item that holds a name: the net of a pin's menu, a module of the FPGA View's colours, as `*`
const generic = (a) => a.replace(/^(Pin Planning > Menu > Remove) \S+ (from its pin)$/, '$1 * $2').replace(/^(FPGA View > ⋮ > Colour by) > .+$/, '$1 > *')
  .replace(/^(Text > Menu > (?:Language Templates|Device Primitives|Instantiate module)) > .+$/, '$1 > *').replace(/^(Text > Menu > Open) .+$/, '$1 *');
const known = (seen, what) => {
  const unknown = [...seen].map(generic).filter((a) => !SURFACE_PARITY[a]);
  assert.deepEqual(unknown, [], `${what} with neither a tool nor a reason in core/mcp-parity-surfaces.js:\n${unknown.join('\n')}`);
};
const opened = (page, sel, what) => page.waitFor((s) => document.querySelector(s), [`${D} ${sel}`], { what, timeout: 60000 });

uiTest('#8949 the editors\' right-click menus have their MCP tools or their reason: schematic, truth table, SSim, I/O Pin Planning, Cable', E, async (page) => {
  await makeProject(env, { name: 'Menus', template: 'lock-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('Menus');
  const seen = new Set();
  // (the schematic's canvas: a symbol's, a wire's, a marker's, a net name's menu)
  await page.eval(() => window.SilinxApp.openFile('basys2/src/sync.sch.json'));
  await opened(page, '.se-toolbar', 'the schematic');
  for (const a of await menuItems(page, 'Schematic', ['svg [data-kind="sym"]', 'svg [data-kind="wire"]', 'svg [data-kind="io"]', 'svg [data-kind="marker"]', 'svg [data-kind="label"]', 'svg [data-kind="net"]'])) seen.add(a);
  // (the truth table's columns: an input's, an output's)
  await page.eval(() => window.SilinxApp.openFile('basys2/src/digit_ok.bool.json'));
  await opened(page, '.tt-toolbar', 'the truth table');
  for (const a of await menuItems(page, 'Truth table', ['th.tt-col[data-kind="inputs"]', 'th.tt-col[data-kind="outputs"]'])) seen.add(a);
  // (I/O Pin Planning: its pins' menus, a pin with a net)
  await page.eval(async () => (await import('/js/impl-views.js')).openPinPlanner());
  await opened(page, '.pp-bar', 'I/O Pin Planning');
  for (const a of await menuItems(page, 'Pin Planning', ['.pp-target.used', '.pp-on'])) seen.add(a);
  // (SSim after the test bench's simulation: its names', waves', objects' and instances' menus)
  await page.setView('sim');
  await page.treeRow('#hier', 'tb_lock');
  await page.treeRow('#procs', 'Simulate Behavioral Model', { dbl: true, exact: true });
  await page.waitFor(() => document.querySelector('#task-sim-host .isim-objs tbody tr')?.getClientRects().length > 0, [], { what: 'SSim\'s objects', timeout: 120000 });
  for (const a of await menuItems(page, 'ISim', ['.isim-names', '.isim-waves', '.isim-objs tbody tr', '.isim-tree li, .isim-tree .row, .isim-tree [class*=node]'], { root: '#task-sim-host' })) seen.add(a);
  await page.setView('impl');
  known(seen, 'right-click menu items');
  for (const a of ['Schematic > Menu > Rename…', 'Truth table > Menu > Rename Input…', 'ISim > Menu > Add to Wave Window', 'ISim > Menu > Force Constant...']) assert.ok(seen.has(a), `${a} not reached (${seen.size} items: ${[...seen].join(', ')})`);
}, { timeout: 300000 });

uiTest('#10605 the text editor\'s right-click menu has its MCP tools or its reason: a VHDL and a Verilog source, a drawing\'s generated HDL, a C source, a constraints file', E, async (page) => {
  await makeProject(env, { name: 'TextMenus', template: 'lock-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('TextMenus');
  const seen = new Set();
  for (const f of ['basys2/src/debounce.vhd', 'basys2/src/sevenseg.v', 'basys2/src/sync.vhd', 'basys2/src/penalty.c', 'basys2/constraints/top.ucf']) {
    await page.eval((p) => window.SilinxApp.openFile(p), f);
    await opened(page, '.cm-content', f);
    const items = await menuItems(page, 'Text', ['.cm-content']);
    assert.ok(items.length, `${f}: its menu reached`);
    for (const a of items) seen.add(a);
  }
  known(seen, 'the text editor\'s right-click menu items');
  for (const a of ['Rename Symbol…', 'Quick Fix…', 'Format Document', 'I/O Pin Planning']) assert.ok(seen.has(`Text > Menu > ${a}`), `${a} not reached (${[...seen].join(', ')})`);
}, { timeout: 300000 });

uiTest('#8949 the bench\'s Cable on a board: its interfaces\' menu has its MCP tools', E, async (page) => {
  await makeProject(env, { name: 'Cables', template: 'uart-two-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('Cables');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await cableTool(page);
  const seen = new Set(await menuItems(page, 'Circuit > Cable', ['.circ-canvas [data-id=F1]'], { click: true }));
  known(seen, 'the Cable\'s menu items');
  assert.ok(seen.size, 'the Cable\'s menu reached');
}, { timeout: 300000 });

uiTest('#8949 the register map\'s, the Symbol Editor\'s, I/O Pin Planning\'s and the FPGA View\'s toolbars have their MCP tools or their reason', E, async (page) => {
  await makeProject(env, { name: 'Regs', template: 'regs-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('Regs');
  const seen = new Set();
  await page.eval(async () => (await import('/js/drawings-regs.js')).openRegs('fpga/pwm_regs.regs.json'));
  await opened(page, '.regs-header', 'the register map');
  for (const a of await toolbarItems(page, 'Register map')) seen.add(a);
  // (a module's symbol, made by the MCP's edit_symbol as the Symbol Editor saves it)
  await makeProject(env, { name: 'Syms', template: 'traffic-fpga' });
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'edit_symbol', arguments: { project: 'Syms', module: 'traffic', pins: [{ name: 'phase', side: 'N' }] } } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  await page.openProject('Syms');
  await page.eval(async () => (await import('/js/symbol-doc.js')).openSymbol('basys2/src/traffic.sym.json'));
  await opened(page, '.sy-toolbar', 'the Symbol Editor');
  for (const a of await toolbarItems(page, 'Symbol')) seen.add(a);
  await page.eval(async () => (await import('/js/impl-views.js')).openPinPlanner());
  await opened(page, '.pp-bar', 'I/O Pin Planning');
  for (const a of await toolbarItems(page, 'Pin Planning')) seen.add(a);
  // (the FPGA View, on a routed design: the XDL fixture in the build folder, as test/ui/fpgaview.test.js puts it)
  await makeProject(env, { name: 'Fv', template: 'gates-fpga' });
  const build = path.join(P.projectDir('Fv'), 'build');
  await fs.mkdir(build, { recursive: true });
  await fs.writeFile(path.join(build, 'gates.ncd'), 'NCD');
  const old = new Date(Date.now() - 60000);
  await fs.utimes(path.join(build, 'gates.ncd'), old, old);
  for (const f of ['top.xdl', 'device.xdlrc']) await fs.copyFile(path.join(ROOT, 'packages', 'silinx-fpga', 'test', 'fixtures', 'fpga', f), path.join(build, f === 'top.xdl' ? 'gates.xdl' : f));
  await page.openProject('Fv');
  await page.eval(async () => window.SilinxApp.openFpgaView?.() ?? (await import('/js/impl-views.js')).openFpgaView());
  await opened(page, '.fv-site', 'the FPGA View');
  for (const a of await toolbarItems(page, 'FPGA View')) seen.add(a);
  known(seen, 'toolbar and ⋮ menu items');
  for (const a of ['Register map > Header', 'Pin Planning > Check']) assert.ok(seen.has(a), `${a} not reached (${seen.size} items: ${[...seen].join(', ')})`);
}, { timeout: 300000 });
