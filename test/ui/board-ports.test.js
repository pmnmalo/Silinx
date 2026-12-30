// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8356, core/board-constraints.js): a port on a part of its kind, or on none. Design Properties onto the Nexys3 with
// Update Constraints declined: the console says clock-fpga's Basys2 pins on its VGA connector's, its PS/2's and its
// buttons' pins; the bench's Check says each at the board part, and Show inside draws them as the constraints have them.
// New Project from clock-fpga on the Spartan-3E Starter Kit: its display on its headers (#8997), nothing said; Show inside wires
// its four buttons; its Check no warning; on the GateMate EVB + VGA, its display left unconnected, said. In Portuguese too: the same lines translated.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const KEPT = 'WARNING: nexys3/constraints/digital_clock.ucf puts 6 port(s) on parts of the Digilent Nexys3 of another kind: clk on B8, its BTN0, not a clock; led<2> on P7, its VGA_VSYNC, not an LED; seg<3> on N11, its LED5, not a display\'s segment; seg<5> on L13, its PS2_MOUSE_CLK, not a display\'s segment; an<2> on M13, its DP, not a digit\'s anode; an<3> on K14, its PS2_MOUSE_DATA, not a digit\'s anode: its pins are another board\'s (Update Constraints, or I/O Pin Planning)';
const OTHER = 'its constraints are another board\'s (Update Constraints, or I/O Pin Planning)';
const CHECK = ['an<2> on M13, its DP, not a digit\'s anode', 'an<3> on K14, its PS2_MOUSE_DATA, not a digit\'s anode', 'clk on B8, its BTN0, not a clock', 'led<2> on P7, its VGA_VSYNC, not an LED',
  'seg<3> on N11, its LED5, not a display\'s segment', 'seg<5> on L13, its PS2_MOUSE_CLK, not a display\'s segment'].map((x) => `WARNING: nexys3 (Digilent Nexys3): ${x}: ${OTHER}`);
const EVB = 'WARNING: gatemate_evb_vga/constraints/digital_clock.ccf: the Cologne Chip GateMate FPGA Evaluation Board + VGA has no part for seg<0..6>, an<0..3>, dp: left unconnected (I/O Pin Planning puts them on a connector\'s pins)';

// the bench open, Show inside on, its chip's wires by their I/O: their tips
async function openInside(page) {
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  if (!await page.eval((ed) => document.querySelector(`${ed} .circ-inside input`).checked, ED)) await page.click(`${ED} .circ-inside input`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`).length > 0, [ED], { what: 'the chip\'s wires', timeout: 30000 });
  return page.eval((ed) => Object.fromEntries([...document.querySelectorAll(`${ed} .circ-board-chip .circ-chip-wire`)].map((w) => [w.dataset.io, w.querySelector('title').textContent])), ED);
}
// the bench's Check: its lines
async function check(page) {
  const n = (await lines(page)).length;
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" (completed|failed)/.test(l.textContent)), [], { what: 'Check' });
  return (await lines(page)).slice(n).filter((l) => /^(ERROR|WARNING|Process)/.test(l));
}
// Design Properties: another board, Update Constraints declined
async function otherBoard(page, board) {
  await page.menu('Project', 'Design Properties…');
  await page.waitDialog('Design Properties');
  await page.fill('.dlg-overlay select', board, { index: 0 });
  await page.dialogButton('OK');
  await page.waitDialog('Update Constraints');
  await page.dialogButton('No');
  await page.waitNoDialog();
}

uiTest('#8356 Design Properties onto the Nexys3, its Basys2 constraints kept: said by the console and the bench\'s Check, drawn as they are', E, async (page) => {
  await makeProject(env, { name: 'Kept8356', template: 'clock-fpga' });
  await page.openProject('Kept8356');
  await otherBoard(page, 'nexys3');
  await page.waitFor((l) => window.__console().split('\n').includes(l), [KEPT], { what: 'the console\'s warning' });
  const wires = await openInside(page);
  assert.equal(wires.VGA_VSYNC, 'led<2>: P7 → VGA_VSYNC');
  assert.deepEqual(await check(page), [...CHECK, 'Process "Check Circuit" completed successfully with 6 warning(s)']);
}, { timeout: 180000 });

async function newClock(page, name, board) {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', 'clock-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', board, { index: 1 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
}

uiTest('#8356 New Project from clock-fpga on the Spartan-3E Starter Kit: its display on its headers, its four buttons wired, no warning by its Check; on a board with no pin for the display, left unconnected, said', E, async (page) => {
  await newClock(page, 'S3e8356', 's3e-starter');
  const wires = await openInside(page);
  assert.deepEqual(['BTN_EAST', 'BTN_NORTH', 'BTN_SOUTH', 'BTN_WEST'].map((b) => wires[b]), ['btn<0>: H13 → BTN_EAST', 'btn<1>: V4 → BTN_NORTH', 'btn<2>: K17 → BTN_SOUTH', 'btn<3>: D18 → BTN_WEST']);
  assert.deepEqual(['J1_1', 'J2_4', 'J4_1', 'J4_4'].map((b) => wires[b]), ['seg<0>: B4 → J1_1', 'an<0>: F7 → J2_4', 'an<1>: D7 → J4_1', 'dp: E8 → J4_4']);
  assert.deepEqual(Object.keys(wires).filter((k) => /^(RS232|VGA|PS2)/.test(k)), []);
  assert.deepEqual(await check(page), ['Process "Check Circuit" completed successfully']);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await newClock(page, 'Evb8356', 'gatemate-evb-vga');
  await page.waitFor((l) => window.__console().split('\n').includes(l), [EVB], { what: 'the console\'s warning', timeout: 30000 });
}, { timeout: 180000 });

uiTest('#8356 in Portuguese: the console\'s and the Check\'s lines translated', E, async (page) => {
  await makeProject(env, { name: 'Pt8356', template: 'clock-fpga' });
  await page.openProject('Pt8356');
  await otherBoard(page, 'nexys3');
  await page.waitFor((l) => window.__console().split('\n').includes(l), [KEPT], { what: 'the console\'s warning' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    // (the console's lines as they show in Portuguese: their tag kept, their text translated)
    const pt = (l) => page.eval(async (x) => { const { t, lateDictionaries } = await import('/js/i18n.js'); await lateDictionaries; return t(x); }, l.replace(/^WARNING: /, ''));
    assert.equal(await pt(KEPT), 'nexys3/constraints/digital_clock.ucf põe 6 porto(s) em peças da Digilent Nexys3 de outro tipo: clk em B8, a sua BTN0, não um relógio; led<2> em P7, a sua VGA_VSYNC, não um LED; seg<3> em N11, a sua LED5, não um segmento de um mostrador; seg<5> em L13, a sua PS2_MOUSE_CLK, não um segmento de um mostrador; an<2> em M13, a sua DP, não o ânodo de um dígito; an<3> em K14, a sua PS2_MOUSE_DATA, não o ânodo de um dígito: os seus pinos são de outra placa (Atualizar Restrições, ou Planeamento de Pinos de E/S)');
    assert.equal(await pt(CHECK[3]), 'nexys3 (Digilent Nexys3): led<2> em P7, a sua VGA_VSYNC, não um LED: as suas restrições são de outra placa (Atualizar Restrições, ou Planeamento de Pinos de E/S)');
    assert.equal(await pt(EVB), 'gatemate_evb_vga/constraints/digital_clock.ccf: a Cologne Chip GateMate FPGA Evaluation Board + VGA não tem peça para seg<0..6>, an<0..3>, dp: deixados sem ligação (o Planeamento de Pinos de E/S põe-nos nos pinos de um conector)');
    // (the bench's Check in Portuguese: its six warnings)
    await openInside(page);
    const c = await page.eval(() => { document.querySelector('.doc:not([hidden]) .circ-check').click(); return true; });
    assert.ok(c);
    await page.waitFor(() => window.__console().split('\n').some((l) => /nexys3 \(Digilent Nexys3\): led<2> em P7, a sua VGA_VSYNC, não um LED: as suas restrições são de outra placa/.test(l)), [], { what: 'the Check\'s line in Portuguese' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
}, { timeout: 180000 });
