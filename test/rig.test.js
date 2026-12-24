// The test rig (#1830, scripts/rig.mjs, docs/TEST-RIG.md), never a real board: its description read and refused, its
// reports without serial numbers, its cases, the comparison of a serial output; then its whole cycle on simulated boards
// (scripts/rig/simulated.mjs), behind the programs the local server runs, all connected at once: an ESP32 that answers
// right, one that answers wrong, one that answers nothing, one not connected, one that hangs; an Uno that answers right,
// one whose programming never ends; two Basys2 that take a bitstream, one whose programming never ends.
// Each result exact, no warning, each board holding only what it was given.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { scratchEnv, ROOT, POSIX_ONLY } from './server-helpers.js';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { readRig, loadRig, redactor } from '../scripts/rig/description.mjs';
import { rigCases, examplesOf } from '../scripts/rig/cases.mjs';
import { awaited, rigInputs, serialDifference } from '../scripts/rig/serial.mjs';
import { simulatedRig } from '../scripts/rig/simulated.mjs';

const UNO = { id: 'uno-1', board: 'arduino-uno', serial: 'A1B2' };
const rigOf = (o) => JSON.stringify({ version: 1, boards: [UNO], ...o });
const bytes = (s, t = 0) => [...Buffer.from(s)].map((byte) => ({ t, byte }));
let tmp, sim, runCase, reportLines;
const env = { ...process.env };

before(async () => {
  tmp = await scratchEnv('silinx-rig-test-');
  if (POSIX_ONLY) return;
  sim = simulatedRig(path.join(tmp, 'sim'), [
    { id: 'esp-right', board: 'esp32-devkitc' }, { id: 'esp-wrong', board: 'esp32-devkitc', fault: 'wrong' },
    { id: 'esp-silent', board: 'esp32-devkitc', fault: 'silent' }, { id: 'esp-absent', board: 'esp32-devkitc', fault: 'absent' },
    { id: 'esp-hang', board: 'esp32-devkitc', fault: 'hang' },
    { id: 'uno-right', board: 'arduino-uno' }, { id: 'uno-hang', board: 'arduino-uno', fault: 'hang' },
    { id: 'fpga-other', board: 'basys2' }, { id: 'fpga-right', board: 'basys2' }, { id: 'fpga-hang', board: 'basys2', fault: 'hang' },
  ]);
  // (the Arduino compiler's folder the tests share, downloaded there by its first use)
  process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
  Object.assign(process.env, sim.env, { SILINX_RIG_DOWNLOAD: '1' });
  ({ runCase, reportLines } = await import('../scripts/rig/run.mjs'));
});
after(() => {
  for (const k of ['SILINX_AVR_GCC_DIR', 'SILINX_RIG_DOWNLOAD']) if (env[k] === undefined) delete process.env[k];
  fs.rmSync(tmp, { recursive: true, force: true });
});

const run = async (example, id, limits = {}) => {
  const lines = [];
  const r = await runCase({ example, board: sim.rig.boards.find((b) => b.id === id) }, { log: (l) => lines.push(l), limits: { answer: 20000, ...limits } });
  return { r, lines };
};
const result = (example, board, o) => ({ example, board, status: 'pass', step: null, why: null, checked: ['built', 'programmed', 'serial output'], notDriven: ['bench.BTN0'], warnings: [], ...o });

test('#1830 the rig\'s description: read; everything wrong in it named; none on this computer', () => {
  assert.deepEqual(readRig(rigOf({ boards: [UNO, { id: 'b2', board: 'basys2', serial: 'D1' }], wires: [{ a: 'uno-1.D1', b: 'b2.B5' }] })),
    { boards: [UNO, { id: 'b2', board: 'basys2', serial: 'D1' }], wires: [{ a: 'uno-1.D1', b: 'b2.B5' }] });
  assert.throws(() => readRig('{'), /^Error: the rig's description is not JSON: /);
  assert.throws(() => readRig('{}'), { message: 'the rig\'s description: version 1 expected, not null' });
  assert.throws(() => readRig(rigOf({ boards: [] })), { message: 'the rig\'s description:\n  boards: a list of one board or more' });
  assert.throws(() => readRig(rigOf({ boards: [UNO, { ...UNO }, { id: 'X', board: 'pico' }, { id: 'p', board: 'pcio', serial: 'P', host: 'h' }, { id: 'n', board: 'pico', bootMs: -1 }], wires: [{ a: 'uno-1', b: 'q.1' }] })), { message: [
    'the rig\'s description:',
    '  boards[1]: two boards named uno-1',
    '  uno-1: the same serial number or port as uno-1',
    '  boards[2]: id, its name on the rig (lower-case letters, digits, hyphens)',
    '  p: no setting \'host\' (id, board, serial, port, serialPort, bootMs)',
    '  p: Silinx has no board \'pcio\'',
    '  n: its serial number (serial), or its port',
    '  n: bootMs, 0 to 15000',
    '  wires[0]: a, a board\'s pin (uno-1.D1)',
    '  wires[0]: no board \'q\' on the rig',
  ].join('\n') });
  const none = path.join(tmp, 'none.json');
  assert.throws(() => loadRig(none), { message: `no rig on this computer (${none}): describe its boards there (docs/TEST-RIG.md), or run it with --dry-run` });
});

test('#1830 a report: no serial number, port or folder of this computer, the rig\'s or another device\'s', () => {
  const clean = redactor({ boards: [{ ...UNO, port: '/dev/cu.usbmodemA1B2' }] }, { '/tmp/rig-x': '<rig>' });
  assert.equal(clean(`uno: /tmp/rig-x/a.hex on USB 2341:0043, serial A1B2 (port /dev/cu.usbmodemA1B2), ${os.homedir()}/x`),
    'uno: <rig>/a.hex on USB 2341:0043, serial <uno-1\'s serial number> (port <uno-1\'s port>), ~/x');
  assert.equal(clean('2 connected boards could be it (USB 2341:0043, serial Z9 (port /dev/ttyACM1); USB 2341:0043, serial ABC (port COM7)): give it its board\'s serial number'),
    '2 connected boards could be it (USB 2341:0043, serial <not said> (port <a port>); USB 2341:0043, serial <not said> (port <a port>)): give it its board\'s serial number');
  assert.equal(clean('djtgcfg prog -d SN:210155 -i 0'), 'djtgcfg prog -d SN: <not said> -i 0');
});

test('#1830 the cases: a processor board\'s own examples, an FPGA board\'s every FPGA example; chosen by board and example', () => {
  assert.deepEqual(examplesOf('nucleo-f401re').slice(0, 2), ['blinky-nucleo', 'traffic-nucleo']);
  assert.deepEqual([examplesOf('nano-33-ble')[0], examplesOf('nano-33-ble').length], ['blinky-nano33ble', 6]);
  assert.deepEqual([examplesOf('arduino-nano').length, examplesOf('pico2')[0], examplesOf('basys2')[0]], [6, 'blinky-pico', 'gates-fpga']);
  assert.deepEqual([examplesOf('arduino-uno')[0], examplesOf('uno-r4-minima').length, examplesOf('uno-r4-minima')[0], examplesOf('uno-r4-wifi').length, examplesOf('uno-r4-wifi')[5]], ['blinky-arduino', 6, 'blinky-unor4', 6, 'uart-unor4wifi']);   // (#10124)
  const rig = readRig(rigOf({ boards: [UNO, { id: 'e', board: 'esp32-devkitc', serial: 'E' }] }));
  assert.equal(rigCases(rig).length, 12);
  assert.deepEqual(rigCases(rig, { boards: ['e'], examples: ['uart-esp32'] }), [{ example: 'uart-esp32', board: rig.boards[1] }]);
  assert.throws(() => rigCases(rig, { boards: ['f'] }), { message: 'no board \'f\' on the rig (uno-1, e)' });
  assert.throws(() => rigCases(rig, { boards: ['e'], examples: ['uart-arduino'] }), { message: 'no example \'uart-arduino\' for the boards chosen' });
});

test('#1830 a serial output compared: the same, another, more, less, nothing; the inputs the rig plays and those it cannot', () => {
  const want = bytes('Hi');
  assert.equal(serialDifference(want, bytes('Hi', 900)), null, 'its times are the board\'s own');
  assert.equal(serialDifference(want, bytes('Ho')), 'it answered "Ho", Try it "Hi"');
  assert.equal(serialDifference(want, bytes('Hi!')), 'it answered "Hi!", Try it "Hi"');
  assert.equal(serialDifference(want, bytes('H')), 'it answered "H", Try it "Hi"');
  assert.equal(serialDifference(want, []), 'it answered nothing, Try it "Hi"');
  assert.deepEqual([[], bytes('H'), bytes('I'), bytes('Hi')].map((g) => awaited(want, g)), [true, true, false, false]);
  const typed = { terminal: 'uno.usb', text: 'Hi', at_ns: 1 }, press = (on) => ({ node: 'bench', control: 'BTN0', on });
  assert.deepEqual(rigInputs({ controls: [press(true), press(false)], type: [typed] }), { typed, notDriven: ['bench.BTN0'], refused: null });
  assert.deepEqual(rigInputs(undefined), { typed: null, notDriven: [], refused: null });
  assert.equal(rigInputs({ type: [typed, typed] }).refused, 'its stimulus types 2 texts: the rig types one');
});

test('#1830 a board that answers right, of five of its kind: built, programmed by its serial number, its serial output Try it\'s', { skip: POSIX_ONLY, timeout: 180000 }, async () => {
  const { r, lines } = await run('uart-esp32', 'esp-right');
  assert.deepEqual(r, result('uart-esp32', 'esp-right'), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^ {2}(Try it|The board)/.test(l)), ['  Try it: "Hi\\n" typed, "Hi\\n" answered.', '  The board answered the same: "Hi\\n".']);
  assert.deepEqual(reportLines([r]), ['PASS uart-esp32 on esp-right: built, programmed, serial output (not pressed: bench.BTN0)', 'Rig: 1 passed, 0 failed, 0 skipped.']);
  assert.equal(sim.read('esp-right').files['main.py'], fs.readFileSync(path.join(ROOT, 'examples/uart-esp32/esp32/main.py'), 'utf8'));
  for (const id of ['esp-wrong', 'esp-silent', 'esp-hang']) assert.equal(sim.read(id).files, undefined, `${id}: another board, not written`);
});

test('#1830 a board that answers wrong, and one that answers nothing: programmed, failed on its serial output', { skip: POSIX_ONLY, timeout: 180000 }, async () => {
  const bad = { status: 'fail', step: 'serial output', checked: ['built', 'programmed'] };
  assert.deepEqual((await run('uart-esp32', 'esp-wrong')).r, result('uart-esp32', 'esp-wrong', { ...bad, why: 'it answered "Ih\\\\x0b", Try it "Hi\\n"' }));
  assert.deepEqual((await run('uart-esp32', 'esp-silent', { answer: 1000 })).r, result('uart-esp32', 'esp-silent', { ...bad, why: 'it answered nothing, Try it "Hi\\n"' }));
});

test('#1830 a board not connected, never another of its kind; one that hangs as it is programmed: failed, said, the run goes on', { skip: POSIX_ONLY, timeout: 180000 }, async () => {
  const bad = { status: 'fail', step: 'program', checked: ['built'] };
  const { r } = await run('uart-esp32', 'esp-absent');
  assert.deepEqual(r, result('uart-esp32', 'esp-absent', { ...bad, why: 'no connected board with the serial number or port SIMULATED4' }));
  assert.equal(redactor(sim.rig)(reportLines([r])[0]), 'FAIL uart-esp32 on esp-absent: program: no connected board with the serial number or port <esp-absent\'s serial number> (not pressed: bench.BTN0)');
  assert.deepEqual((await run('uart-esp32', 'esp-hang')).r, result('uart-esp32', 'esp-hang', { ...bad, why: 'its board did not answer as MicroPython\'s raw REPL (no "raw REPL; CTRL-B to exit"): is MicroPython on it?' }));
});

test('#1830 an Uno: its sketch built, uploaded, its echo Try it\'s; one whose upload never ends stopped at its time', { skip: POSIX_ONLY, timeout: 300000 }, async () => {
  const { r, lines } = await run('uart-arduino', 'uno-right');
  assert.deepEqual(r, result('uart-arduino', 'uno-right'), lines.join('\n'));
  assert.match(sim.read('uno-right').files['program.hex'], /^:[0-9A-F]+\r?\n/);
  assert.deepEqual((await run('uart-arduino', 'uno-hang', { program: 2000 })).r,
    result('uart-arduino', 'uno-hang', { status: 'fail', step: 'program', checked: ['built'], why: 'Program All did not end in 2 s: stopped' }));
  assert.equal(sim.read('uno-hang').files, undefined);
});

test('#1830 an example with no serial output: built and programmed, its outputs said not checked', { skip: POSIX_ONLY, timeout: 180000 }, async () => {
  const { r } = await run('blinky-esp32', 'esp-right');
  assert.equal(r.status, 'pass', r.why);
  assert.deepEqual([r.checked, r.warnings], [['built', 'programmed'], []]);
  assert.match(reportLines([r])[0], /^PASS blinky-esp32 on esp-right: built, programmed \(its outputs not checked/);
});

test('#1830 an FPGA board, of three of its kind: its design implemented, programmed by its serial number; one that hangs stopped at its time', { skip: POSIX_ONLY, timeout: 600000 }, async () => {
  const fpga = (board, o) => result('gates-fpga', board, { checked: ['built', 'programmed'], notDriven: [], ...o });
  const { r, lines } = await run('gates-fpga', 'fpga-right');
  assert.deepEqual(r, fpga('fpga-right'), lines.join('\n'));
  assert.deepEqual(reportLines([r])[0], 'PASS gates-fpga on fpga-right: built, programmed (its outputs not checked)');
  assert.ok(Buffer.from(sim.read('fpga-right').files['design.bit'], 'base64').length > 100000, 'a whole bitstream');
  assert.deepEqual((await run('gates-fpga', 'fpga-hang', { program: 2000 })).r, fpga('fpga-hang', { status: 'fail', step: 'program', checked: ['built'], why: 'Program Device did not end in 2 s: stopped' }));
  for (const id of ['fpga-other', 'fpga-hang']) assert.equal(sim.read(id).files, undefined, `${id}: not written`);
});

test('#1830 the command downloads nothing by itself: a compiler not kept on this computer fails the case, saying so', { skip: POSIX_ONLY, timeout: 180000 }, () => {
  const none = path.join(tmp, 'no-avr-gcc'), { SILINX_RIG_DOWNLOAD, ...clean } = process.env;
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/rig.mjs'), '--dry-run', '--simulate', 'u=arduino-uno', '--example', 'uart-arduino'], { encoding: 'utf8', env: { ...clean, SILINX_AVR_GCC_DIR: none } });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stdout, /the rig downloads nothing without --download/);
  assert.match(r.stdout, /^FAIL uart-arduino on u: build: /m);
  assert.deepEqual(fs.existsSync(none) ? fs.readdirSync(none, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name) : [], [], 'nothing kept');
});

test('#1830 the command: a dry run\'s report and exit status, its simulated serial numbers in neither; wrong options', { skip: POSIX_ONLY, timeout: 180000 }, () => {
  const rig = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/rig.mjs'), ...a], { encoding: 'utf8', env: { ...process.env, SILINX_CONFIG_DIR: path.join(tmp, 'cfg') } });
  const json = path.join(tmp, 'out.json');
  const r = rig('--dry-run', '--simulate', 'e=esp32-devkitc:wrong', '--example', 'uart-esp32', '--json', json);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.equal(r.stderr, '');
  assert.equal(r.stdout.split('\n')[0], 'DRY RUN: simulated boards, no real board is touched.');
  assert.equal(r.stdout.trimEnd().split('\n').at(-1), 'Rig: 0 passed, 1 failed, 0 skipped.');
  const out = fs.readFileSync(json, 'utf8');
  assert.deepEqual([JSON.parse(out).dryRun, JSON.parse(out).results[0].status], [true, 'fail']);
  assert.doesNotMatch(r.stdout + out, /SIMULATED|\/dev\//);
  for (const [a, message] of [[['--dryrun'], /^rig: no option --dryrun /], [['--board'], /^rig: --board: its value/], [['--simulate', 'a=pico'], /^rig: --simulate: with --dry-run/],
    [['--dry-run', '--rig', 'x'], /^rig: --rig: not with --dry-run/], [[], /^rig: no rig on this computer /]]) {
    const w = rig(...a);
    assert.equal(w.status, 1);
    assert.match(w.stderr, message);
  }
});
