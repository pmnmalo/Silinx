// A PIC24 board programmed by the local server and the MCP (#8492; core/pic24-program.js, server/pic24-program.js,
// server/bench-program.js), never a real board: MPLAB IPE's ipecmd and the USB listing are stand-ins
// (test/fixtures/ipecmd-stub, test/fixtures/usb-devices-stub). ipecmd's command line (its PKOB4 by its serial number, the
// part, the .hex programmed, verified, released from reset) and its lines read back (its errors with what to do). An
// Explorer 16/32's node: Program Device finds its PKOB4 by its USB id (not the board's MCP2221A USB-UART), ipecmd programs
// its .hex on the PKOB4 of that serial number, the lines and the summary; two Explorers, each programmed on its own; no
// PKOB4 answering, no target, a verify that fails, no ipecmd here: each said, the job failed, the plan says the tool's
// availability; ipecmd found in MPLAB X's folder; the MCP's program_board with node, its toolchain_info.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, waitJob, isolatedPath, ROOT, POSIX_ONLY } from './server-helpers.js';
import { pic24ProgramArgs, pic24IdentifyArgs, ipecmdLines } from '../core/pic24-program.js';
import { programSteps, stepLine, programRefusal } from '../core/bench-program.js';
import { matchBoards } from '../core/bench-usb.js';
import { processorProject } from '../core/processor-board.js';
import { readBenchModel } from '../core/bench-doc.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const IPECMD = path.join(ROOT, 'test/fixtures/ipecmd-stub/ipecmd');
// (a PKOB4 as the USB listing gives it: Microchip's vendor id; its product id here made up, any of Microchip's but the
// MCP2221A's 00dd, the Explorer's USB-UART, which is listed too and never taken for its debugger)
const PKOB4 = { vendor: '04d8', product: 'abcd', serial: 'BUR214500001', name: 'PKOB4' };
const PKOB4B = { ...PKOB4, serial: 'BUR214500002' };
const UART = { vendor: '04d8', product: '00dd', serial: '0001234567', name: 'MCP2221 USB-I2C/UART Combo', port: '/dev/cu.usbmodem1101' };
const NO_TOOL = 'MPLAB IPE\'s ipecmd not found (install MPLAB X IDE with MPLAB IPE: its ipecmd on the PATH, in MPLAB X\'s folder, or in config.json\'s paths.ipecmd; Silinx does not install it)';
let tmp, oldPath, P, jobs, startSystemProgram, programPlan, detectIpecmd, TOOLS;
const cfgFile = f => path.join(process.env.SILINX_CONFIG_DIR, f);
const devices = list => fs.writeFileSync(cfgFile('usb-devices.json'), JSON.stringify(list));
const own = j => j.lines.filter(l => /^(Program( plan|: | summary)|  [a-z0-9]+: |[a-z]\w*: |ERROR|WARNING|NOTE|Connecting|Target|Device|Erasing|Programming|Program |Verif|Release|Operation|program memory|The following)/.test(l.trim()));
const config = (paths) => writeConfig({ mode: 'silinx', paths: { 'usb-devices': USB, ...paths } });

before(async () => {
  // (its workspace's path with a space and a single quote: each project's .hex path too, one argument of ipecmd's -F)
  tmp = await scratchEnv('silinx pic24 \'prog-');
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(path.dirname(process.execPath));
  await config({ ipecmd: IPECMD });
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  ({ startSystemProgram, programPlan } = await import('../server/bench-program.js'));
  ({ detectIpecmd } = await import('../server/pic24-program.js'));
  ({ TOOLS } = await import('../server/mcp.js'));
});
afterEach(async () => {
  for (const k of ['STUB_IPECMD_NO_TOOL', 'STUB_IPECMD_NO_TARGET', 'STUB_IPECMD_VERIFY_FAIL']) delete process.env[k];
  await config({ ipecmd: IPECMD });
});
after(() => { process.env.PATH = oldPath; fs.rmSync(tmp, { recursive: true, force: true }); });

// an Explorer 16/32's single device project, its firmware a .hex of 4 words at 0x200
async function made(name) {
  await P.createProject({ name, start: 'multi', bench: false });
  const r = processorProject(await P.readProject(name), 'explorer-1632');
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  await P.updateProject(name, () => r.project);
  await P.writeFile(name, r.firmware, ':10040000000000000000000000000000000000000000EC\n:00000001FF\n');
  return readBenchModel(r.writes[0].text).system.nodes[0];
}
const run = async (name, o = {}) => waitJob(jobs, (await startSystemProgram(name, o)).id, { timeoutMs: 30000 });
const argsOf = name => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), 'ipecmd-args.json'), 'utf8'));

test('#8492 ipecmd\'s command lines: the PKOB4 by its serial number, the part, programmed, verified, released; Identify\'s; refusals', () => {
  assert.deepEqual(pic24ProgramArgs({ board: 'explorer-1632', image: '/w/My Labs/pic/build/pic.hex', serial: 'BUR214500001' }),
    ['-TPPKOB4', '-TSBUR214500001', '-P24FJ1024GB610', '-M', '-F/w/My Labs/pic/build/pic.hex', '-Y', '-OL']);
  // (no serial number: the first PKOB4 ipecmd finds)
  assert.deepEqual(pic24ProgramArgs({ board: 'explorer-1632', image: '/w/p.hex' }), ['-TPPKOB4', '-P24FJ1024GB610', '-M', '-F/w/p.hex', '-Y', '-OL']);
  // (Identify's: nothing written, the part's reset released)
  assert.deepEqual(pic24IdentifyArgs({ board: 'explorer-1632', serial: 'BUR214500002' }), ['-TPPKOB4', '-TSBUR214500002', '-P24FJ1024GB610', '-OL']);
  assert.throws(() => pic24IdentifyArgs({ board: 'explorer-1632', serial: null }), { message: 'Identify picks the board\'s debugger by its serial number' });
  assert.throws(() => pic24ProgramArgs({ board: 'explorer-1632', image: '/w/p.hex', serial: 'BUR1 -E' }), { message: '"BUR1 -E": not a debugger\'s serial number' });
  assert.throws(() => pic24ProgramArgs({ board: 'explorer-1632', image: '/w/a\nb/p.hex' }), { message: '"/w/a\\nb/p.hex": a path with a control character' });
  assert.throws(() => pic24ProgramArgs({ board: 'explorer-1632', image: '/w/p.elf' }), { message: '/w/p.elf: a PIC24 is programmed with its .hex' });
  assert.throws(() => pic24ProgramArgs({ board: 'nucleo-f401re', image: '/w/p.hex' }), { message: 'nucleo-f401re is not a PIC24 board Silinx programs' });
});

test('#8492 ipecmd\'s lines read back: the progress kept, the banner left out, the errors with what to do; the exit code', () => {
  assert.deepEqual(ipecmdLines('*****\n\nConnecting to MPLAB PKOB 4...\nCurrently loaded versions:\nApplication version...........00.07.13\nTarget device PIC24FJ1024GB610 found.\nErasing...\nProgramming/Verify complete\n Program Succeeded.\nVerify Succeeded.\nOperation Succeeded\n', 0),
    { lines: ['Connecting to MPLAB PKOB 4...', 'Target device PIC24FJ1024GB610 found.', 'Erasing...', 'Programming/Verify complete', 'Program Succeeded.', 'Verify Succeeded.', 'Operation Succeeded'], errors: [], ok: true });
  assert.deepEqual(ipecmdLines('Tool with the serial number BUR1 not found.\nOperation Failed\n', 1).errors,
    ['Tool with the serial number BUR1 not found. (no PKOB4 found: is the board connected, and not used by another program, MPLAB X or MPLAB IPE?)']);
  assert.deepEqual(ipecmdLines('Target device was not found (could not detect target voltage VDD).\nOperation Failed\n', 1).errors,
    ['Target device was not found (could not detect target voltage VDD). (the PKOB4 found no PIC24: is the board powered and its PIM in place?)']);
  assert.deepEqual(ipecmdLines('Verify failed at address 0x200.\n', 1).errors, ['Verify failed at address 0x200. (what was written does not read back: program it again)']);
  // (its last word alone: said; an exit code not 0 with nothing said: the code said)
  assert.deepEqual(ipecmdLines('Operation Failed\n', 1).errors, ['Operation Failed']);
  assert.deepEqual(ipecmdLines('', 3), { lines: [], errors: ['ipecmd exited with code 3'], ok: false });
});

test('#8492 the program\'s steps: an Explorer\'s board matched by its PKOB4, not its MCP2221A; by ipecmd; no refusal now', () => {
  const sys = { nodes: [{ id: 'pic', kind: 'mcu', board: 'explorer-1632', interfaces: [] }], links: [] };
  const plan = { nodes: [{ id: 'pic', kind: 'mcu', programmer: 'pickit', image: 'pic/build/pic.hex', state: 'up to date' }] };
  assert.equal(programRefusal(plan.nodes[0]), null);
  const [s] = programSteps(plan, matchBoards(sys, [UART, PKOB4]), [UART, PKOB4]);
  assert.deepEqual([s.refused, s.device.serial], [null, 'BUR214500001']);
  assert.equal(stepLine(s), 'pic: pic/build/pic.hex on USB 04d8:abcd, serial BUR214500001 (PKOB4), by MPLAB IPE (ipecmd) over its PKOB4');
  // (its USB-UART alone: no board for it)
  const [none] = programSteps(plan, matchBoards(sys, [UART]), [UART]);
  assert.deepEqual([none.refused, none.choose], ['no board connected for it (Explorer 16/32, USB 04d8)', true]);
});

test('#8492 an Explorer\'s Program: its PKOB4 by its USB id and serial number, ipecmd programs and verifies its .hex; the lines, the summary', { skip: POSIX_ONLY }, async () => {
  await made('ex1');
  devices([UART, PKOB4]);
  const j = await run('ex1', { node: 'pic' });
  assert.equal(j.status, 'ok', j.error);
  const hex = path.join(P.projectDir('ex1'), 'pic/build/pic.hex');
  assert.deepEqual(own(j), [
    'Program plan (the FPGA devices first, then the microcontrollers):',
    '  pic: pic/build/pic.hex on USB 04d8:abcd, serial BUR214500001 (PKOB4), by MPLAB IPE (ipecmd) over its PKOB4',
    'WARNING: pic: out of date (its last build left no record of its sources): its last build is programmed',   // (its .hex written here, not built)
    'pic: programming pic/build/pic.hex.',
    'Connecting to MPLAB PKOB 4...', 'Target voltage detected', 'Target device PIC24FJ1024GB610 found.', 'Device Revision Id  = 0x8', 'Erasing...',
    'The following memory area(s) will be programmed:', 'program memory: start address = 0x0, end address = 0x3ff', 'Programming/Verify complete', 'Program Succeeded.',
    'Verifying...', 'Verify Succeeded.', 'Release from reset', 'Operation Succeeded',
    'pic: programmed.',
    'Program summary (each board in turn):', '  pic: programmed, pic/build/pic.hex by MPLAB IPE (ipecmd) on USB 04d8:abcd, serial BUR214500001 (PKOB4)',
    'Program: 1 device(s) programmed (pic), 0 failed, 0 not programmed.']);
  assert.equal(j.lines.filter(l => /^(WARNING|ERROR|NOTE)/.test(l)).length, 1);   // (the warning above, alone)
  // (its path, with a space and a quote, one argument)
  assert.match(hex, / .*'/);
  assert.deepEqual(argsOf('ex1'), { args: ['-TPPKOB4', '-TSBUR214500001', '-P24FJ1024GB610', '-M', `-F${hex}`, '-Y', '-OL'], size: fs.statSync(hex).size });
  assert.deepEqual(j.result.nodes.map(n => [n.id, n.status, n.programmer]), [['pic', 'programmed', 'MPLAB IPE (ipecmd)']]);
  assert.deepEqual((await programPlan('ex1', { node: 'pic' })).steps[0].tool, { name: 'ipecmd', available: true, reason: 'ipecmd found (config.json\'s paths.ipecmd)' });
});

test('#8492 two Explorers: the one picked by hand programmed on its PKOB4\'s serial number; one with no serial number, noted', { skip: POSIX_ONLY }, async () => {
  await made('ex2');
  devices([PKOB4, PKOB4B]);
  // (two of its kind, neither stored: the user picks one)
  const p = await programPlan('ex2', { node: 'pic' });
  assert.deepEqual([p.steps[0].choose, p.steps[0].candidates.map(d => d.serial)], [true, ['BUR214500001', 'BUR214500002']]);
  const j = await run('ex2', { node: 'pic', chosen: { pic: 'BUR214500002' } });
  assert.equal(j.status, 'ok', j.error);
  assert.deepEqual(j.lines.filter(l => /^WARNING/.test(l)), ['WARNING: pic: its board chosen by hand: USB 04d8:abcd, serial BUR214500002 (PKOB4); out of date (its last build left no record of its sources): its last build is programmed']);
  assert.equal(argsOf('ex2').args[1], '-TSBUR214500002');
  // (a PKOB4 with no serial number, the only one: the first ipecmd finds, noted)
  devices([{ ...PKOB4, serial: null }]);
  const k = await run('ex2', { node: 'pic' });
  assert.equal(k.status, 'ok', k.error);
  assert.deepEqual(k.lines.filter(l => /^NOTE/.test(l)), ['NOTE: pic: its PKOB4 gives no serial number: ipecmd programs the first one it finds.']);
  assert.deepEqual(argsOf('ex2').args.slice(0, 2), ['-TPPKOB4', '-P24FJ1024GB610']);
});

test('#8492 what fails, said: no PKOB4 answering, no target, a verify that fails, no ipecmd here; ipecmd in MPLAB X\'s folder', { skip: POSIX_ONLY }, async () => {
  await made('ex3');
  devices([PKOB4]);
  process.env.STUB_IPECMD_NO_TOOL = '1';
  let j = await run('ex3', { node: 'pic' });
  assert.equal(j.status, 'error');
  const noTool = 'Tool with the serial number BUR214500001 not found. (no PKOB4 found: is the board connected, and not used by another program, MPLAB X or MPLAB IPE?)';
  assert.deepEqual(j.lines.filter(l => /^ERROR/.test(l)), [`ERROR (ipecmd): ${noTool}`, `ERROR: pic: ipecmd did not program it (exit code 1): ${noTool}`, 'ERROR: the device(s) pic not programmed']);
  delete process.env.STUB_IPECMD_NO_TOOL;
  process.env.STUB_IPECMD_NO_TARGET = '1';
  j = await run('ex3', { node: 'pic' });
  assert.deepEqual(j.lines.filter(l => /^ERROR: \w+: /.test(l)), ['ERROR: pic: ipecmd did not program it (exit code 1): Target device was not found (could not detect target voltage VDD). (the PKOB4 found no PIC24: is the board powered and its PIM in place?)']);
  delete process.env.STUB_IPECMD_NO_TARGET;
  process.env.STUB_IPECMD_VERIFY_FAIL = '1';
  j = await run('ex3', { node: 'pic' });
  assert.deepEqual(j.lines.filter(l => /^ERROR: \w+: /.test(l)), ['ERROR: pic: ipecmd did not program it (exit code 1): Verify failed at address 0x200: read 0x000000, expected 0x0f8000. (what was written does not read back: program it again)']);
  delete process.env.STUB_IPECMD_VERIFY_FAIL;
  // (no ipecmd on this computer: said, its .hex for MPLAB IPE; the page's plan says so)
  await config({});
  const none = path.join(tmp, 'no-mplabx');
  assert.deepEqual(await detectIpecmd(null, [none]), { available: false, path: null, reason: NO_TOOL });
  await config({ ipecmd: path.join(tmp, 'no-ipecmd') });
  j = await run('ex3', { node: 'pic' });
  const why = `config.json's paths.ipecmd (${path.join(tmp, 'no-ipecmd')}) is not MPLAB IPE's ipecmd`;
  assert.deepEqual(j.lines.filter(l => /^ERROR: \w+: /.test(l)), [`ERROR: pic: its programming needs MPLAB IPE on the local server: ${why}; or load its pic/build/pic.hex with MPLAB IPE`]);
  assert.deepEqual((await programPlan('ex3', { node: 'pic' })).steps[0].tool, { name: 'ipecmd', available: false, reason: why });
  // (MPLAB X's install folders, the newest version's)
  const mplabx = path.join(tmp, 'mplabx');
  for (const v of ['v6.15', 'v6.25']) {
    fs.mkdirSync(path.join(mplabx, v, 'mplab_platform', 'bin'), { recursive: true });
    fs.copyFileSync(IPECMD, path.join(mplabx, v, 'mplab_platform', 'bin', 'ipecmd.sh'));
    fs.chmodSync(path.join(mplabx, v, 'mplab_platform', 'bin', 'ipecmd.sh'), 0o755);
  }
  assert.deepEqual(await detectIpecmd({ paths: {} }, [none, mplabx]), { available: true, path: path.join(mplabx, 'v6.25', 'mplab_platform', 'bin', 'ipecmd.sh'), reason: 'ipecmd found (MPLAB X v6.25)' });
  // (its board not seen: the user may pick one)
  devices([UART]);
  const p = await programPlan('ex3', { node: 'pic' });
  assert.deepEqual([p.steps[0].choose, p.steps[0].refused], [true, 'no board connected for it (Explorer 16/32, USB 04d8)']);
});

test('#10951 ipecmd in MPLAB IPE\'s own folder (mplab_platform/mplab_ipe), as MPLAB X 6.35 has it, or in bin; the newest version\'s first, whichever its place', { skip: POSIX_ONLY }, async () => {
  const mplabx = path.join(tmp, 'mplabx-ipe'), at = (v, place) => path.join(mplabx, v, 'mplab_platform', place, 'ipecmd.sh');
  const put = (v, place) => { fs.mkdirSync(path.dirname(at(v, place)), { recursive: true }); fs.writeFileSync(at(v, place), '#!/bin/sh\nexit 9\n', { mode: 0o755 }); };
  const found = (v, place) => ({ available: true, path: at(v, place), reason: `ipecmd found (MPLAB X ${v})` });
  const detect = () => detectIpecmd({ paths: {} }, [mplabx]);
  // (an install without MPLAB IPE: MDB's folder there, no ipecmd)
  fs.mkdirSync(path.join(mplabx, 'v6.35', 'mplab_platform', 'bin'), { recursive: true });
  assert.deepEqual(await detect(), { available: false, path: null, reason: NO_TOOL });
  put('v6.35', 'mplab_ipe');
  assert.deepEqual(await detect(), found('v6.35', 'mplab_ipe'));
  put('v6.20', 'bin');
  assert.deepEqual(await detect(), found('v6.35', 'mplab_ipe'));
  put('v6.40', 'bin');
  assert.deepEqual(await detect(), found('v6.40', 'bin'));
  put('v6.40', 'mplab_ipe');
  assert.deepEqual(await detect(), found('v6.40', 'mplab_ipe'), 'both places: MPLAB IPE\'s own');
});

test('#8492 MCP: program_board with an Explorer\'s node, by ipecmd; toolchain_info\'s line', { skip: POSIX_ONLY }, async () => {
  await made('ex4');
  devices([UART, PKOB4]);
  const tool = TOOLS.find(t => t.name === 'program_board');
  const r = await tool.run({ project: 'ex4', device: 'pic' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text.split('\n')[0], 'Programmed pic: 1 device(s) programmed (pic), 0 failed, 0 not programmed.');
  assert.deepEqual(r.data.devices.map(n => [n.id, n.status, n.programmer, n.board]), [['pic', 'programmed', 'MPLAB IPE (ipecmd)', 'USB 04d8:abcd, serial BUR214500001 (PKOB4)']]);
  const info = await TOOLS.find(t => t.name === 'toolchain_info').run({});
  assert.deepEqual(info.text.split('\n').filter(l => /ipecmd/.test(l)), ['MPLAB IPE\'s ipecmd (a PIC24\'s Program and Identify): available: ipecmd found (config.json\'s paths.ipecmd).']);
  assert.deepEqual(info.data.ipecmd, { available: true, reason: 'ipecmd found (config.json\'s paths.ipecmd)' });
});
