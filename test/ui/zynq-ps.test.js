// UI (#4686, part 2b): a Zynq board's processing system in the interface. A single device project on the Zybo Z7: New Source's
// PS Program (Zynq) (none on another board) writes ps/main.c, its starter, the project's `ps`; the Design pane shows
// its PS (Cortex-A9) with its program, which is no HLS module. A multi-device project's bench: a Zybo Z7's board part has its
// PS program in its Properties (none on another board), saved on the bench (its starter program the System editor's save
// wrote, the bench's does not yet); the node's row shows its PS; Check Bench's warnings; + PS UART (#4687) and its PS–PL register map (#4688) in its Properties. No
// warnings; Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { deviceFolders, oldSystemProject } from './old-system.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';
import { benchSaved } from './system-helpers.js';


let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const CED = '.doc:not([hidden]) .circuit-editor';
const BENCH = 'bench.circ.json';
const types = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map((e) => e.lastChild.textContent.trim()));
const rows = (page) => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent.trim()));
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
uiTest('#4686 a single device project on the Zybo Z7: Add Source\'s PS Program, its starter, the project\'s `ps`; the Design pane\'s PS; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ZyboPs', template: 'empty', board: 'basys3' });
  await page.openProject('ZyboPs');
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  assert.ok(!(await types(page)).includes('PS Program (Zynq)'), 'no PS program on the Basys 3');
  await page.eval(() => document.querySelector('.dlg-overlay .dlg-x').click());
  await makeProject(env, { name: 'ZyboPs2', template: 'empty', board: 'zybo-z7' });
  await page.openProject('ZyboPs2');
  await page.leftTab('design');
  await page.menu('Project', 'Add Source…');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'PS Program (Zynq)');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'main');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  // (New Source's line, after the project's save and reload: silinx.json written, not only the page's project)
  await page.waitConsole(/^Created PS Program \(Zynq\) 'zybo_z7\/ps\/main\.c'\.$/m);
  await page.waitFor(() => window.SilinxApp.S.fileTree.includes('zybo_z7/ps/main.c') && window.SilinxApp.S.project.ps === 'zybo_z7/ps/main.c', [], { what: 'ps/main.c, the project\'s PS program' });
  assert.match(await readWs(env, 'ZyboPs2', 'zybo_z7/ps/main.c'), /Hello from the Cortex-A9 of Digilent Zybo Z7/);
  // (on its device's bench part since format 5, #7892, not in silinx.json, #7951)
  assert.equal('ps' in JSON.parse(await readWs(env, 'ZyboPs2', 'silinx.json')), false);
  assert.deepEqual(JSON.parse(await readWs(env, 'ZyboPs2', 'bench.circ.json')).parts.filter((p) => p.ps).map((p) => [p.type, p.ps]), [['fpga-zybo-z7', 'zybo_z7/ps/main.c']]);
  // (the Design pane: the PS, its program under it; no HLS module of it)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'PS'), [], { what: 'the PS\'s row' });
  const r = await rows(page);
  assert.ok(r.includes('main.c') && !r.includes('main'), r.join(', '));
  assert.deepEqual(await problems(page), []);
  // in Portuguese: the type in New Source
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.menu('Projeto', 'Adicionar Fonte…');
  await page.waitDialog();
  assert.ok((await types(page)).includes('Programa do PS (Zynq)'));
  await page.eval(() => document.querySelector('.dlg-overlay .dlg-x').click());
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'zynq', nodes: [
  { id: 'zybo', kind: 'fpga', module: 'uart', board: 'zybo-z7', variant: '20', interfaces: [], x: 0, y: 0 },
  { id: 'b2', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', interfaces: [], x: 300, y: 0 },
], links: [] }, null, 2);
// a multi-device project of SYS (its document migrated onto its bench when it opens, #6477), its bench in the Circuit editor
async function openBench(page, name, files = {}) {
  await makeProject(env, { name, template: 'uart-fpga', files: { 'zynq.sys.json': SYS, ...files } });
  deviceFolders(env, name, 'basys2', JSON.parse(files['zynq.sys.json'] ?? SYS).nodes.map((n) => n.id));
  oldSystemProject(env, name);   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.leftTab('design');
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`) && window.Silinx.active?.circuitEditor?.getModel().parts.length === 2, [CED], { what: 'the bench in the Circuit editor' });
}
// a node's board part's Properties, its node's fields shown
async function select(page, node) {
  await page.eval((n) => { const ed = window.Silinx.active.circuitEditor; ed.select({ id: ed.getModel().parts.find((p) => p.label === n).id }); }, node);
  await page.waitFor((ed, n) => [...document.querySelectorAll(`${ed} .circ-selection .circ-lib-title`)].some((t) => t.textContent === `Device ${n}`), [CED, node], { what: `${node}'s properties` });
}
const part = (page, node) => page.eval((n) => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === n), node);
// a node setting's field (`prop`): its label, its value; null when the part has none
const nodeField = (page, prop) => page.eval((ed, k) => { const i = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop="${k}"]`); return i ? [i.closest('.asm-field').querySelector('span').textContent, i.value] : null; }, CED, prop);
const setNodeField = (page, prop, value) => page.eval((ed, k, v) => { const i = document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop="${k}"]`); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, CED, prop, value);
// Check Bench's lines (web/js/bench-open.js checkBench)
async function checkBench(page) {
  await page.eval((f) => import('/js/bench-open.js').then((m) => m.checkBench(f)), BENCH);
  await page.waitFor(() => /Process "Check Bench" (completed|failed)/.test(window.__console()), [], { what: 'Check Bench', timeout: 60000 });
  const ls = (await page.consoleText()).split('\n').map((l) => l.trim()).filter(Boolean);
  return ls.slice(ls.lastIndexOf('Started : "Check Bench" of bench.circ.json.'));
}

uiTest('#4686 a System\'s Zynq node: its PS program in its board part\'s Properties, saved; its row\'s PS; Portuguese', E, async (page) => {
  await openBench(page, 'ZynqSys');
  // (the Basys 2's node: no PS)
  await select(page, 'b2');
  assert.equal(await nodeField(page, 'ps'), null);
  await select(page, 'zybo');
  assert.deepEqual(await nodeField(page, 'ps'), ['PS program', '']);
  // in Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=ps]`)?.closest('.asm-field').querySelector('span').textContent === 'Programa do PS', [CED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await select(page, 'zybo');
  await setNodeField(page, 'ps', 'zybo/ps/main.c');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'zybo').ps === 'zybo/ps/main.c', [], { what: 'its PS program named' });
  // (saved on the bench: its starter program written, as the System editor's save wrote it, #6674)
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitConsole(/^bench\.circ\.json: zybo\/ps\/main\.c: the PS's starter program written$/m);
  assert.match(await readWs(env, 'ZynqSys', 'zybo/ps/main.c'), /Hello from the Cortex-A9/);
  for (let i = 0; i < 100 && !(await readWs(env, 'ZynqSys', BENCH)).includes('zybo/ps/main.c'); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await benchSaved(await readWs(env, 'ZynqSys', BENCH))).nodes.find((n) => n.id === 'zybo').ps, 'zybo/ps/main.c');
  // (the node's row: its PS; no HLS module of it)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'PS'), [], { what: 'the node\'s PS row' });
  const r = await rows(page);
  assert.ok(r.slice(r.indexOf('zybo'), r.indexOf('b2')).includes('PS'), r.join(', '));
  // (Check Bench: its two boards joined by nothing, #9258, with no pins yet; its PS program there)
  assert.deepEqual(await checkBench(page), ['Started : "Check Bench" of bench.circ.json.',
    'WARNING: zybo joins nothing: no link reaches it', 'WARNING: b2 joins nothing: no link reaches it',
    'WARNING: zybo: no constraints file zybo/constraints/uart.xdc yet: its module\'s ports are on no pin of its board (its I/O Pin Planning)',
    'WARNING: b2: no constraints file b2/constraints/uart.ucf yet: its module\'s ports are on no pin of its board (its I/O Pin Planning)',
    'Process "Check Bench" completed successfully with 4 warning(s)']);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// (#4687, part 4) a Zynq node's PS UART: + PS UART in its board part's Properties (none on a Basys 2's, none once it has
// one), its fields (its baud and frame; its MIO pins are its board's, not shown there), saved as the format has it;
// Portuguese
uiTest('#4687 a System\'s Zynq node: + PS UART, its fields, saved; none on a Basys 2\'s; Portuguese', E, async (page) => {
  await openBench(page, 'ZynqUart');
  const addButton = () => page.eval((ed) => document.querySelector(`${ed} .circ-selection .circ-add-ps-uart`)?.title ?? null, CED);
  await select(page, 'b2');
  assert.equal(await addButton(), null);
  await select(page, 'zybo');
  assert.equal(await addButton(), 'Add its processing system\'s UART: the board\'s USB serial port, for a serial terminal');
  // in Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-add-ps-uart`)?.title.startsWith('Acrescentar'), [CED], { what: 'Portuguese' });
    assert.equal(await addButton(), 'Acrescentar a UART do seu sistema de processamento: a porta série USB da placa, para um terminal série');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await select(page, 'zybo');
  await page.eval((ed) => { const b = document.querySelector(`${ed} .circ-selection .circ-add-ps-uart`); b.scrollIntoView({ block: 'center' }); b.click(); }, CED);   // (at the panel's foot)
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'zybo').interfaces ?? []).length === 1, [], { what: 'its PS UART' });
  await select(page, 'zybo');
  const fields = await page.eval((ed) => ({ head: [...document.querySelectorAll(`${ed} .circ-selection .circ-iface`)].map((x) => x.textContent),
    ins: [...document.querySelectorAll(`${ed} .circ-selection .circ-iface-in[data-iface=PS_UART1]`)].map((i) => [i.dataset.field, i.value]) }), CED);
  assert.deepEqual(fields, { head: ['PS UART PS_UART1'], ins: [['name', 'PS_UART1'], ['baud', '115200'], ['frame', '8N1']] });
  // (no second one; saved as the format has it)
  assert.equal(await addButton(), null);
  await page.eval(() => window.SilinxApp.saveAll());
  let m = null;
  for (let i = 0; i < 100 && !m?.nodes?.find((n) => n.id === 'zybo')?.interfaces?.length; i++) { m = (await benchSaved(await readWs(env, 'ZynqUart', BENCH))); await new Promise((r) => setTimeout(r, 100)); }
  assert.deepEqual(m.nodes.find((n) => n.id === 'zybo').interfaces, [{ name: 'PS_UART1', kind: 'uart', ps: true, baud: 115200, frame: '8N1' }]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// (#5896: a Zynq node's PS clocks, its CPU's and FCLK0, were the System editor's Properties; on the bench they are
// edit_circuit's set alone, not in the Circuit editor's Properties: test/zynq-ps-clocks.test.js and test/mcp-zynq-ps.test.js)

// (#4688, part 2b: a Zynq node's PS–PL register map, an AXI4-Lite .regs.json of its folder, in its Properties)
const MAP = JSON.stringify({ format: 'silinx-regmap', version: 1, name: 'cnt_regs', bus: 'axi', registers: [{ name: 'enable', addr: 0, width: 1, access: 'rw', reset: 0 }] }, null, 2);

uiTest('#4688 a System\'s Zynq node: its PS–PL register map in its board part\'s Properties, saved; none on another board; Portuguese', E, async (page) => {
  await openBench(page, 'ZynqMap', { 'zybo/cnt_regs.regs.json': MAP, 'b2/other.regs.json': MAP });
  await select(page, 'b2');
  assert.equal(await nodeField(page, 'psMap'), null, 'no map on the Basys 2');
  await select(page, 'zybo');
  assert.deepEqual(await nodeField(page, 'psMap'), ['PS register map', '']);
  await setNodeField(page, 'psMap', 'zybo/cnt_regs.regs.json');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'zybo').psMap === 'zybo/cnt_regs.regs.json', [], { what: 'its map chosen' });
  await page.eval(() => window.SilinxApp.saveAll());
  for (let i = 0; i < 100 && !(await readWs(env, 'ZynqMap', BENCH)).includes('psMap'); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await benchSaved(await readWs(env, 'ZynqMap', BENCH))).nodes.find((n) => n.id === 'zybo').psMap, 'zybo/cnt_regs.regs.json');
  assert.equal((await part(page, 'zybo')).psMap, 'zybo/cnt_regs.regs.json');
  // in Portuguese
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await select(page, 'zybo').catch(() => null);
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=psMap]`)?.closest('.asm-field').querySelector('span').textContent === 'Mapa de registos do PS', [CED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (the map has no problem: Check Bench's warnings only its nodes' unpinned)
  assert.deepEqual((await checkBench(page)).filter((l) => /register map/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// (the fields are a board's with a processing system, by its description, not by its name)
uiTest('#4692 a PYNQ-Z1\'s PS program, PS register map and PL function in its board part\'s Properties; none on the Basys 2', E, async (page) => {
  const sys = JSON.parse(SYS);
  Object.assign(sys.nodes[0], { id: 'pynq', board: 'pynq-z1', variant: undefined });
  await openBench(page, 'PynqPs', { 'zynq.sys.json': JSON.stringify(sys, null, 2) });
  const fields = async () => { const out = []; for (const k of ['ps', 'psMap', 'psFn']) out.push(await nodeField(page, k)); return out; };
  await select(page, 'b2');
  assert.deepEqual(await fields(), [null, null, null]);
  await select(page, 'pynq');
  assert.deepEqual(await fields(), [['PS program', ''], ['PS register map', ''], ['PL function', '']]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// (#9246: a Zynq device's program's function in the PL, its HLS source, in its Properties)
uiTest('#9246 a Zynq device\'s PL function in its board part\'s Properties, saved; none on another board; Portuguese', E, async (page) => {
  await openBench(page, 'ZynqFn', { 'zybo/gcd.c': 'int gcd(int a) { return a; }\n', 'zybo/ps/main.c': 'int main(void) { return 0; }\n' });
  await select(page, 'b2');
  assert.equal(await nodeField(page, 'psFn'), null, 'none on the Basys 2');
  await select(page, 'zybo');
  assert.deepEqual(await nodeField(page, 'psFn'), ['PL function', '']);
  await setNodeField(page, 'psFn', 'zybo/gcd.c');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'zybo').psFn === 'zybo/gcd.c', [], { what: 'its function chosen' });
  await page.eval(() => window.SilinxApp.saveAll());
  for (let i = 0; i < 100 && !(await readWs(env, 'ZynqFn', BENCH)).includes('psFn'); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal((await benchSaved(await readWs(env, 'ZynqFn', BENCH))).nodes.find((n) => n.id === 'zybo').psFn, 'zybo/gcd.c');
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await select(page, 'zybo').catch(() => null);
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection .circ-node-in[data-prop=psFn]`)?.closest('.asm-field').querySelector('span').textContent === 'Função na PL', [CED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (with no PS program nothing calls it: Check Bench's error; with one, nothing said of it)
  const said = async () => (await checkBench(page)).filter((l) => /PL function/.test(l));
  assert.deepEqual(await said(), ['ERROR: zybo: its PL function zybo/gcd.c has no PS program to call it']);
  await select(page, 'zybo');
  await setNodeField(page, 'ps', 'zybo/ps/main.c');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.label === 'zybo').ps === 'zybo/ps/main.c', [], { what: 'its program chosen' });
  assert.deepEqual(await said(), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// a row's tags: { its label: [its tags' texts] } (the rows that have some)
const rowTags = (page) => page.eval(() => Object.fromEntries([...document.querySelectorAll('#hier .row')].filter((r) => r.querySelector('.row-tags'))
  .map((r) => [r.querySelector('.lbl').textContent.trim(), [...r.querySelectorAll('.row-tag')].map((b) => b.textContent)])));
const clickTag = (page, label, tag) => page.eval((l, t) => [...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl')?.textContent.trim() === l).querySelector(`.row-tag[data-tag=${t}]`).click(), label, tag);
// the PS row's [Add Source] ▸ Import Files (#6417): its title, the files it takes, whether it has tabs (New Source
// too); cancelled
async function psImport(page) {
  await clickTag(page, 'PS', 'add');
  const title = await page.waitFor(() => document.querySelector('.dlg-overlay .dlg-title span')?.textContent, [], { what: 'the dialog' });
  const tabs = await page.eval(() => !!document.querySelector('.dlg-overlay .add-source-tabs'));
  if (tabs) await page.click('.dlg-overlay .add-source-tabs [data-tab=import]');
  await page.waitFor(() => document.querySelector('.dlg-overlay .add-source-import')?.hidden === false, [], { what: 'the Import Files tab' });
  const accept = await page.eval(() => document.querySelector('.dlg-overlay input[type=file]').accept);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  return { title, accept, tabs };
}

uiTest('#6100 #6417 the PS row\'s [Add Source]: a single device project\'s New Source (its PS Program chosen) and Import Files (its program\'s files into ps/); a Zynq node\'s beside others the same (#11686); Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ZyboImport', template: 'empty', board: 'zybo-z7', files: { 'ps/main.c': 'int main(void) { return 0; }\n' } });
  const pj = await env.server.api('GET', '/api/projects/ZyboImport');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/ZyboImport', { ...pj, ps: 'ps/main.c' });
  await page.openProject('ZyboImport');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'PS'), [], { what: 'the PS\'s row' });
  assert.deepEqual((await rowTags(page)).PS, ['Add']);
  assert.deepEqual(await psImport(page), { title: 'Add Source', accept: '.c,.h,.s,.S,.ld', tabs: true });
  // its New Source: its PS Program chosen
  await clickTag(page, 'PS', 'add');
  await page.waitDialog('Add Source');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .src-types .st.sel, .dlg-overlay .src-types .st[aria-selected=true]')?.lastChild.textContent.trim()), 'PS Program (Zynq)');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // a Zynq node beside others: the same (#11686)
  await makeProject(env, { name: 'ZynqImport', template: 'uart-fpga', files: { 'zynq.sys.json': SYS, 'zybo/ps/main.c': 'int main(void) { return 0; }\n' } });
  oldSystemProject(env, 'ZynqImport');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('ZynqImport');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'PS'), [], { what: 'the node\'s PS row' });
  assert.deepEqual((await rowTags(page)).PS, ['Add']);
  assert.deepEqual(await psImport(page), { title: 'Add Source', accept: '.c,.h,.s,.S,.ld', tabs: true });
  await clickTag(page, 'PS', 'add');
  await page.waitDialog('Add Source');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .src-types .st.sel, .dlg-overlay .src-types .st[aria-selected=true]')?.lastChild.textContent.trim()), 'PS Program (Zynq)');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => [...document.querySelectorAll('#hier .row-tag')].some((b) => b.textContent === 'Adicionar'), [], { what: 'Portuguese' });
    assert.deepEqual((await rowTags(page)).PS, ['Adicionar']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await problems(page), []);
});

// (#11686) the bench as its file has it: each device's PS program
const psOnDisk = async (name) => Object.fromEntries(JSON.parse(await readWs(env, name, BENCH)).parts.map((p) => [p.label, p.ps ?? null]));
// Add Source from the row of the device `node`, a PS Program named `name`
async function addPs(page, node, name) {
  await clickTag(page, node, 'add');
  await page.waitDialog('Add Source');
  await pickSourceType(page, 'PS Program (Zynq)');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.dialogButton('Finish');
}
uiTest('#11686 New Source\'s PS Program for a Zynq beside another device: offered there alone, its program set on the open bench, one Undo for both; a later one a file only; an unsaved bench refused; Portuguese', E, async (page) => {
  await openBench(page, 'ZynqBeside');
  await clickTag(page, 'b2', 'add');
  await page.waitDialog('Add Source');
  assert.ok(!(await types(page)).includes('PS Program (Zynq)'), 'none for the Basys 2');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // (its bench written too: one with unsaved changes is not written over, the dialog kept)
  await page.eval(() => { window.Silinx.active.dirty = true; });
  await addPs(page, 'zybo', 'main');
  await page.waitFor(() => document.querySelector('.dlg-overlay')?.textContent.includes('bench.circ.json has unsaved changes: save it first'), [], { what: 'the refusal' });
  assert.equal(await page.eval(() => window.SilinxApp.S.fileTree.includes('zybo/ps/main.c')), false);
  await page.eval(() => { window.Silinx.active.dirty = false; });
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitConsole(/^Created PS Program \(Zynq\) 'zybo\/ps\/main\.c'\.$/m);
  assert.match(await readWs(env, 'ZynqBeside', 'zybo/ps/main.c'), /Hello from the Cortex-A9 of Digilent Zybo Z7/);
  assert.deepEqual(await psOnDisk('ZynqBeside'), { zybo: 'zybo/ps/main.c', b2: null });
  // (the open bench shows it)
  await page.eval((f) => window.SilinxApp.openFile(f), BENCH);
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.getModel().parts.find((p) => p.label === 'zybo')?.ps === 'zybo/ps/main.c', [], { what: 'the open bench with its PS program' });
  // one Undo: the file and the setting; Redo: both back
  await page.menu('Edit', 'Undo Add Source');
  await page.waitConsole(/^Undo: Add Source\.$/m);   // (its settings put back too)
  await page.waitFor(() => !window.SilinxApp.S.fileTree.includes('zybo/ps/main.c'), [], { what: 'the program undone' });
  assert.deepEqual(await psOnDisk('ZynqBeside'), { zybo: null, b2: null });
  await page.menu('Edit', 'Redo Add Source');
  await page.waitConsole(/^Redo: Add Source\.$/m);
  await page.waitFor(() => window.SilinxApp.S.fileTree.includes('zybo/ps/main.c'), [], { what: 'the program again' });
  assert.deepEqual(await psOnDisk('ZynqBeside'), { zybo: 'zybo/ps/main.c', b2: null });
  // a later one: its file only
  await addPs(page, 'zybo', 'blink');
  await page.waitNoDialog();
  await page.waitConsole(/^Created PS Program \(Zynq\) 'zybo\/ps\/blink\.c'\.$/m);
  assert.deepEqual(await psOnDisk('ZynqBeside'), { zybo: 'zybo/ps/main.c', b2: null });
  // in Portuguese: the type
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await clickTag(page, 'zybo', 'add');
    await page.waitDialog();
    assert.ok((await types(page)).includes('Programa do PS (Zynq)'));
    await page.eval(() => document.querySelector('.dlg-overlay .dlg-x').click());
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
uiTest('#11686 a Zynq alone, from its row\'s [Add]: the same, one Undo for the program and its setting', E, async (page) => {
  await makeProject(env, { name: 'ZynqLone', template: 'empty', board: 'zybo-z7' });
  await page.openProject('ZynqLone');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'Zybo Z7'), [], { what: 'its row' });
  await addPs(page, 'Zybo Z7', 'main');
  await page.waitNoDialog();
  await page.waitConsole(/^Created PS Program \(Zynq\) 'zybo_z7\/ps\/main\.c'\.$/m);
  assert.deepEqual(await psOnDisk('ZynqLone'), { zybo_z7: 'zybo_z7/ps/main.c' });
  await page.menu('Edit', 'Undo Add Source');
  await page.waitConsole(/^Undo: Add Source\.$/m);   // (its settings put back too)
  await page.waitFor(() => !window.SilinxApp.S.fileTree.includes('zybo_z7/ps/main.c'), [], { what: 'the program undone' });
  assert.deepEqual(await psOnDisk('ZynqLone'), { zybo_z7: null });
  assert.deepEqual(await problems(page), []);
});
uiTest('#11686 the PS row\'s Import Files beside another device: the first .c its program on the open bench, one Undo for the files and the setting; an unsaved bench refused', E, async (page) => {
  await openBench(page, 'ZynqImp');
  const files = ['led.h', 'app.c', 'led.c'].map((f) => path.join(os.tmpdir(), `silinx-${process.pid}-${f}`)), names = files.map((f) => `zybo/ps/${path.basename(f)}`);
  for (const f of files) fs.writeFileSync(f, '/* imported */\n');
  try {
    await clickTag(page, 'PS', 'add');
    await page.waitDialog('Add Source');
    await page.click('.dlg-overlay .add-source-tabs [data-tab=import]');
    await page.setFiles('.dlg-overlay input[type=file]', files);
    await page.eval(() => { window.Silinx.active.dirty = true; });
    await page.dialogButton('Finish');
    await page.waitFor(() => document.querySelector('.dlg-overlay')?.textContent.includes('bench.circ.json has unsaved changes: save it first'), [], { what: 'the refusal' });
    await page.eval(() => { window.Silinx.active.dirty = false; });
    await page.dialogButton('Finish');
    await page.waitNoDialog();
    await page.waitConsole(/^Added 3 source file\(s\)\.$/m);
    assert.deepEqual(await psOnDisk('ZynqImp'), { zybo: names[1], b2: null });
    await page.menu('Edit', 'Undo Add Source');
  await page.waitConsole(/^Undo: Add Source\.$/m);   // (its settings put back too)
    await page.waitFor((ns) => !ns.some((n) => window.SilinxApp.S.fileTree.includes(n)), [names], { what: 'the files undone' });
    assert.deepEqual(await psOnDisk('ZynqImp'), { zybo: null, b2: null });
    assert.deepEqual(await problems(page), []);
  } finally { for (const f of files) fs.rmSync(f, { force: true }); }
});
