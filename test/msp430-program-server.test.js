// The MSP430 LaunchPads programmed by the local server and the MCP (#6648, phase 4c; core/msp430-program.js,
// server/msp430-program.js, server/system-program.js), never a real board: mspdebug's, MSP430Flasher's and the USB
// listing's stand-ins (test/fixtures/mspdebug-stub, test/fixtures/msp430flasher-stub, test/fixtures/usb-devices-stub).
// Their command lines (mspdebug's tilib with prog and verify; MSP430Flasher's device, write, verify, VCC) and their lines
// read back (their errors with what to do). A G2ET's node: Program Node finds its eZ-FET by its USB id, mspdebug programs
// its .hex, the lines and the summary; MSP430Flasher when it is the one configured; no eZ-FET answering, a verify that
// fails, neither tool here: each said, the job failed, the plan says the tool's availability; its board not seen: the
// user may pick one; the MCP's program_board with node, its toolchain_info.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, writeConfig, waitJob, isolatedPath, ROOT, POSIX_ONLY } from './server-helpers.js';
import { msp430ProgramArgs, msp430ProgramLines, mspdebugQuoted } from '../core/msp430-program.js';
import { programSteps, stepLine, programRefusal } from '../core/system-program.js';
import { matchBoards } from '../core/system-usb.js';
import { processorProject } from '../core/processor-board.js';
import { readSystem } from '../core/system-doc.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const MSPDEBUG = path.join(ROOT, 'test/fixtures/mspdebug-stub/mspdebug');
const FLASHER = path.join(ROOT, 'test/fixtures/msp430flasher-stub/MSP430Flasher');
const EZFET = { vendor: '2047', product: '0013', serial: '9A6F1E2B', name: 'MSP Tools Driver' };
const NO_TOOL = 'neither mspdebug nor MSP430Flasher found (install one: on the PATH or in config.json\'s paths.mspdebug or paths.msp430flasher; Silinx installs neither)';
let tmp, oldPath, P, jobs, startSystemProgram, programPlan, TOOLS;
const cfgFile = f => path.join(process.env.SILINX_CONFIG_DIR, f);
const devices = list => fs.writeFileSync(cfgFile('usb-devices.json'), JSON.stringify(list));
const own = j => j.lines.filter(l => /^(Program( plan|: | summary)|  [a-z0-9]+: |System node \w+: |ERROR|WARNING|NOTE|Found FET|Device:|Erasing|Programming|Writing|Verifying|Done|\* )/.test(l));
const config = (paths) => writeConfig({ mode: 'silinx', paths: { 'usb-devices': USB, ...paths } });

before(async () => {
  // (its workspace's path with a space, a double quote and a single quote: each project's .hex path too, as a student's
  // projects folder may be; mspdebug's commands quote it; Windows allows no double quote in a name, #7424: its space and
  // single quote there, the double quote's quoting tested by mspdebugQuoted below)
  tmp = await scratchEnv(process.platform === 'win32' ? 'silinx msp430 \'prog-' : 'silinx msp430 "prog\'-');
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(path.dirname(process.execPath));
  await config({ mspdebug: MSPDEBUG });
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  ({ startSystemProgram, programPlan } = await import('../server/system-program.js'));
  ({ TOOLS } = await import('../server/mcp.js'));
});
afterEach(async () => {
  for (const k of ['STUB_MSPDEBUG_NO_BOARD', 'STUB_MSPDEBUG_VERIFY_FAIL', 'STUB_FLASHER_NO_BOARD']) delete process.env[k];
  await config({ mspdebug: MSPDEBUG });
});
after(() => { process.env.PATH = oldPath; fs.rmSync(tmp, { recursive: true, force: true }); });

// a LaunchPad's single device project, its firmware a .hex of 16 bytes at the G2553's flash
async function made(name, board = 'msp-exp430g2et') {
  await P.createProject({ name, kind: 'embedded', bench: false });
  const r = processorProject(await P.readProject(name), board);
  for (const w of r.writes) await P.writeFile(name, w.path, w.text);
  await P.updateProject(name, () => r.project);
  await P.writeFile(name, r.firmware, writeHex([{ address: 0xc000, bytes: Uint8Array.from({ length: 16 }, (_, i) => i) }]));
  return readSystem(r.writes[0].text).system.nodes[0];
}
const run = async (name, o = {}) => waitJob(jobs, (await startSystemProgram(name, o)).id, { timeoutMs: 30000 });
const argsOf = (name, tool) => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), `${tool}-args.json`), 'utf8'));

test('#6648 the command lines: mspdebug\'s tilib with prog and verify, MSP430Flasher\'s device, write, verify, VCC; refusals', () => {
  assert.deepEqual(msp430ProgramArgs('mspdebug', { board: 'msp-exp430g2et', image: '/w/p/g2et/build/g2et.hex' }), ['tilib', 'prog "/w/p/g2et/build/g2et.hex"', 'verify "/w/p/g2et/build/g2et.hex"']);
  // (a path as one word of mspdebug's command, by its own parser: in double quotes, its ", ' and \ escaped; a control
  // character, a second command, refused)
  assert.equal(mspdebugQuoted('/My Projects/a"b\'c\\d.hex'), '"/My Projects/a\\"b\\\'c\\\\d.hex"');
  assert.deepEqual(msp430ProgramArgs('mspdebug', { board: 'msp-exp430g2et', image: '/w/My Labs/g2et/build/g2et.hex' }), ['tilib', 'prog "/w/My Labs/g2et/build/g2et.hex"', 'verify "/w/My Labs/g2et/build/g2et.hex"']);
  assert.throws(() => msp430ProgramArgs('mspdebug', { board: 'msp-exp430g2et', image: '/w/a\nerase/g2et.hex' }), { message: '"/w/a\\nerase/g2et.hex": a path with a control character, which mspdebug\'s command line cannot hold' });
  assert.deepEqual(msp430ProgramArgs('MSP430Flasher', { board: 'msp-exp430fr2433', image: '/w/p/fr2433/build/fr2433.hex' }), ['-n', 'MSP430FR2433', '-w', '/w/p/fr2433/build/fr2433.hex', '-v', '-z', '[VCC]']);
  assert.throws(() => msp430ProgramArgs('mspdebug', { board: 'nucleo-f401re', image: '/a.hex' }), { message: 'nucleo-f401re is not an MSP430 LaunchPad' });
  assert.throws(() => msp430ProgramArgs('mspdebug', { board: 'msp-exp430g2et', image: '/a.elf' }), { message: '/a.elf: an MSP430 LaunchPad is programmed with its .hex' });
  assert.throws(() => msp430ProgramArgs('uniflash', { board: 'msp-exp430g2et', image: '/a.hex' }), { message: 'uniflash: Silinx programs an MSP430 LaunchPad with mspdebug or MSP430Flasher' });
});

test('#6648 their lines read back: the progress kept, the banner left out, the errors with what to do; the exit code', () => {
  assert.deepEqual(msp430ProgramLines('mspdebug', 'MSPDebug version 0.25\nFound FET: ttyACM0\nMSP430_Initialize: ttyACM0\nDevice: MSP430G2553 (id = 0x0003)\nWriting  128 bytes at c000 [section: .text]...\nDone, 128 bytes total\nVerifying  128 bytes at c000 [section: .text]...\n', 0),
    { lines: ['Found FET: ttyACM0', 'Device: MSP430G2553 (id = 0x0003)', 'Writing  128 bytes at c000 [section: .text]...', 'Done, 128 bytes total', 'Verifying  128 bytes at c000 [section: .text]...'], errors: [], ok: true });
  assert.deepEqual(msp430ProgramLines('mspdebug', 'tilib: MSP430_Initialize: Interface Communication error (error = 35)\ntilib: device initialization failed\n', 1).errors, [
    'tilib: MSP430_Initialize: Interface Communication error (error = 35) (no eZ-FET found: is the LaunchPad connected, and not used by another program, CCS or UniFlash?)',
    'tilib: device initialization failed (the eZ-FET found no MSP430: are the board\'s jumpers between the eZ-FET and the target in place?)']);
  assert.deepEqual(msp430ProgramLines('mspdebug', 'verify: mismatch at c010 (read 3f, expected 40)\n', 1).errors, ['verify: mismatch at c010 (read 3f, expected 40) (what was written does not read back: program it again)']);
  assert.deepEqual(msp430ProgramLines('MSP430Flasher', '* -----/|---- *\n*    /_   /   MSP Flasher v1.3.20  *\n* Found USB FET @ ttyACM0 <- Selected\n* Verified    : TRUE\n* Driver      : closed (No error)\n', 0),
    { lines: ['* Found USB FET @ ttyACM0 <- Selected', '* Verified    : TRUE', '* Driver      : closed (No error)'], errors: [], ok: true });
  // (an exit code not 0 with nothing said: the code said)
  assert.deepEqual(msp430ProgramLines('MSP430Flasher', '', 3), { lines: [], errors: ['MSP430Flasher exited with code 3'], ok: false });
});

test('#6648 the program\'s steps: a LaunchPad\'s board matched by its eZ-FET\'s USB id; by mspdebug or MSP430Flasher; no refusal now', () => {
  const sys = { nodes: [{ id: 'g2et', kind: 'mcu', board: 'msp-exp430g2et', interfaces: [] }], links: [] };
  const plan = { nodes: [{ id: 'g2et', kind: 'mcu', programmer: 'mspdebug', image: 'g2et/build/g2et.hex', state: 'up to date' }] };
  assert.equal(programRefusal(plan.nodes[0]), null);
  const [s] = programSteps(plan, matchBoards(sys, [EZFET]), [EZFET]);
  assert.deepEqual([s.refused, s.device.serial], [null, '9A6F1E2B']);
  assert.equal(stepLine(s), 'g2et: g2et/build/g2et.hex on USB 2047:0013, serial 9A6F1E2B (MSP Tools Driver), by mspdebug or MSP430Flasher over its eZ-FET');
  const [none] = programSteps(plan, matchBoards(sys, []), []);
  assert.deepEqual([none.refused, none.choose], ['no board connected for it (MSP-EXP430G2ET, USB 2047:0013)', true]);
});

test('#6648 a G2ET\'s Program: its eZ-FET by its USB id, mspdebug programs and verifies its .hex; the lines, the summary', { skip: POSIX_ONLY }, async () => {
  await made('lp1');
  devices([EZFET]);
  const j = await run('lp1', { node: 'g2et' });
  assert.equal(j.status, 'ok', j.error);
  const hex = path.join(P.projectDir('lp1'), 'g2et/build/g2et.hex');
  assert.deepEqual(own(j), [
    'Program plan (the FPGA nodes first, then the microcontrollers):',
    '  g2et: g2et/build/g2et.hex on USB 2047:0013, serial 9A6F1E2B (MSP Tools Driver), by mspdebug or MSP430Flasher over its eZ-FET',
    'WARNING: System node g2et: out of date (its last build left no record of its sources): its last build is programmed',   // (its .hex written here, not built)
    'System node g2et: programming g2et/build/g2et.hex.',
    'NOTE: g2et: mspdebug cannot pick a LaunchPad by its serial number: it programs the first one it finds.',
    'Found FET: ttyACM0', 'Device: MSP430G2553 (id = 0x0003)', 'Erasing...', 'Programming...',
    'Writing  128 bytes at c000 [section: .text]...', 'Writing   32 bytes at ffe0 [section: __interrupt_vector_1]...', 'Done, 160 bytes total',
    'Verifying  128 bytes at c000 [section: .text]...', 'Verifying   32 bytes at ffe0 [section: __interrupt_vector_1]...',
    'System node g2et: programmed.',
    'Program summary (each board in turn):', '  g2et: programmed, g2et/build/g2et.hex by mspdebug (eZ-FET) on USB 2047:0013, serial 9A6F1E2B (MSP Tools Driver)',
    'Program: 1 node(s) programmed (g2et), 0 failed, 0 not programmed.']);
  // (its path, with a space and quotes, quoted in mspdebug's commands; split by mspdebug's parser, each command's path is
  // the .hex's, which it found)
  assert.match(hex, / .*".*'/);
  const q = `"${hex.replace(/["'\\]/g, '\\$&')}"`;
  assert.deepEqual(argsOf('lp1', 'mspdebug'), { args: ['tilib', `prog ${q}`, `verify ${q}`], words: [['prog', hex], ['verify', hex]], size: fs.statSync(hex).size });
  assert.deepEqual(j.result.nodes.map(n => [n.id, n.status, n.programmer]), [['g2et', 'programmed', 'mspdebug (eZ-FET)']]);
  assert.deepEqual((await programPlan('lp1', { node: 'g2et' })).steps[0].tool, { name: 'mspdebug', available: true, reason: 'mspdebug found (config.json\'s paths.mspdebug)' });
});

test('#6648 an FR2433\'s Program by MSP430Flasher, the one configured: its device, its .hex written and verified', { skip: POSIX_ONLY }, async () => {
  await made('lp2', 'msp-exp430fr2433');
  devices([EZFET]);
  await config({ msp430flasher: FLASHER });
  const j = await run('lp2', { node: 'fr2433' });
  assert.equal(j.status, 'ok', j.error);
  const hex = path.join(P.projectDir('lp2'), 'fr2433/build/fr2433.hex');
  assert.deepEqual(own(j).slice(3, 12), [
    'System node fr2433: programming fr2433/build/fr2433.hex.',
    'NOTE: fr2433: MSP430Flasher cannot pick a LaunchPad by its serial number: it programs the first one it finds.',
    '* Found USB FET @ ttyACM0 <- Selected', '* Accessing device...done', '* Loading file into device...done', '* Verifying memory (-v) ...done',
    '* Device      : MSP430FR2433', '* Verified    : TRUE', '* Starting target code execution...done']);
  assert.deepEqual(argsOf('lp2', 'msp430flasher').args, ['-n', 'MSP430FR2433', '-w', hex, '-v', '-z', '[VCC]']);
  assert.deepEqual(j.result.nodes.map(n => [n.id, n.status, n.programmer]), [['fr2433', 'programmed', 'MSP430Flasher (eZ-FET)']]);
  // (no FET found: said)
  process.env.STUB_FLASHER_NO_BOARD = '1';
  const f = await run('lp2', { node: 'fr2433' });
  assert.deepEqual(f.lines.filter(l => /^ERROR/.test(l)), [
    'ERROR (MSP430Flasher): Could not find MSP-FET430UIF on specified COM port (error = 57) (no eZ-FET found: is the LaunchPad connected, and not used by another program, CCS or UniFlash?)',
    'ERROR: System node fr2433: MSP430Flasher did not program it (exit code 57): Could not find MSP-FET430UIF on specified COM port (error = 57) (no eZ-FET found: is the LaunchPad connected, and not used by another program, CCS or UniFlash?)',
    'ERROR: the System node(s) fr2433 not programmed']);
});

test('#6648 what fails, said: no eZ-FET answering, a verify that fails, neither tool here; its board not seen', { skip: POSIX_ONLY }, async () => {
  await made('lp3');
  devices([EZFET]);
  process.env.STUB_MSPDEBUG_NO_BOARD = '1';
  let j = await run('lp3', { node: 'g2et' });
  assert.equal(j.status, 'error');
  assert.deepEqual(j.lines.filter(l => /^ERROR/.test(l)), [
    'ERROR (mspdebug): tilib: MSP430_Initialize: Interface Communication error (error = 35) (no eZ-FET found: is the LaunchPad connected, and not used by another program, CCS or UniFlash?)',
    'ERROR (mspdebug): tilib: device initialization failed (the eZ-FET found no MSP430: are the board\'s jumpers between the eZ-FET and the target in place?)',
    'ERROR: System node g2et: mspdebug did not program it (exit code 1): tilib: MSP430_Initialize: Interface Communication error (error = 35) (no eZ-FET found: is the LaunchPad connected, and not used by another program, CCS or UniFlash?)',
    'ERROR: the System node(s) g2et not programmed']);
  delete process.env.STUB_MSPDEBUG_NO_BOARD;
  process.env.STUB_MSPDEBUG_VERIFY_FAIL = '1';
  j = await run('lp3', { node: 'g2et' });
  assert.deepEqual(j.lines.filter(l => /^ERROR: System node/.test(l)), ['ERROR: System node g2et: mspdebug did not program it (exit code 1): verify: mismatch at c010 (read 3f, expected 40) (what was written does not read back: program it again)']);
  delete process.env.STUB_MSPDEBUG_VERIFY_FAIL;
  // (neither tool on this computer: said, the .hex for UniFlash; the page's plan says so)
  await config({ mspdebug: path.join(tmp, 'no-mspdebug') });
  j = await run('lp3', { node: 'g2et' });
  assert.deepEqual(j.lines.filter(l => /^ERROR: System node/.test(l)), [`ERROR: System node g2et: its programming needs mspdebug or MSP430Flasher on the local server: ${NO_TOOL}; or load its g2et/build/g2et.hex with UniFlash`]);
  assert.deepEqual((await programPlan('lp3', { node: 'g2et' })).steps[0].tool, { name: null, available: false, reason: NO_TOOL });
  // (its board not seen: the user may pick one)
  devices([]);
  const p = await programPlan('lp3', { node: 'g2et' });
  assert.deepEqual([p.steps[0].choose, p.steps[0].refused], [true, 'no board connected for it (MSP-EXP430G2ET, USB 2047:0013)']);
});

test('#6648 MCP: program_board with an MSP430 node, by mspdebug', { skip: POSIX_ONLY }, async () => {
  await made('lp4');
  devices([EZFET]);
  const tool = TOOLS.find(t => t.name === 'program_board');
  const r = await tool.run({ project: 'lp4', node: 'g2et' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text.split('\n')[0], 'Programmed the System node g2et: 1 node(s) programmed (g2et), 0 failed, 0 not programmed.');
  assert.deepEqual(r.data.nodes.map(n => [n.id, n.status, n.programmer, n.board]), [['g2et', 'programmed', 'mspdebug (eZ-FET)', 'USB 2047:0013, serial 9A6F1E2B (MSP Tools Driver)']]);

  // (toolchain_info says which programs it here)
  const info = await TOOLS.find(t => t.name === 'toolchain_info').run({});
  assert.deepEqual(info.text.split('\n').filter(l => /MSP430/.test(l)), ['mspdebug / MSP430Flasher (an MSP430 LaunchPad\'s Program): available: mspdebug found (config.json\'s paths.mspdebug).']);
  assert.deepEqual(info.data.msp430Programmer, { available: true, name: 'mspdebug', reason: 'mspdebug found (config.json\'s paths.mspdebug)' });
});
