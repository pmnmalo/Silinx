// A multi-device project's VHDL-93 FPGA in a VHDL-2008 project (#7723, #7727, after #7710): the MCP's new_source makes a
// drawing under it in VHDL-93 (its model no VHDL-2008 standard, no language of its own, its HDL no process(all); the
// console's line names VHDL-93), and the project opened (core/drawing-sync.js checkDrawings, as the interface's opening
// and every flow run it) then a flow (check_syntax) leave it in VHDL-93: no longer put in the project's VHDL-2008. Its
// device in VHDL-2008 instead: the drawing put in it ("its device's"), process(all). A device of no language of its own:
// the project's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { BENCH_PATH } from '../core/system-doc.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-device-standard-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const D = await import('../server/drawing-sync.js');
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const PN = 'fpga/ctl.fsm.json', HDL = 'fpga/ctl.vhd';
// (a drawing with processes: the FSM Wizard's 4-state counter, its HDL VHDL-2008's process(all) or VHDL-93's lists)
const FSM = { type: 'fsm', name: 'ctl', node: 'fpga', template: 'counter', template_params: { n: 4 } };
// the project `name`'s FPGA (its bench's part fpga) in the language `lang` ('vhdl-93', 'vhdl-2008'; null: none of its own)
async function fpgaIn(name, lang) {
  const b = JSON.parse(await P.readFile(name, BENCH_PATH));
  const f = b.parts.find((p) => p.label === 'fpga');
  delete f.lang; delete f.vhdlStandard;
  if (lang) { f.lang = 'vhdl'; if (lang === 'vhdl-2008') f.vhdlStandard = '2008'; }
  await P.writeFile(name, BENCH_PATH, JSON.stringify(b, null, 2));
}
const model = async (name) => JSON.parse(await P.readFile(name, PN));
const processAll = async (name) => /process\s*\(\s*all\s*\)/i.test(await P.readFile(name, HDL));

test('#7727 #7723 new_source under a VHDL-93 FPGA in a VHDL-2008 project: VHDL-93; opened, then a flow: still VHDL-93', async () => {
  await ok('new_project_from_example', { name: 'p93', example: 'uart-fpga-pico' });
  assert.equal((await P.readProject('p93')).vhdlStandard, '2008');
  await fpgaIn('p93', 'vhdl-93');
  const r = await ok('new_source', { project: 'p93', ...FSM });
  assert.match(r.text.split('\n')[0], new RegExp(`^Created .*'${PN}'\\.$`));
  assert.deepEqual([(await model('p93')).vhdlStandard, (await P.readProject('p93')).sourceLanguage?.[PN]], [undefined, undefined]);
  assert.equal(await processAll('p93'), false);
  // (opened: the drawings checked, not put in the project's VHDL-2008)
  const opened = await D.checkDrawings(P, 'p93');
  assert.ok(!opened.messages.some((m) => /is in VHDL-2008/.test(m)), opened.messages.join('\n'));
  assert.equal((await model('p93')).vhdlStandard, undefined);
  // (a flow: its drawings checked again)
  await call('check_syntax', { project: 'p93' });
  await D.checkDrawings(P, 'p93');
  assert.deepEqual([(await model('p93')).vhdlStandard, await processAll('p93')], [undefined, false]);
  // a module under it by new_source: its "Created" line names VHDL-93
  assert.equal((await ok('new_source', { project: 'p93', type: 'module', name: 'glue', node: 'fpga' })).text.split('\n')[0], 'Created Module (HDL) (VHDL-93) \'fpga/glue.vhd\'.');
});

test('#7723 the FPGA in VHDL-2008, its drawing of before #6820 put in it ("its device\'s"); one of no language of its own: the project\'s', async () => {
  await ok('new_project_from_example', { name: 'p08', example: 'uart-fpga-pico' });
  await P.updateProject('p08', (p) => { delete p.vhdlStandard; return p; });   // (the project's VHDL-93)
  await fpgaIn('p08', 'vhdl-93');
  await ok('new_source', { project: 'p08', ...FSM });
  assert.equal((await model('p08')).vhdlStandard, undefined);
  // (its device in VHDL-2008: opened, the drawing put in it)
  await fpgaIn('p08', 'vhdl-2008');
  const r = await D.checkDrawings(P, 'p08');
  assert.ok(r.messages.includes(`${PN} is in VHDL-2008, its device's: its HDL made in it (process(all))`), r.messages.join('\n'));
  assert.deepEqual([(await model('p08')).vhdlStandard, await processAll('p08')], ['2008', true]);
  // (a device of no language of its own, in a VHDL-2008 project: the project's)
  await ok('new_project_from_example', { name: 'pdef', example: 'uart-fpga-pico' });
  await fpgaIn('pdef', null);
  await ok('new_source', { project: 'pdef', ...FSM });
  assert.equal((await model('pdef')).vhdlStandard, '2008');
});
