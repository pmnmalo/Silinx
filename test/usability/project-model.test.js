// Usability (#9253, area A): today's project model as a person goes through it (docs/PROJECT.md, #6906, #7189, #7200):
// File ▸ New Project…'s three starts, a Circuit (its bench, a breadboard and its supply, no device), a Single device of a
// processor board (a Raspberry Pi Pico: its folder, its starter program, its device renamed in its Properties, the
// folder with it) and Multi-device (an empty bench, an FPGA board and an Arduino placed from its Parts panel, each its
// row and its folder, one deleted from its row, Undo, Redo); the uart-two-fpga example's Library (lib/) and its devices:
// a version saved, a module moved to the Library (Undo, Redo), a Library module's local copy made in a device, a device
// changed for another board (a Spartan-6's), the version restored (the project as it was). After every step the Design
// pane's every row, the project's files and sources, the bench's devices and cables (lib/bench-project.js), the
// console's lines exactly, no warning nor error. In Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { BenchSession } from './lib/bench-project.js';

const FILE = 'test/usability/project-model.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const had = BenchSession.had;
// (Check Bench's, as the bench is drawn: a device of a bench of several with no cable, #7925)
const ALONE = (id, board) => `WARNING:Circuit - "bench.circ.json": ${id} (${board}) joins nothing`;
const BOTH = [ALONE('F1', 'Digilent Basys2'), ALONE('A1', 'Arduino Uno')];

uiTest('usability: project model: New Project as a Circuit, as a Pico, as Multi-device (an FPGA and an Arduino placed, one deleted, Undo, Redo)', E, async (page) => {
  await page.setViewport(1440, 900);
  const s = new BenchSession(page, env, { file: FILE, title: 'project model: starts' });
  await s.start();
  // a Circuit: its bench open, no device, no source
  await s.act('New Project: Circuit', { name: 'UsabCirc' }, () => s.a.newProject({ start: 'circuit', name: 'UsabCirc' }), {
    want: { rows: ['UsabCirc [Circuit*]'], tree: ['bench.circ.json'], files: [], devices: [], cables: [], top: '', active: 'circ:bench.circ.json' },
    lines: ['Project "UsabCirc" opened (no device on its bench).'],
  });
  // a single device, a Raspberry Pi Pico: its folder, its starter program open, its device the top
  await s.act('New Project: Single device', { name: 'UsabPico', type: 'rp2040' }, () => s.a.newProject({ start: 'single', name: 'UsabPico', type: 'rp2040' }), {
    want: { rows: ['UsabPico [Circuit*]', '  ▲pico [MicroPython] (Raspberry Pi Pico)', '    main.py'], tree: ['bench.circ.json', 'pico/main.py'], files: [], devices: ['pico:pico'], cables: [], active: 'file:pico/main.py' },
    lines: ['Project "UsabPico" opened (the Raspberry Pi Pico board).', "Single device project 'UsabPico' made for the Raspberry Pi Pico: its firmware pico/main.py, which blinks its LED."],
  });
  // Multi-device: an empty bench; a Basys2 (a lone FPGA's row: its board's short name, its device), then an Arduino Uno
  // (each device's row its name, its board)
  await s.act('New Project: Multi-device', { name: 'UsabMulti' }, () => s.a.newProject({ start: 'multi', name: 'UsabMulti' }), {
    want: { rows: ['UsabMulti [Circuit*]'], tree: ['bench.circ.json'], devices: [], active: 'circ:bench.circ.json' },
    lines: ['Project "UsabMulti" opened (no device on its bench).'],
  });
  await s.act('Parts ▸ Boards: Basys2', { at: [5, 5] }, () => s.a.placeBoard('fpga-basys2', 5, 5, 'basys2', { lone: true }), {
    want: { rows: ['UsabMulti [Circuit*]', '  Basys2 [VHDL-93] (xc3s250e-4-cp132)'], tree: ['bench.circ.json'], devices: ['basys2:fpga-basys2'] },
    lines: ['bench.circ.json: basys2: on the bench, its Digilent Basys2 (F1, labelled basys2)', 'UsabMulti: on its bench now: Digilent Basys2 (basys2).',
      'its folder basys2/, its constraints file basys2/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)'],
  });
  const two = await s.act('Parts ▸ Boards: Arduino Uno', { at: [40, 5] }, () => s.a.placeBoard('arduino-uno', 40, 5, 'uno'), {
    want: { rows: ['UsabMulti [Circuit*]', '  basys2 [VHDL-93] (Digilent Basys2)', '  uno [C] (Arduino Uno)'], devices: ['basys2:fpga-basys2', 'uno:arduino-uno'] },
    lines: ['bench.circ.json: uno: on the bench, its Arduino Uno (A1, labelled uno)', 'UsabMulti: on its bench now: Digilent Basys2 (basys2), Arduino Uno (uno).'],
    warnings: BOTH,
  });
  const one = await s.act('Delete', { row: 'uno' }, () => s.a.deleteDevice('uno'), {
    want: { rows: ['UsabMulti [Circuit*]', '  Basys2 [VHDL-93] (xc3s250e-4-cp132)'], devices: ['basys2:fpga-basys2'] },
    // (no source in its folder: no question, nothing said, #7570)
    lines: [],
  });
  await s.act('Edit ▸ Undo', {}, () => s.a.editMenu('Undo'), { want: had(two), lines: ['Undo: Delete uno.'], warnings: BOTH });
  await s.act('Edit ▸ Redo', {}, () => s.a.editMenu('Redo'), { want: had(one), lines: ['Redo: Delete uno.'] });
}, { timeout: 300000 });

// a single processor device renamed in its Properties, its folder with it (#7529, #9254)
uiTest('usability: project model: a single Pico device renamed in its Properties, its folder with it (#9254)', E, async (page) => {
  await page.setViewport(1440, 900);
  const s = new BenchSession(page, env, { file: FILE, title: 'project model: single device renamed' });
  await s.start();
  await s.act('New Project: Single device', { name: 'UsabPicoName', type: 'rp2040' }, () => s.a.newProject({ start: 'single', name: 'UsabPicoName', type: 'rp2040' }), {
    want: { tree: ['bench.circ.json', 'pico/main.py'], devices: ['pico:pico'] },
    lines: ['Project "UsabPicoName" opened (the Raspberry Pi Pico board).', "Single device project 'UsabPicoName' made for the Raspberry Pi Pico: its firmware pico/main.py, which blinks its LED."],
  });
  await s.act('Properties…: Id', { row: 'pico', to: 'blinker' }, () => s.a.renameDevice('pico', 'blinker'), {
    want: { rows: ['UsabPicoName [Circuit*]', '  ▲blinker [MicroPython] (Raspberry Pi Pico)', '    main.py'], tree: ['bench.circ.json', 'blinker/main.py'], devices: ['blinker:pico'] },
    lines: ['Folder pico renamed to blinker.', 'The device pico renamed blinker, its folder with it.'],
  });
});

// uart-two-fpga: a Basys2 (sender) and a Nexys2 (receiver), their UART receiver and display the Library's (lib/)
const TWO_ROWS = ['UsabTwo [Circuit*]',
  '  sender [VHDL-2008] (Digilent Basys2)', '    ▲uart [VHDL-2008*]', '      button : debounce [VHDL-2008*]', '      display : sevenseg [VHDL-2008*]',
  '      receiver : uart_rx [VHDL-2008*]', '      transmitter : uart_tx [VHDL-2008*]',
  '  receiver [VHDL-2008] (Digilent Nexys2)', '    ▲show [VHDL-2008*]', '      display : sevenseg [VHDL-2008*]', '      receiver : uart_rx [VHDL-2008*]',
  '  Library (lib/)', '    sevenseg [VHDL-2008*]', '    uart_rx [VHDL-2008*]'];
const TWO_TREE = ['bench.circ.json', 'lib/sevenseg.vhd', 'lib/uart_rx.vhd', 'receiver/show.ucf', 'receiver/show.vhd', 'sender/debounce.vhd', 'sender/uart.ucf', 'sender/uart.vhd', 'sender/uart_tx.vhd'];

uiTest('usability: project model: uart-two-fpga\'s Library and devices: a version saved, Move to Library (Undo, Redo), Make Local Copy, Change… a board, the version restored', E, async (page) => {
  await page.setViewport(1440, 900);
  await makeProject(env, { name: 'UsabTwo', template: 'uart-two-fpga' });
  const s = new BenchSession(page, env, { file: FILE, title: 'project model: library and devices' });
  await s.start();
  const start = await s.act('Open Project…', { name: 'UsabTwo' }, () => s.a.open('UsabTwo'), {
    want: { rows: TWO_ROWS, tree: TWO_TREE, devices: ['sender:fpga-basys2', 'receiver:fpga-nexys2'], cables: ['sender.uart-receiver.uart'] },
    lines: ['Project "UsabTwo" opened (on its bench: sender, receiver).'],
  });
  await s.act('Save Version…', { name: 'as it came' }, () => s.a.saveVersion('UsabTwo', 'as it came'), { changes: false, lines: ['Version 1 of UsabTwo saved: as it came.'] });
  // the sender's UART transmitter moved to the Library: its file in lib/, the sender listing it
  const moved = await s.act('Move to Library', { row: 'transmitter : uart_tx' }, () => s.a.moduleMove('transmitter : uart_tx', 'Move to Library'), {
    want: { rows: [...TWO_ROWS, '    uart_tx [VHDL-2008*]'], tree: TWO_TREE.filter((f) => f !== 'sender/uart_tx.vhd').concat('lib/uart_tx.vhd').sort() },
    lines: ['Move to Library: uart_tx (sender/uart_tx.vhd → lib/uart_tx.vhd); sender lists it in its Modules.'],
  });
  await s.act('Edit ▸ Undo', {}, () => s.a.editMenu('Undo'), { want: had(start), lines: ['Undo: Move to Library.'] });
  await s.act('Edit ▸ Redo', {}, () => s.a.editMenu('Redo'), { want: had(moved), lines: ['Redo: Move to Library.'] });
  // the sender's display a local copy of the Library's sevenseg (its first instance's row), its instance renamed; the
  // receiver keeps the Library's
  const copied = (r) => r.replace('      display : sevenseg [', '      display : sevenseg_sender [');
  const local = [...moved.tree, 'sender/sevenseg_sender.vhd'].sort(), localRows = moved.rows.map((r, i) => (i === 4 ? copied(r) : r));
  await s.act('Make Local Copy', { row: 'display : sevenseg' }, () => s.a.moduleMove('display : sevenseg', 'Make Local Copy'), {
    want: { rows: localRows, tree: local, files: [...moved.files, 'sender/sevenseg_sender.vhd:design'].sort() },
    lines: ['Make Local Copy: sevenseg copied into sender as sevenseg_sender (sender/sevenseg_sender.vhd); its instances there renamed (sender/uart.vhd); sender no longer lists sevenseg.'],
  });
  // the receiver's Nexys2 changed for a Nexys3 (a Spartan-6): its part on the bench where it was, its cable kept, its
  // constraints written for the new board's pins
  await s.act('Change…', { row: 'receiver', board: 'nexys3' }, () => s.a.changeDevice('receiver', 'nexys3'), {
    want: { rows: localRows.map((r) => r.replace('(Digilent Nexys2)', '(Digilent Nexys3)')), tree: local, devices: ['sender:fpga-basys2', 'receiver:fpga-nexys3'], cables: ['sender.uart-receiver.uart'] },
    lines: ['receiver: its Digilent Nexys2 the Digilent Nexys3 now, where it was',
      'receiver: receiver/show.ucf written for the Digilent Nexys3: 22 I/O(s) on the pins of the same names, 0 by Auto-assign from Board',
      "receiver/show.vhd: CLK_HZ = 100_000_000, the Digilent Nexys3's clock and inputs (the defaults of its generics)."],   // (#10496)
  });
  // (the receiver's show.vhd written too, its clock the Nexys3's, #10496: one more file for the version to put back)
  const show = () => page.eval(async () => (await (await import('/js/api.js')).api.readFile('UsabTwo', 'receiver/show.vhd')).match(/CLK_HZ\s*:\s*\w+\s*:=\s*([\d_]+)/)?.[1]);
  assert.equal(await show(), '100_000_000');
  // (Change… kept a version first, version 2)
  // version 1 restored: the project as it came
  await s.act('Versions… ▸ Restore Project', { version: 1 }, () => s.a.restoreVersion('UsabTwo', 1), {
    want: had(start), lines: ['Restored UsabTwo as version 1 had it: 5 file(s) written, 2 removed; the project before it kept as version 3 (restore it to undo).'],
  });
  assert.equal(await show(), '50_000_000');
}, { timeout: 300000 });
