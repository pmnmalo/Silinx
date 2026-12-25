// The Arduino Uno's examples (#5874, core/examples.js PROCESSOR_EXAMPLES.avr): the FPGA examples' designs as Arduino
// sketches (C++) on a shield (#5898: LD0..LD7 on a 74HC595, BTN0..BTN3, SW0..SW3, a 16x2 LCD), each a single device project of
// the Uno (a System of its node and its shield's circuit node), its sketch uno/<name>.ino (its .hex built when it first runs, #7787; arduino-cli made the one it shipped)
// of it; made with the MCP server, checked (no warning) and run as the Board Emulator runs it (simulate with controls:
// the shield's buttons and switches), its LEDs, its LCD and its warnings asserted; with the real arduino-cli, each
// sketch compiled by Compile Firmware with no warning (skipped, said why, without it), and by Silinx's avr-gcc (its
// download said on a first run only, #6165) and a stand-in for arduino-cli (no network); uart-arduino's echo on its
// USB serial port's terminal (#5885), its shield with it (#6172), by its stimulus file (#6171).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { readBenchModel } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { readFirmware } from '../core/avr-firmware.js';
import { AVR_GCC, AVR_GCC_NAME } from '../core/avr-gcc-pin.js';
import { avrGccDir, avrGccPresent } from '../server/avr-gcc.js';
import { exampleSystem } from './example-system.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-arduino-'); await writeConfig({ mode: 'silinx' }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
const EX = name => path.join(ROOT, 'examples', name);
const UNO = PROCESSOR_EXAMPLES.avr.filter(n => n.endsWith('-arduino'));   // (the Nano 33 BLE Rev2's and the Uno R4's their own tests, #10124)
// (its System file: its shield's or its bench's, #6477)
const sysName = n => exampleSystem(n).file;
async function made(example, board) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example, ...(board ? { board } : {}) });
  return { name, sys: sysName(example) };
}
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startFirmwareCompile, detectAvrCompiler } = await import('../server/avr-compile.js');
const design = n => n.replace(/-arduino$/, '');
// the Uno and its shield emulated to `ms`, [control, at ms, on (default true)] each: the LEDs lit, the LCD's rows; no
// warning nor error
async function emulate(p, ms, controls = []) {
  const s = await ok('try_it', { project: p.name, bench: p.sys, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([k]) => k), b.lcds.LCD1.lines];
}
// a button pressed at `at` (ms) and let go 100 ms later
const press = (b, at) => [[b, at], [b, at + 100, false]];

test('#5874 the Arduino\'s examples: single device projects of the Uno with its shield (the System\'s two nodes), its sketch, no .hex; the shield\'s parts, its 74HC595; checked, no warning', async () => {
  assert.deepEqual(UNO, ['blinky-arduino', 'traffic-arduino', 'stopwatch-arduino', 'clock-arduino', 'lock-arduino', 'uart-arduino']);
  for (const n of UNO) {
    const pj = JSON.parse(fs.readFileSync(path.join(EX(n), 'silinx.json'), 'utf8'));
    assert.deepEqual([pj.name, oneDevice(pj), pj.board, pj.top], [n, true, 'arduino-uno', ''], n);
    const sys = readBenchModel(fs.readFileSync(path.join(EX(n), 'bench/bench.circ.json'), 'utf8'), { path: sysName(n) }).system;   // (the example's, format 3's, read as its copy's at the root, #7426)
    assert.deepEqual(sys.nodes.map(x => [x.id, x.kind, x.board ?? x.circuit, x.firmware ?? null]), [['uno', 'mcu', 'arduino-uno', `uno/build/${design(n)}.hex`], ['bench', 'circuit', 'bench.circ.json', null]], n);
    assert.deepEqual(fs.readdirSync(path.join(EX(n), 'uno')).sort(), [`${design(n)}.ino`], `${n}: its sketch, no .hex (#7787)`);
    const m = normalizeCircuit(JSON.parse(fs.readFileSync(path.join(EX(n), 'bench/bench.circ.json'), 'utf8')));
    assert.deepEqual(m.parts.map(p => p.id), ['A1', 'U1', ...[...Array(8).keys()].map(i => `LD${i}`), ...[0, 1, 2, 3].flatMap(i => [`BTN${i}`, `RB${i}`]), 'SW0', 'SW1', 'SW2', 'SW3', 'LCD1'], n);
    assert.deepEqual([m.parts[0].label, m.parts[1].type], ['uno', '74595'], n);
    const p = await made(n);
    const c = await ok('check_drawing', { project: p.name, file: p.sys });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n.replace(/-/g, '_')}: 1 device, 0 cables`, [], []], n);
  }
  // (but its System's name and its board's own settings, its part's since #6477)
  const shield = (x) => { const c = JSON.parse(fs.readFileSync(path.join(EX(x), 'bench/bench.circ.json'), 'utf8')); delete c.system; c.parts = c.parts.map(({ firmware, lang, runtime, interfaces, ...q }) => q); return c; };
  assert.deepEqual(shield('blinky-arduino'), shield('lock-arduino'), 'one shield for all');
});

test('#5874 blinky-arduino: the knight rider on LD0..LD7, a step every 400 ms, counted on the LCD; SW1 the binary counter; BTN1 faster', async () => {
  const p = await made('blinky-arduino');
  assert.deepEqual(await emulate(p, 1300), [['LD3'], ['Knight rider    ', 'Steps 0003  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 100]]), [['LD0', 'LD1'], ['Binary counter  ', 'Steps 0003  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [...press('BTN1', 200), ['BTN1', 400]]), [['LD4'], ['Knight rider    ', 'Steps 0010  sp 3']]);
});

test('#5874 traffic-arduino: the cars\' green (LD5) and the pedestrians\' red (LD1) until BTN0; then yellow (LD6); SW1 night, the yellow flashing', async () => {
  const p = await made('traffic-arduino');
  assert.deepEqual(await emulate(p, 1500), [['LD1', 'LD5'], ['Cars: green     ', '                ']]);
  assert.deepEqual(await emulate(p, 1500, [['SW1', 200]]), [[], ['Night           ', '                ']]);
  assert.deepEqual(await emulate(p, 1750, [['SW1', 200]]), [['LD6'], ['Night           ', '                ']]);
  assert.deepEqual(await emulate(p, 6600, press('BTN0', 200)), [['LD1', 'LD6'], ['Cars: yellow    ', '                ']]);
});

test('#5874 stopwatch-arduino: BTN0 start / stop, BTN1 laps (LD0..LD7 their count), BTN3 recall, BTN2 clear', async () => {
  const p = await made('stopwatch-arduino');
  assert.deepEqual(await emulate(p, 1300, [...press('BTN0', 200), ...press('BTN1', 700), ['BTN1', 900]]), [['LD1'], ['Time    01.08   ', 'Laps 02  running']]);
  assert.deepEqual(await emulate(p, 1500, [...press('BTN0', 200), ...press('BTN1', 700), ...press('BTN0', 900), ['BTN3', 1200]]), [['LD0'], ['Lap 01  00.50   ', 'Laps 01  stopped']]);   // (BTN1 0.5 s after BTN0: its firmware Silinx's avr-gcc's since #7787, arduino-cli's 00.49 before)
  assert.deepEqual(await emulate(p, 1500, [...press('BTN0', 200), ...press('BTN0', 600), ['BTN2', 1100]]), [[], ['Time    00.00   ', 'Laps 00  stopped']]);
});

test('#5874 clock-arduino: HH:MM, its colon blinking, the seconds on LD0..LD5, LD7 each second\'s first half; BTN3 / BTN2 hours / minutes + 1, BTN0 MM:SS, SW1 12-hour', async () => {
  const p = await made('clock-arduino');
  assert.deepEqual(await emulate(p, 1300), [['LD0', 'LD7'], ['     00:00      ', '24-hour         ']]);
  assert.deepEqual(await emulate(p, 1300, [...press('BTN3', 200), ['BTN3', 400], ['BTN2', 600]]), [['LD0', 'LD7'], ['     02:01      ', '24-hour         ']]);
  assert.deepEqual(await emulate(p, 1300, [['BTN0', 200]]), [['LD0', 'LD7'], ['     00:01      ', 'Minutes:seconds ']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 100], ...press('BTN3', 200), ...press('BTN3', 400), ['BTN3', 600]]), [['LD0', 'LD7'], ['     03:00      ', '12-hour AM      ']]);
});

test('#5874 lock-arduino: SW3..SW0 the digit (LD7..LD4), BTN0 Enter: 2 0 2 6 opens (LD0); a wrong one locks out 3 s (LD2)', async () => {
  const p = await made('lock-arduino');
  assert.deepEqual(await emulate(p, 1000, [['SW0', 100], ['SW2', 100]]), [['LD4', 'LD6'], ['Code _ _ _ _    ', 'Digit 5         ']]);
  const code = [['SW1', 100], ...press('BTN0', 200), ['SW1', 400, false], ...press('BTN0', 500), ['SW1', 700], ...press('BTN0', 800), ['SW2', 1000], ['BTN0', 1100]];
  assert.deepEqual(await emulate(p, 2000, code), [['LD0', 'LD5', 'LD6'], ['Code 2 0 2 6    ', 'Open            ']]);
  assert.deepEqual(await emulate(p, 1500, [['SW0', 100], ...press('BTN0', 300)]), [['LD2', 'LD4'], ['Code 1 _ _ _    ', 'Wait 2 s        ']]);
});

test('#6171 uart-arduino: its Simulation Properties\' stimulus types "Hi" on its USB serial port\'s terminal, echoed, LD0..LD7 its last character; BTN0 sends the message; no warning', async () => {
  const p = await made('uart-arduino');
  const s = await ok('simulate', { project: p.name, top: p.sys });
  assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['600 ms', 'uart.stim.json', { 'uno.usb': 'HiHello from Silinx!\r\n' }]);
  // ('i', 0x69: LD0, LD3, LD5, LD6)
  assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k]) => k), ['LD0', 'LD3', 'LD5', 'LD6']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

test('#10449 blinky-arduino and uart-arduino made on the Nano: checked, their LEDs, their LCD and their terminal as on the Uno, no warning', async () => {
  const p = await made('blinky-arduino', 'arduino-nano');
  const c = await ok('check_drawing', { project: p.name, file: p.sys });
  assert.deepEqual([c.data.errors, c.data.warnings, (await P.readProject(p.name)).board], [[], [], 'arduino-nano']);
  assert.deepEqual(await emulate(p, 1300), [['LD3'], ['Knight rider    ', 'Steps 0003  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 100]]), [['LD0', 'LD1'], ['Binary counter  ', 'Steps 0003  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [...press('BTN1', 200), ['BTN1', 400]]), [['LD4'], ['Knight rider    ', 'Steps 0010  sp 3']]);
  const u = await made('uart-arduino', 'arduino-nano'), s = await ok('simulate', { project: u.name, top: u.sys });
  assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['600 ms', 'uart.stim.json', { 'uno.usb': 'HiHello from Silinx!\r\n' }]);
  assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k]) => k), ['LD0', 'LD3', 'LD5', 'LD6']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

test('#10917 the six examples made on the Nano, the Mega 2560 and the Leonardo: their LEDs, their LCD and their terminal as on the Uno, BTN0 pressed, no warning', async () => {
  // (a Leonardo's SDA and SCL are its D2 and D3, BTN0's and BTN1's: its A4, the LCD's D7, was joined to D2, the LCD dark, BTN0 a short circuit)
  for (const board of ['arduino-nano', 'arduino-mega', 'arduino-leonardo']) {
    const run = async (n, ms = 1300) => emulate(await made(`${n}-arduino`, board), ms, [['BTN0', 900]]);
    assert.deepEqual(await run('blinky'), [['LD2'], ['Knight rider    ', 'Steps 0002  sp 6']], board);
    assert.deepEqual(await run('traffic', 6600), [['LD1', 'LD6'], ['Cars: yellow    ', '                ']], board);
    const [leds, lcd] = await run('stopwatch');
    assert.deepEqual([leds, lcd[1]], [[], 'Laps 00  running'], board);
    assert.match(lcd[0], /^Time {4}00\.3[89] {3}$/, board);   // (its start up to a hundredth later, its chip's)
    assert.deepEqual(await run('clock'), [['LD0', 'LD7'], ['     00:01      ', 'Minutes:seconds ']], board);
    assert.deepEqual(await run('lock'), [['LD2'], ['Code 0 _ _ _    ', 'Wait 3 s        ']], board);
    const u = await made('uart-arduino', board), s = await ok('simulate', { project: u.name, top: u.sys });
    assert.deepEqual([s.data.terminals, s.data.warnings, s.data.errors], [{ 'uno.usb': 'HiHello from Silinx!\r\n' }, [], []], board);
    assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k]) => k), ['LD0', 'LD3', 'LD5', 'LD6'], board);
  }
});

// Compile Firmware's two compilers (#5934): arduino-cli when config.json names it, else Silinx's avr-gcc, downloaded by
// its first use (#6165: these tests named none, so "the real arduino-cli" was avr-gcc, its download said first)
const STUB = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
const SHARED_GCC = path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
const compile = async (n) => {
  const p = { name: `${design(n)}_cc${++id}` };
  // (made as the interface makes it, a project of the user's: a compiler runs on a trusted project's text only, #2830)
  await P.createProject({ name: p.name, template: n });
  return { p, j: await waitJob(jobs, (await startFirmwareCompile(p.name, { node: 'uno' })).id, { timeoutMs: 280000 }) };
};
const byCli = n => `uno: its sketch uno/${design(n)}.ino (1 file(s) of uno/) for arduino-uno (arduino:avr:uno), by arduino-cli, in build/nodes/uno/firmware/.`;
const flash = (n, size) => `uno: its firmware uno/build/${design(n)}.hex, ${size} bytes of the flash.`;
// its memory report's lines (#6542): its flash, and the static data its build said (`ram`: checked against the report's
// file and the ATmega328P's 2048 bytes by memoryOf)
const memory = (size, ram) => ['Memory of uno (ATmega328P, Arduino Uno):', `  Flash: ${size} of 32256 bytes (${Math.round(100 * size / 32256)}%)`,
  `  RAM: ${ram} of 2048 bytes (${Math.round(100 * ram / 2048)}%), its static data (its global variables)`];
// the static data the job's lines say, the same as its memory report's file, a sketch's (some globals, far from full)
const memoryOf = async (p, j) => {
  const ram = Number(/^ {2}RAM: (\d+) of 2048/m.exec(j.lines.join('\n'))?.[1]);
  assert.ok(ram > 0 && ram < 1536, `its static data (${ram} bytes)`);
  assert.match(await P.readFile(p.name, 'build/nodes/uno/memory.txt'), new RegExp(`^RAM: ${ram} of 2048 bytes`, 'm'));
  return ram;
};

test('#6165 arduino-cli named, avr-gcc never downloaded (none kept here, no network): the lines arduino-cli\'s alone, no download said, no warning', { skip: process.platform === 'win32' && 'the stand-in for arduino-cli is a script run by its #! line, not on Windows' }, async () => {
  const was = process.env.SILINX_AVR_GCC_DIR, fetchWas = globalThis.fetch;
  process.env.SILINX_AVR_GCC_DIR = fs.mkdtempSync(path.join(tmp, 'no-avr-gcc-'));
  globalThis.fetch = async (url) => { throw new Error(`no network in this test: ${url}`); };
  await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': STUB } });
  try {
    for (const n of UNO) {
      const { j } = await compile(n);
      assert.equal(j.status, 'ok', j.lines.join('\n'));
      // (the stand-in's .hex: one word, 2 bytes)
      assert.deepEqual(j.lines, [byCli(n), flash(n, 2), ...memory(2, 0)], n);
    }
    assert.equal(fs.readdirSync(process.env.SILINX_AVR_GCC_DIR).length, 0, 'nothing downloaded');
  } finally {
    globalThis.fetch = fetchWas;
    if (was === undefined) delete process.env.SILINX_AVR_GCC_DIR; else process.env.SILINX_AVR_GCC_DIR = was;
    await writeConfig({ mode: 'silinx' });
  }
});

// the real arduino-cli and its AVR core, when this computer has them (config.json naming PATH's)
const real = await detectAvrCompiler({});
test('#5874 #6165 the real arduino-cli: each example\'s sketch compiled by Compile Firmware, its .hex the node\'s firmware; its lines exact, no warning', { skip: !real.available && `no arduino-cli with its AVR core here (${real.reason})`, timeout: 600000 }, async () => {
  await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': real.path } });
  try {
    for (const n of UNO) {
      const { p, j } = await compile(n);
      assert.equal(j.status, 'ok', j.lines.join('\n'));
      const fw = readFirmware('x.hex', await P.readFile(p.name, `uno/build/${design(n)}.hex`));
      assert.ok(!fw.error && fw.size > 2000, `${n}: a program of the flash (${fw.size} bytes)`);
      assert.deepEqual(j.lines, [byCli(n), flash(n, fw.size), ...memory(fw.size, await memoryOf(p, j))], n);
    }
  } finally { await writeConfig({ mode: 'silinx' }); }
});

// Silinx's avr-gcc (config.json naming no arduino-cli), the real package kept in the tests' shared folder: downloaded by
// the first run only, its two lines progress notes before the compile's (no warning), none on a later run
test('#5934 #6165 Silinx\'s avr-gcc: each example\'s sketch compiled by Compile Firmware, its lines exact (the download said on a first run only), no warning', { timeout: 600000 }, async () => {
  const was = process.env.SILINX_AVR_GCC_DIR;
  process.env.SILINX_AVR_GCC_DIR = was ?? SHARED_GCC;
  try {
    // (its download said by the first compile that needs it: here, or an earlier test's run building its firmware
    // first, #7787, the package then kept in this process; once at most)
    let said = 0;
    for (const n of UNO) {
      const first = !avrGccPresent();
      const { p, j } = await compile(n);
      assert.equal(j.status, 'ok', j.lines.join('\n'));
      const fw = readFirmware('x.hex', await P.readFile(p.name, `uno/build/${design(n)}.hex`));
      assert.ok(!fw.error && fw.size > 2000, `${n}: a program of the flash (${fw.size} bytes)`);
      const download = j.lines[0]?.startsWith('avr-gcc: ');
      if (download) said++;
      assert.ok(!download || first, `${n}: the download said only when the package was not kept`);
      assert.deepEqual(j.lines, [
        ...download ? [`avr-gcc: downloading @silinx/avr-gcc ${AVR_GCC.version} (about ${AVR_GCC.mb} MB, once: Arduino's compiler for the sketches) from npm's registry…`,
          `avr-gcc: @silinx/avr-gcc ${AVR_GCC.version} kept in ${avrGccDir()}.`] : [],
        `uno: its sketch uno/${design(n)}.ino (1 file(s) of uno/) for arduino-uno, by ${AVR_GCC_NAME}.`,
        flash(n, fw.size),
        ...memory(fw.size, await memoryOf(p, j)),
      ], n);
    }
    assert.ok(said <= 1, `the download said ${said} times`);
  } finally { if (was === undefined) delete process.env.SILINX_AVR_GCC_DIR; else process.env.SILINX_AVR_GCC_DIR = was; }
});
