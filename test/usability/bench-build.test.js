// Usability (#9253, area C): a bench of several devices put together as a person does it (docs/user/en/bench-devices.md):
// the uart-avr example (an Arduino Uno and a Basys2 cabled by UART) opened, its bench opened in its components view, its
// cable clicked and deleted (each device then joins nothing, the bench's check says), the cable drawn again with the
// Cable tool from the Uno's Serial to the FPGA's uart (each device's menu its interfaces), Undo, Redo; a Terminal placed
// from the Instruments (joining nothing; one Undo, #9261), deleted, Undo, Redo. Check Bench's warning (the Uno's 5 V TX on
// the FPGA's 3.3 V RX) in the Warnings tab (#9260), and each board joining nothing once the cable is deleted (#9258,
// #9259). After every step the Design pane's rows, the
// project's files, the bench's devices and cables (lib/bench-project.js), the Errors and Warnings tabs and the console's
// lines exactly. In Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { BenchSession } from './lib/bench-project.js';
import { benchRunActions } from './lib/bench-actions.js';
import { same } from './lib/project-session.js';
import { bareBench } from '../examples-lib.mjs';

const FILE = 'test/usability/bench-build.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const had = BenchSession.had;
const ALONE = (id, board) => `WARNING:Circuit - "bench.circ.json": ${id} (${board}) joins nothing`;
const UART = ['uno:arduino-uno', 'fpga:fpga-basys2'];
// (Check Bench's warnings on uart-avr's cable through no level shifter, #5498: the Uno's 5 V TX on the FPGA's 3.3 V RX; as the Warnings tab lists it)
const LEVEL_SAID = 'serial: uno\'s D1, a 5 V output, drives fpga\'s rx (pin J3), a 3.3 V input of the FPGA (LVCMOS33): the real board may be damaged; use a level shifter or a divider';
const LOW_SAID = 'serial: fpga\'s tx (pin A3), a 3.3 V output, drives uno\'s D0, a 5 V input of the Arduino Uno: the input may not read it high (at least 2.9 V, it needs 3 V); use a level shifter';
const LEVEL = [LEVEL_SAID, LOW_SAID].map((x) => `WARNING:Bench - "bench.circ.json": ${x}`);

uiTest('usability: bench: uart-avr\'s cable deleted and drawn again with the Cable tool (Undo, Redo), a Terminal placed and deleted (Undo, Redo)', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'UsabAvr', template: 'uart-avr' });
  const s = new BenchSession(page, env, { file: FILE, title: 'bench: uart-avr\'s cable' });
  const b = benchRunActions(page, s.a);
  await s.start();
  const start = await s.act('Open Project…', { name: 'UsabAvr' }, () => s.a.open('UsabAvr'), {
    want: { devices: UART, cables: ['uno.Serial-fpga.uart'] }, lines: ['Project "UsabAvr" opened (on its bench: uno, fpga).'],
  });
  await s.act('Open the bench', {}, () => b.openBench(), { changes: true, want: { active: 'circ:bench.circ.json' } });
  const cut = await s.act('Delete the cable', { cable: 'serial' }, () => b.deleteCable('serial'), {
    want: { devices: UART, cables: [] }, warnings: [ALONE('M1', 'Arduino Uno'), ALONE('F1', 'Digilent Basys2')],
  });
  let menus;
  const drawn = await s.act('Cable tool: uno ▸ fpga', { from: 'uno.Serial', to: 'fpga.uart' }, async () => { menus = await b.drawCable('M1', 'Serial (UART)', 'F1', 'uart (UART)'); }, {
    want: { devices: UART, cables: ['uno.Serial-fpga.uart'] }, lines: ['bench.circ.json: Cable: from uno.Serial; now click the other board'],
    expect: async () => same(menus, [await s.trs(['Serial (UART)']), await s.trs(['uart (UART)'])], 'the devices\' interfaces'),
  });
  await s.act('Edit ▸ Undo', {}, () => s.a.editMenu('Undo'), { want: had(cut), warnings: [ALONE('M1', 'Arduino Uno'), ALONE('F1', 'Digilent Basys2')], lines: [] });
  await s.act('Edit ▸ Redo', {}, () => s.a.editMenu('Redo'), { want: had(drawn), lines: [] });
  // a Terminal from the Instruments: a device of its own, joining nothing (#9261: its placement one Undo); deleted, Undo, Redo
  const term = await s.act('Parts ▸ Instruments: Terminal', { at: [30, 30] }, () => s.a.circ.place('terminal', 30, 30), {
    want: { devices: [...UART, 'term:terminal'], cables: ['uno.Serial-fpga.uart'] }, warnings: [ALONE('T1', 'Terminal')],
    lines: ['bench.circ.json: term: on the bench, its Terminal (T1, labelled term)'],
  });
  const gone = await s.act('Delete the Terminal', { part: 'T1' }, () => s.a.circ.deletePart('T1'), { want: had(drawn), lines: [] });
  await s.act('Edit ▸ Undo', {}, () => s.a.editMenu('Undo'), { want: had(term), warnings: [ALONE('T1', 'Terminal')], lines: [] });
  await s.act('Edit ▸ Redo', {}, () => s.a.editMenu('Redo'), { want: had(gone), lines: [] });
  void start;
}, { timeout: 300000 });

// (#9260: Check Bench's problems in the Warnings tab, as in the console)
uiTest('usability: bench: Check Bench of uart-avr: the Uno\'s 5 V TX on the FPGA\'s 3.3 V RX, in the console and the Warnings tab', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'UsabAvrChk', template: 'uart-avr', files: { 'bench.circ.json': bareBench('uart-avr') } });
  const s = new BenchSession(page, env, { file: FILE, title: 'bench: uart-avr\'s Check Bench' });
  const b = benchRunActions(page, s.a);
  await s.start();
  const opened = await s.act('Open Project…', { name: 'UsabAvrChk' }, () => s.a.open('UsabAvrChk'), { lines: ['Project "UsabAvrChk" opened (on its bench: uno, fpga).'] });
  let said;
  await s.act('Check Bench', {}, async () => { said = await b.checkBench('UsabAvrChk'); }, {
    want: { ...had(opened), active: opened.active }, lines: null, warnings: LEVEL,   // (the project as it was: the Warnings tab alone changed)
    expect: async () => same(said, await s.trs(['Started : "Check Bench" of bench.circ.json.', `WARNING: ${LEVEL_SAID}`, `WARNING: ${LOW_SAID}`, 'Process "Check Bench" completed successfully with 2 warning(s)']), 'Check Bench\'s lines'),
  });
}, { timeout: 200000 });

// (#9261: a Terminal's placement one Undo)
uiTest('usability: bench: a Terminal placed on uart-avr\'s bench, one Undo: the bench as it was; Redo', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'UsabAvrTerm', template: 'uart-avr' });
  const s = new BenchSession(page, env, { file: FILE, title: 'bench: a Terminal placed, one Undo' });
  const b = benchRunActions(page, s.a);
  await s.start();
  await s.act('Open Project…', { name: 'UsabAvrTerm' }, () => s.a.open('UsabAvrTerm'), { lines: ['Project "UsabAvrTerm" opened (on its bench: uno, fpga).'] });
  const before = await s.act('Open the bench', {}, () => b.openBench(), { changes: true, want: { active: 'circ:bench.circ.json' } });
  const term = await s.act('Parts ▸ Instruments: Terminal', { at: [30, 30] }, () => s.a.circ.place('terminal', 30, 30), {
    want: { devices: [...UART, 'term:terminal'] }, warnings: [ALONE('T1', 'Terminal')], lines: ['bench.circ.json: term: on the bench, its Terminal (T1, labelled term)'],
  });
  await s.act('Edit ▸ Undo', {}, () => s.a.editMenu('Undo'), { want: had(before), lines: [] });
  await s.act('Edit ▸ Redo', {}, () => s.a.editMenu('Redo'), { want: had(term), warnings: [ALONE('T1', 'Terminal')], lines: [] });
}, { timeout: 200000 });

// (#9258: Check Bench says a board on the bench that no cable reaches joins nothing, as the bench's own check does)
uiTest('usability: bench: Check Bench of uart-avr with its cable deleted says each board joins nothing', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'UsabAvrCut', template: 'uart-avr' });
  const s = new BenchSession(page, env, { file: FILE, title: 'bench: uart-avr\'s cable deleted, Check Bench' });
  const b = benchRunActions(page, s.a);
  await s.start();
  await s.act('Open Project…', { name: 'UsabAvrCut' }, () => s.a.open('UsabAvrCut'), { lines: ['Project "UsabAvrCut" opened (on its bench: uno, fpga).'] });
  await s.act('Open the bench', {}, () => b.openBench(), { changes: true, want: { active: 'circ:bench.circ.json' } });
  await s.act('Delete the cable', { cable: 'serial' }, () => b.deleteCable('serial'), { want: { cables: [] }, warnings: [ALONE('M1', 'Arduino Uno'), ALONE('F1', 'Digilent Basys2')] });
  let said;
  await s.act('Check Bench', {}, async () => { said = await b.checkBench('UsabAvrCut'); }, {
    changes: false, lines: null, warnings: [ALONE('M1', 'Arduino Uno'), ALONE('F1', 'Digilent Basys2')],
    expect: async () => same(said, await s.trs(['Started : "Check Bench" of bench.circ.json.', 'WARNING: uno joins nothing: no link reaches it', 'WARNING: fpga joins nothing: no link reaches it',
      'Process "Check Bench" completed successfully with 2 warning(s)']), 'Check Bench\'s lines'),
  });
}, { timeout: 200000 });
