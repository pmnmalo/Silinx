// UI (#6157, #6158): a module row's badges by the device its source belongs to: an FPGA its drawing, its gate-level
// schematic and its HDL; a design and simulation project its drawing and its schematic; a microcontroller's drawing its
// drawing and its program (C); a node that is no device (a processor board's shield) its drawing alone, its tip Open, its
// row the project's (the project is its bench, #6834), its menu the project's (no Set as Top Module, no View RTL
// Schematic), its drawing one row (not again as a file), no HDL file of it written (#6160).
// The Uno's, the Pico's, a System's FPGA node, a Circuit project, an FPGA single device project; no console warning; both
// interfaces (SILINX_UI_INTERFACE=ise).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the Design pane's rows: { 'label (meta)': [[badge, tip], …] } (the rows `want` names)
const badges = (page, want) => page.eval((ws) => Object.fromEntries([...document.querySelectorAll('#hier .row')]
  .map((r) => [`${r.querySelector('.lbl')?.textContent.trim()} ${r.querySelector('.meta')?.textContent.trim() || ''}`.trim(), [...r.querySelectorAll('.badge')].map((b) => [b.textContent, b.title])])
  .filter(([k]) => ws.includes(k))), want);
const labels = (page) => page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent.trim()));
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
async function open(page, spec, row) {
  await makeProject(env, spec);
  await page.openProject(spec.name);
  await page.leftTab('design');
  await page.waitFor((r) => [...document.querySelectorAll('#hier .row')].some((x) => `${x.querySelector('.lbl')?.textContent.trim()} ${x.querySelector('.meta')?.textContent.trim() || ''}`.trim() === r), [row], { what: row });
}
// a row's context menu's items
async function menu(page, label) {
  await page.treeRow('#hier', label, { right: true, exact: true });
  const items = await page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((i) => i.textContent.trim()); }, [], { what: 'the menu' });
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await page.waitFor(() => !document.querySelector('body > .menu-popup'), [], { what: 'the menu closed' });
  return items;
}
const FSM = JSON.stringify({ name: 'ctl', lang: 'vhdl', states: [{ id: 's0', name: 'S0', x: 100, y: 100 }, { id: 's1', name: 'S1', x: 300, y: 100 }], initial: 's0', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'led', width: 1 }],
  transitions: [{ from: 's0', to: 's1', cond: 'go' }, { from: 's1', to: 's0', cond: '' }], moore: { s1: { led: '1' } } });

uiTest('#6157 #6158 an Arduino\'s single device project: its shield [Circuit] alone (Open), one row (the project\'s, its bench, #6314, #6834), the project\'s menu; its state diagram [FSM] [C]', E, async (page) => {
  await open(page, { name: 'BadgesUno', template: 'blinky-arduino', files: { 'uno/ctl.fsm.json': FSM } }, 'BadgesUno (bench.circ.json)');
  assert.deepEqual(await badges(page, ['BadgesUno (bench.circ.json)', 'ctl (ctl.fsm.json)']), {
    'BadgesUno (bench.circ.json)': [['Circuit', 'Open']], 'ctl (ctl.fsm.json)': [['FSM', 'Open'], ['C', 'Generated from the state diagram']] });
  assert.ok(!(await labels(page)).includes('bench.circ.json'), 'its drawing one row');
  // (no HDL file of the shield written when the project opens, nor said, #6160)
  await page.waitFor(() => document.querySelectorAll('#console-log .ln').length > 0, [], { what: 'the console' });
  assert.ok(!(await page.eval(() => window.SilinxApp.S.fileTree)).includes('bench/bench.vhd'));
  assert.ok(!fs.existsSync(path.join(env.server.workspace, 'BadgesUno', 'bench', 'bench.vhd')));
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /shield.* generated from/.test(l))), []);
  const items = await menu(page, 'BadgesUno');   // (the project's menu, #6834)
  assert.ok(items.includes('Project Properties…') && !items.some((i) => /Top Module|RTL|Test Bench|Verify|Convert/.test(i)), items.join(' | '));
  assert.ok(!(await menu(page, 'ctl')).some((i) => /Top Module/.test(i)));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6157 #6158 a Pico\'s single device project: its shield [Circuit] alone, one row', E, async (page) => {
  await open(page, { name: 'BadgesPico', template: 'blinky-pico' }, 'BadgesPico (bench.circ.json)');
  assert.deepEqual(await badges(page, ['BadgesPico (bench.circ.json)']), { 'BadgesPico (bench.circ.json)': [['Circuit', 'Open']] });
  assert.ok(!(await labels(page)).includes('bench.circ.json'));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6157 an FPGA single device project (as before): a state diagram [FSM] [Schematic] [VHDL], its tip the base\'s; its menu Set as Top Module', E, async (page) => {
  await open(page, { name: 'BadgesFpga', template: 'traffic-fpga' }, 'u_fsm : traffic (traffic.fsm.json)');
  assert.deepEqual(await badges(page, ['u_fsm : traffic (traffic.fsm.json)']), { 'u_fsm : traffic (traffic.fsm.json)': [['FSM', 'Base: its HDL is generated from it'],
    ['Schematic', 'Its gate-level implementation: the state flip-flops and the logic in gates'], ['VHDL-2008', 'Generated from the state diagram']] });
  assert.ok((await menu(page, 'u_fsm : traffic')).includes('Set as Top Module'));
  assert.deepEqual(await problems(page), []);
});

uiTest('#6157 a Circuit project (as before): a state diagram [FSM] [Schematic], no HDL', E, async (page) => {
  await open(page, { name: 'BadgesCircuit', template: 'traffic-circuit' }, 'fsm : traffic (traffic.fsm.json)');
  assert.deepEqual(await badges(page, ['fsm : traffic (traffic.fsm.json)']), { 'fsm : traffic (traffic.fsm.json)': [['FSM', 'Open'], ['Schematic', 'Its gate-level implementation: the state flip-flops and the logic in gates']] });
  assert.deepEqual(await problems(page), []);
});

uiTest('#6157 a System\'s FPGA node (as before): its modules [VHDL]', E, async (page) => {
  await open(page, { name: 'BadgesSys', template: 'uart-avr' }, 'uart (uart.vhd)');
  assert.deepEqual(await badges(page, ['uart (uart.vhd)', 'button : debounce (debounce.vhd)']), { 'uart (uart.vhd)': [['VHDL-2008', 'Open']], 'button : debounce (debounce.vhd)': [['VHDL-2008', 'Open']] });
  assert.deepEqual(await problems(page), []);
});
