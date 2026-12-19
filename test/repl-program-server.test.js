// A MicroPython device programmed by the local server over its board's raw REPL (#8945, server/repl-program.js), never
// a real board: arduino-cli's monitor a stand-in (test/fixtures/arduino-cli-stub) whose port is a simulated MicroPython
// board (core/raw-repl-sim.js, its file system in a file of the test's), the USB listing the stand-in's ports. Program
// Node of a Pico: its program as main.py and its folder's other .py files written, read back, the board soft-reset, the
// exact lines; another main.py of its folder not written, warned; a board with no MicroPython, a corrupt flash, no board
// connected, no arduino-cli: each refusal or error as it is said; the MCP's program_board with device.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, isolatedPath, writeConfig, waitJob, ROOT, POSIX_ONLY } from './server-helpers.js';
import { setBuildChannel } from '../core/build-channel.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
let tmp, oldPath, P, jobs, startSystemProgram, TOOLS, BOARD;
const cfgFile = f => path.join(process.env.SILINX_CONFIG_DIR, f);
const pico = (serial, address) => ({ port: { address, properties: { vid: '0x2e8a', pid: '0x0005', serialNumber: serial } } });
const boards = ports => { fs.writeFileSync(cfgFile('usb-devices.json'), '[]'); fs.writeFileSync(cfgFile('arduino-ports.json'), JSON.stringify(ports)); };
const board = () => JSON.parse(fs.readFileSync(BOARD, 'utf8'));
const run = async (name, o = {}) => waitJob(jobs, (await startSystemProgram(name, o)).id, { timeoutMs: 30000 });
const own = j => j.lines.filter(l => /^(Program( plan|: | summary)|  [a-z]+: |[a-z]\w*: |ERROR: |WARNING: )/.test(l));

before(async () => {
  tmp = await scratchEnv('silinx-repl-program-');
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(path.dirname(process.execPath));
  await writeConfig({ mode: 'silinx', paths: { 'usb-devices': USB, 'arduino-cli': CLI } });
  setBuildChannel('dev');
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  ({ startSystemProgram } = await import('../server/bench-program.js'));
  ({ TOOLS } = await import('../server/mcp.js'));
  BOARD = path.join(tmp, 'micropython-board.json');
  process.env.STUB_MONITOR_MICROPYTHON = BOARD;
  await P.createProject({ name: 'mp', template: 'blinky-pico' });
  await P.writeFile('mp', 'pico/lib/lcd.py', 'def init():\n    pass\n');
});
afterEach(() => { delete process.env.STUB_MICROPYTHON_FAULT; fs.rmSync(BOARD, { force: true }); });
after(() => { process.env.PATH = oldPath; delete process.env.STUB_MONITOR_MICROPYTHON; fs.rmSync(tmp, { recursive: true, force: true }); });

test('#8945 Program Node of a Pico in MicroPython: its program as main.py, its lib, read back, the board soft-reset; MCP: program_board with device', { skip: POSIX_ONLY }, async () => {
  boards([pico('E661', '/dev/cu.usbmodem2101')]);
  fs.writeFileSync(BOARD, JSON.stringify({ files: { 'main.py': 'print("the old program")\n' } }));
  const j = await run('mp', { node: 'pico' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  const main = fs.readFileSync(path.join(P.projectDir('mp'), 'pico/main.py'), 'utf8');
  assert.deepEqual(own(j), [
    'Program plan (the FPGA nodes first, then the microcontrollers):',
    '  pico: pico/main.py as main.py on USB 2e8a:0005, serial E661 (port /dev/cu.usbmodem2101), over its raw REPL',
    'pico: programming pico/main.py.',
    'pico: writing pico/main.py as main.py, lib/lcd.py on /dev/cu.usbmodem2101 over its raw REPL (115200 baud).',
    `pico: main.py written (${Buffer.byteLength(main)} bytes, read back the same).`,
    'pico: lib/lcd.py written (21 bytes, read back the same).',
    'pico: the board soft-reset: MicroPython runs its main.py.',
    'pico: programmed.',
    'Program summary (each board in turn):',
    '  pico: programmed, pico/main.py by its raw REPL (arduino-cli monitor) on USB 2e8a:0005, serial E661 (port /dev/cu.usbmodem2101)',
    'Program: 1 node(s) programmed (pico), 0 failed, 0 not programmed.',
  ]);
  assert.deepEqual(j.lines.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  assert.deepEqual(board(), { files: { 'main.py': main, 'lib/lcd.py': 'def init():\n    pass\n' }, resets: 1 });
  assert.deepEqual(JSON.parse(fs.readFileSync(cfgFile('monitor.json'), 'utf8')), ['monitor', '-p', '/dev/cu.usbmodem2101', '-c', 'baudrate=115200,bits=8,parity=none,stop_bits=1', '--quiet']);
  // MCP: the same
  fs.rmSync(BOARD);
  const r = await TOOLS.find(t => t.name === 'program_board').run({ project: 'mp', device: 'pico' });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual([r.data.programmed, r.data.warnings, r.data.errors], [['pico'], [], []]);
  assert.deepEqual(r.data.devices.map(d => [d.id, d.status, d.programmer]), [['pico', 'programmed', 'its raw REPL (arduino-cli monitor)']]);
  assert.equal(board().files['main.py'], main);
});

test('#8945 the program its top, another main.py of its folder not written, warned', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'mp2', template: 'blinky-pico' });
  await P.writeFile('mp2', 'pico/blink2.py', 'print("blink 2")\n');
  await (await import('../server/mcp.js')).TOOLS.find(t => t.name === 'set_top').run({ project: 'mp2', top: 'pico/blink2.py' });
  boards([pico('E661', '/dev/cu.usbmodem2101')]);
  const j = await run('mp2', { node: 'pico' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.filter(l => /^(WARNING|ERROR)/.test(l)), ['WARNING: pico: pico/main.py not written: its program pico/blink2.py is written as main.py']);
  assert.deepEqual(board().files, { 'main.py': 'print("blink 2")\n' });
});

test('#8945 the errors: no MicroPython on the board, a corrupt flash, no board connected, no arduino-cli', { skip: POSIX_ONLY }, async () => {
  boards([pico('E661', '/dev/cu.usbmodem2101')]);
  const errors = j => j.lines.filter(l => /^ERROR/.test(l));
  process.env.STUB_MICROPYTHON_FAULT = 'silent';
  let j = await run('mp', { node: 'pico' });
  assert.equal(j.status, 'error');
  assert.deepEqual(errors(j), ['ERROR: pico: its board did not answer as MicroPython\'s raw REPL (no "raw REPL; CTRL-B to exit"): is MicroPython on it?', 'ERROR: the device(s) pico not programmed']);
  process.env.STUB_MICROPYTHON_FAULT = 'corrupt';
  j = await run('mp', { node: 'pico' });
  assert.match(errors(j)[0], /^ERROR: pico: main\.py read back different from what was written \((\d+) bytes for \1\): its flash may be full or failing$/);
  assert.equal(board().resets, 0, 'not reset: its old program stays stopped');
  delete process.env.STUB_MICROPYTHON_FAULT;
  boards([]);
  j = await run('mp', { node: 'pico' });
  assert.deepEqual(errors(j), ['ERROR: pico: not programmed: no board connected for it (Raspberry Pi Pico, USB 2e8a:0005)', 'ERROR: the device(s) pico not programmed']);
  boards([pico('E661', '/dev/cu.usbmodem2101')]);
  await writeConfig({ mode: 'silinx', paths: { 'usb-devices': USB, 'arduino-cli': path.join(tmp, 'no-such-cli') } });
  try {
    // (no arduino-cli: its board's port unseen, as above; its programmer refuses all the same)
    const { programRepl } = await import('../server/repl-program.js');
    const step = { id: 'pico', image: 'pico/main.py', sources: ['pico/main.py'], device: { port: '/dev/cu.usbmodem2101' } };
    await assert.rejects(programRepl({ log() {}, checkCancelled() {} }, 'mp', { id: 'pico' }, step),
      { message: 'its programming needs arduino-cli on the local server (its monitor opens the board\'s serial port; install it from arduino.cc); or program it from the browser, over Web Serial' });
  } finally { await writeConfig({ mode: 'silinx', paths: { 'usb-devices': USB, 'arduino-cli': CLI } }); }
});
