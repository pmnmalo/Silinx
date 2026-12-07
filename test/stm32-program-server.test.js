// The STM32 boards programmed by the local server and the MCP (#6647, phase 5b; core/stm32-openocd.js,
// server/system-program.js), never a real board: OpenOCD's and the USB listing's stand-ins (test/fixtures/openocd-stub,
// test/fixtures/usb-devices-stub). Its OpenOCD script (the ST-Link, by its serial number; the part's target; a Blue
// Pill's IDCODE not checked; `program … verify reset exit`) and OpenOCD's lines read back (its errors with what to do).
// A Nucleo's node: Program Node finds its ST-Link by its USB id, OpenOCD programs its .hex, the lines and the summary;
// no ST-Link answering, a verify that fails, no OpenOCD here: each said, the job failed; its board not seen: the user
// may pick one (or the browser); the plan says OpenOCD's availability (the page offers the browser without it); the
// MCP's program_board with node.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, waitJob, isolatedPath, ROOT, POSIX_ONLY } from './server-helpers.js';
import { stm32OpenocdScript, stm32OpenocdLines } from '../core/stm32-openocd.js';
import { programSteps, stepLine } from '../core/system-program.js';
import { matchBoards } from '../core/system-usb.js';
import { processorProject } from '../core/processor-board.js';
import { readSystem } from '../core/system-doc.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const OPENOCD = path.join(ROOT, 'test/fixtures/openocd-stub/openocd');
const STLINK = { vendor: '0483', product: '374b', serial: '066DFF555', name: 'STM32 STLink' };
let tmp, oldPath, P, jobs, startSystemProgram, programPlan, TOOLS;
const cfgFile = f => path.join(process.env.SILINX_CONFIG_DIR, f);
const devices = list => fs.writeFileSync(cfgFile('usb-devices.json'), JSON.stringify(list));
const own = j => j.lines.filter(l => /^(Program( plan|: | summary)|  [a-z]+: |System node \w+: |ERROR|WARNING|\*\* |Info : )/.test(l));

before(async () => {
  tmp = await scratchEnv('silinx-stm32-program-');
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(path.dirname(process.execPath));
  await writeConfig({ mode: 'silinx', paths: { openocd: OPENOCD, 'usb-devices': USB } });
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  ({ startSystemProgram, programPlan } = await import('../server/system-program.js'));
  ({ TOOLS } = await import('../server/mcp.js'));
});
afterEach(() => { delete process.env.STUB_OPENOCD_NO_BOARD; delete process.env.STUB_OPENOCD_VERIFY_FAIL; });
after(() => { process.env.PATH = oldPath; fs.rmSync(tmp, { recursive: true, force: true }); });

// a Nucleo's (or a Blue Pill's) single device project, its firmware a .hex of 16 bytes at the flash's start
async function made(name, board = 'nucleo-f401re') {
  await P.createProject({ name, kind: 'embedded', bench: false });
  const r = processorProject(await P.readProject(name), board);
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  await P.updateProject(name, () => r.project);
  await P.writeFile(name, r.firmware, writeHex([{ address: 0x08000000, bytes: Uint8Array.from({ length: 16 }, (_, i) => i) }]));
  return readSystem(r.writes[0].text).system.nodes[0];
}
const run = async (name, o = {}) => waitJob(jobs, (await startSystemProgram(name, o)).id, { timeoutMs: 30000 });
const scriptOf = name => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), 'build/nodes/nucleo/openocd/args.json'), 'utf8'));

test('#6647 OpenOCD\'s script: the ST-Link by its serial number, the part\'s target, a Blue Pill\'s IDCODE not checked; its lines read back', () => {
  assert.equal(stm32OpenocdScript({ board: 'nucleo-f401re', image: '/w/p/nucleo/build/nucleo.hex', serial: '066DFF555' }), [
    '# Silinx: a Nucleo-F401RE\'s STM32F401RE programmed through its ST-Link (#6647)',
    'source [find interface/stlink.cfg]', 'transport select hla_swd', 'adapter serial 066DFF555', 'source [find target/stm32f4x.cfg]',
    'program {/w/p/nucleo/build/nucleo.hex} verify reset exit', ''].join('\n'));
  assert.deepEqual(stm32OpenocdScript({ board: 'bluepill', image: '/w/p/bp/bp.elf' }).split('\n').slice(2, 6),
    ['transport select hla_swd', 'set CPUTAPID 0', 'source [find target/stm32f1x.cfg]', 'program {/w/p/bp/bp.elf} verify reset exit']);
  assert.throws(() => stm32OpenocdScript({ board: 'arduino-uno', image: '/a.hex' }), { message: 'no OpenOCD target for the board arduino-uno' });
  assert.throws(() => stm32OpenocdScript({ board: 'bluepill', image: '/a.bin' }), { message: '/a.bin: OpenOCD programs a .hex or an .elf' });
  assert.throws(() => stm32OpenocdScript({ board: 'bluepill', image: '/a{b}.hex' }), { message: '/a{b}.hex: a path OpenOCD\'s script cannot hold' });
  assert.deepEqual(stm32OpenocdLines('Open On-Chip Debugger 0.12.0\nInfo : Target voltage: 3.25\n** Programming Started **\nInfo : wrote 16 bytes from file x\n** Verified OK **\n'),
    { lines: ['Info : Target voltage: 3.25', '** Programming Started **', 'Info : wrote 16 bytes from file x', '** Verified OK **'], errors: [], ok: true });
  assert.deepEqual(stm32OpenocdLines('Error: open failed\nError: open failed\nError: init mode failed (unable to connect to the target)\n').errors, [
    'open failed (no ST-Link found: is the board, or its ST-Link, connected and not used by another program?)',
    'init mode failed (unable to connect to the target) (no target answered: is the board powered and its SWD wired?)']);
});

test('#6647 the program\'s steps: an STM32\'s board matched by its ST-Link\'s USB id, no serial port needed; by OpenOCD over its ST-Link', () => {
  const sys = { nodes: [{ id: 'nucleo', kind: 'mcu', board: 'nucleo-f401re', interfaces: [] }], links: [] };
  const plan = { nodes: [{ id: 'nucleo', kind: 'mcu', programmer: 'stlink', image: 'nucleo/build/nucleo.hex', state: 'up to date' }] };
  const [s] = programSteps(plan, matchBoards(sys, [STLINK]), [STLINK]);
  assert.deepEqual([s.refused, s.device.serial], [null, '066DFF555']);
  assert.equal(stepLine(s), 'nucleo: nucleo/build/nucleo.hex on USB 0483:374b, serial 066DFF555 (STM32 STLink), by OpenOCD over its ST-Link');
  const [none] = programSteps(plan, matchBoards(sys, []), []);
  assert.deepEqual([none.refused, none.choose], ['no board connected for it (Nucleo-F401RE, USB 0483:374b or 0483:3752)', true]);
});

test('#6647 a Nucleo\'s Program: its ST-Link by its USB id, OpenOCD programs its .hex; the lines, the summary', { skip: POSIX_ONLY }, async () => {
  await made('nu1');
  devices([STLINK]);
  const j = await run('nu1', { node: 'nucleo' });
  assert.equal(j.status, 'ok', j.error);
  assert.deepEqual(own(j), [
    'Program plan (the FPGA nodes first, then the microcontrollers):',
    '  nucleo: nucleo/build/nucleo.hex on USB 0483:374b, serial 066DFF555 (STM32 STLink), by OpenOCD over its ST-Link',
    'WARNING: System node nucleo: out of date (its last build left no record of its sources): its last build is programmed',   // (its .hex written here, not built)
    'System node nucleo: programming nucleo/build/nucleo.hex.',
    'Info : STLINK V2J37M26 (API v2) VID:PID 0483:374B', 'Info : Target voltage: 3.250000', '** Programming Started **',
    `Info : wrote ${fs.statSync(path.join(P.projectDir('nu1'), 'nucleo/build/nucleo.hex')).size} bytes from file ${path.join(P.projectDir('nu1'), 'nucleo/build/nucleo.hex')}`,
    '** Programming Finished **', '** Verify Started **', '** Verified OK **', '** Resetting Target **',
    'System node nucleo: programmed.',
    'Program summary (each board in turn):', '  nucleo: programmed, nucleo/build/nucleo.hex by OpenOCD (ST-Link) on USB 0483:374b, serial 066DFF555 (STM32 STLink)',
    'Program: 1 node(s) programmed (nucleo), 0 failed, 0 not programmed.']);
  const s = scriptOf('nu1');
  assert.deepEqual([s.args, s.programs.map(p => p.file)], [['-f', 'program.tcl'], [path.join(P.projectDir('nu1'), 'nucleo/build/nucleo.hex')]]);
  assert.match(s.tcl, /^adapter serial 066DFF555$/m);
  assert.deepEqual(j.result.nodes.map(n => [n.id, n.status, n.programmer]), [['nucleo', 'programmed', 'OpenOCD (ST-Link)']]);
});

test('#6647 what fails, said: no ST-Link answering, a verify that fails, no OpenOCD here; its board not seen', { skip: POSIX_ONLY }, async () => {
  await made('nu2');
  devices([STLINK]);
  process.env.STUB_OPENOCD_NO_BOARD = '1';
  let j = await run('nu2', { node: 'nucleo' });
  assert.equal(j.status, 'error');
  assert.deepEqual(j.lines.filter(l => /^ERROR/.test(l)), [
    'ERROR (OpenOCD): open failed (no ST-Link found: is the board, or its ST-Link, connected and not used by another program?)',
    'ERROR: System node nucleo: OpenOCD did not program it (exit code 1): open failed (no ST-Link found: is the board, or its ST-Link, connected and not used by another program?)',
    'ERROR: the System node(s) nucleo not programmed']);
  delete process.env.STUB_OPENOCD_NO_BOARD;
  process.env.STUB_OPENOCD_VERIFY_FAIL = '1';
  j = await run('nu2', { node: 'nucleo' });
  assert.deepEqual(j.lines.filter(l => /^ERROR: System node/.test(l)), ['ERROR: System node nucleo: OpenOCD did not program it (exit code 1): checksum mismatch - attempting binary compare']);
  delete process.env.STUB_OPENOCD_VERIFY_FAIL;
  // (no OpenOCD on this computer: said, the page's plan says so)
  await writeConfig({ mode: 'silinx', paths: { openocd: path.join(tmp, 'no-openocd'), 'usb-devices': USB } });
  try {
    j = await run('nu2', { node: 'nucleo' });
    assert.deepEqual(j.lines.filter(l => /^ERROR: System node/.test(l)), ['ERROR: System node nucleo: its programming needs OpenOCD on the local server: OpenOCD not found (install it: on the PATH or in config.json\'s paths.openocd; Silinx does not install it); or program it from the browser, over WebUSB']);
    const plan = await programPlan('nu2', { node: 'nucleo' });
    assert.deepEqual(plan.steps[0].tool, { name: 'OpenOCD', available: false, reason: 'OpenOCD not found (install it: on the PATH or in config.json\'s paths.openocd; Silinx does not install it)' });
  } finally { await writeConfig({ mode: 'silinx', paths: { openocd: OPENOCD, 'usb-devices': USB } }); }
  assert.deepEqual((await programPlan('nu2', { node: 'nucleo' })).steps[0].tool, { name: 'OpenOCD', available: true, reason: 'OpenOCD 0.12.0 found' });
  // (its board not seen: the user may pick one, or program it from the browser)
  devices([]);
  const p = await programPlan('nu2', { node: 'nucleo' });
  assert.deepEqual([p.steps[0].choose, p.steps[0].refused], [true, 'no board connected for it (Nucleo-F401RE, USB 0483:374b or 0483:3752)']);
});

test('#6647 MCP: program_board with an STM32 node, by OpenOCD; a Blue Pill\'s ST-Link V2 dongle', { skip: POSIX_ONLY }, async () => {
  await made('nu3');
  devices([STLINK]);
  const tool = TOOLS.find(t => t.name === 'program_board');
  const r = await tool.run({ project: 'nu3', node: 'nucleo' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text.split('\n')[0], 'Programmed the System node nucleo: 1 node(s) programmed (nucleo), 0 failed, 0 not programmed.');
  assert.deepEqual(r.data.nodes.map(n => [n.id, n.status, n.programmer, n.board]), [['nucleo', 'programmed', 'OpenOCD (ST-Link)', 'USB 0483:374b, serial 066DFF555 (STM32 STLink)']]);
  // (a Blue Pill: its ST-Link V2 dongle's USB id; its IDCODE not checked)
  await made('bp3', 'bluepill');
  devices([{ vendor: '0483', product: '3748', serial: '37FF', name: 'STM32 STLink' }]);
  const b = await tool.run({ project: 'bp3', node: 'bluepill' });
  assert.equal(b.isError, false, b.text);
  const tcl = JSON.parse(fs.readFileSync(path.join(P.projectDir('bp3'), 'build/nodes/bluepill/openocd/args.json'), 'utf8')).tcl;
  assert.match(tcl, /^set CPUTAPID 0\nsource \[find target\/stm32f1x\.cfg\]$/m);
});
