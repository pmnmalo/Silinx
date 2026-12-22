// A System's nodes programmed on their boards (#5489's part 3, #5447, server/bench-program.js), never a real board: the
// FPGA programmers faked (test/server-helpers.js makeFakes), arduino-cli's upload and the USB listing stand-ins
// (test/fixtures/arduino-cli-stub, test/fixtures/usb-devices-stub). The uart-avr example built: Program All, the FPGA
// node first by djtgcfg on its board by its serial number, then the Uno by arduino-cli upload on its port, their exact
// lines; two Unos: the Uno refused, the FPGA programmed; the board chosen by hand; a programmer failing, the next node
// going on; an untrusted project refused; the MCP's program_board with node and connected. Each programmer's own lines
// in the log (arduino-cli's too), then a summary a board, and each node's outcome in the job's result, kept when it
// fails (#6651). A CircuitPython node's program
// copied to a CIRCUITPY drive (a folder of the test's, SILINX_CIRCUITPY, #5697).
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, makeFakes, isolatedPath, writeConfig, makeBit, waitJob, ROOT, POSIX_ONLY } from './server-helpers.js';
import { fpgaSources } from '../core/bench-plan.js';
import { readBenchModel } from '../core/bench-doc.js';
import { avrAssemble } from '../core/avr-asm.js';
import { assembleProgram } from '../packages/silinx-pic24/src/asm.js';
import { asAssembly } from './xc16-example-build.mjs';
import { nexusBit } from './fixtures/open-bitstreams.js';
const pic24Assemble = text => assembleProgram(text).hex;

const USB = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
const CLI = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
let tmp, fakes, oldPath, P, jobs, startSystemProgram, TOOLS;
const cfgFile = f => path.join(process.env.SILINX_CONFIG_DIR, f);
const ADEPT = { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent USB Device' };
const port = (serial, address) => ({ port: { address, properties: { vid: '0x2341', pid: '0x0043', serialNumber: serial } } });
const boards = (devices, ports) => { fs.writeFileSync(cfgFile('usb-devices.json'), JSON.stringify(devices)); fs.writeFileSync(cfgFile('arduino-ports.json'), JSON.stringify(ports)); };
const uploads = () => { try { return JSON.parse(fs.readFileSync(cfgFile('uploads.json'), 'utf8')); } catch { return []; } };
const progLog = () => { try { return fs.readFileSync(process.env.FAKE_PROG_LOG, 'utf8'); } catch { return ''; } };
const own = j => j.lines.filter(l => /^(Program( plan|: | summary)|  [a-z]+: |(?!avrdude)[a-z]\w*: |ERROR: [a-z]\w*: |WARNING: [a-z]\w*: |NOTE: )/.test(l));

before(async () => {
  tmp = await scratchEnv('silinx-system-program-');
  fakes = await makeFakes(tmp);
  oldPath = process.env.PATH;
  // (the fakes, and node for the stand-ins' #! line)
  process.env.PATH = isolatedPath(fakes.prog, path.dirname(process.execPath));
  await writeConfig({ mode: 'silinx', paths: { adepttool: fakes.adept, 'usb-devices': USB, 'arduino-cli': CLI } });
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  ({ startSystemProgram } = await import('../server/bench-program.js'));
  ({ TOOLS } = await import('../server/mcp.js'));
});
afterEach(() => { delete process.env.FAKE_PROG_FAIL; delete process.env.STUB_UPLOAD_FAIL; fs.rmSync(cfgFile('uploads.json'), { force: true }); });
after(() => { process.env.PATH = oldPath; fs.rmSync(tmp, { recursive: true, force: true }); });

// the uart-avr example with its FPGA node built (a bitstream of its device, its build's record)
async function built(name, opts = {}) {
  await P.createProject({ name, template: 'uart-avr', ...opts });
  // (its Uno's .hex given: no .asm to assemble, #5933, the programming these tests are about; the example ships none,
  // #7787: its .asm's, written as a .hex by hand would be)
  await P.writeFile(name, 'uno/build/hello.hex', avrAssemble(await P.readFile(name, 'uno/hello.asm')).hex);
  await P.deleteFile(name, 'uno/hello.asm');
  const dir = path.join(P.projectDir(name), 'build/nodes/fpga/build');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'uart.bit'), makeBit({ design: 'uart.ncd;UserID=0xFFFFFFFF' }));
  const { takeBuildRecord, writeBuildRecord } = await import('../server/bench-plan.js');
  // (its System its bench's, #6477)
  const sys = readBenchModel(fs.readFileSync(path.join(P.projectDir(name), 'bench.circ.json'), 'utf8'), { path: 'bench.circ.json' }).system;
  const node = sys.nodes.find(n => n.id === 'fpga');
  await writeBuildRecord(name, node, await takeBuildRecord(name, node, fpgaSources(await P.fileTree(name), 'fpga')));
}
const run = async (name, o = {}) => waitJob(jobs, (await startSystemProgram(name, o)).id, { timeoutMs: 30000 });

test('#5489 Program All: the FPGA node by djtgcfg on its board by its serial number, then the Uno by arduino-cli upload on its port', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'all.log');
  await built('ua');
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  const j = await run('ua');
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(own(j), [
    'Program plan (the FPGA nodes first, then the microcontrollers):',
    '  fpga: build/nodes/fpga/build/uart.bit on USB 1443:0007, serial D1 (Digilent USB Device), over JTAG',
    '  uno: uno/build/hello.hex on USB 2341:0043, serial A1 (port /dev/cu.usbmodem101), by avrdude (arduino-cli upload)',
    'fpga: programming build/nodes/fpga/build/uart.bit.',
    'fpga: programmed.',
    'uno: programming uno/build/hello.hex.',
    'uno: programmed.',
    // (the summary, a line a board, #6651)
    'Program summary (each board in turn):',
    '  fpga: programmed, build/nodes/fpga/build/uart.bit by djtgcfg on USB 1443:0007, serial D1 (Digilent USB Device)',
    '  uno: programmed, uno/build/hello.hex by arduino-cli upload on USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)',
    'Program: 2 node(s) programmed (fpga, uno), 0 failed, 0 not programmed.',
  ]);
  // (what arduino-cli said, in the log as it said it, #6651)
  assert.ok(j.lines.includes('avrdude: 2 bytes of flash verified'), j.lines.join('\n'));
  assert.deepEqual(j.lines.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  assert.match(progLog(), /^djtgcfg prog -d SN:D1 -i 0 -f .*build\/nodes\/fpga\/build\/uart\.bit$/m);
  assert.deepEqual(uploads(), [['upload', '--fqbn', 'arduino:avr:uno', '--port', '/dev/cu.usbmodem101', '--input-file', path.join(P.projectDir('ua'), 'uno/build/hello.hex'), '--verify']]);
  // (each node's outcome, its board and what its programmer said, #6651)
  const { nodes, ...r } = j.result;
  assert.deepEqual(r, { programmed: ['fpga', 'uno'], failed: [], refused: [], given: [] });
  assert.deepEqual(nodes.map(({ said, ...x }) => x), [
    { id: 'fpga', status: 'programmed', image: 'build/nodes/fpga/build/uart.bit', programmer: 'djtgcfg', board: 'USB 1443:0007, serial D1 (Digilent USB Device)', error: null },
    { id: 'uno', status: 'programmed', image: 'uno/build/hello.hex', programmer: 'arduino-cli upload', board: 'USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)', error: null },
  ]);
  assert.deepEqual(nodes[1].said, ['avrdude: 2 bytes of flash verified']);
  assert.ok(nodes[0].said.some(l => /^Programming \(SRAM, volatile\) with djtgcfg/.test(l)), nodes[0].said.join('\n'));
  assert.ok(!nodes[0].said.some(l => /avrdude/.test(l)), 'the FPGA\'s lines its own');
});

test('#5489 two Unos: the Uno refused, the FPGA programmed; the board chosen by hand; a programmer failing, the next node going on', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'two.log');
  await built('two');
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101'), port('B2', '/dev/cu.usbmodem102')]);
  const j = await run('two');
  assert.equal(j.status, 'error');
  assert.deepEqual(own(j).slice(3), [
    'fpga: programming build/nodes/fpga/build/uart.bit.',
    'fpga: programmed.',
    'ERROR: uno: not programmed: 2 connected boards could be it (USB 2341:0043, serial A1 (port /dev/cu.usbmodem101); USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)): give it its board\'s serial number',
    'Program summary (each board in turn):',
    '  fpga: programmed, build/nodes/fpga/build/uart.bit by djtgcfg on USB 1443:0007, serial D1 (Digilent USB Device)',
    '  uno: not programmed: 2 connected boards could be it (USB 2341:0043, serial A1 (port /dev/cu.usbmodem101); USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)): give it its board\'s serial number',
    'Program: 1 node(s) programmed (fpga), 0 failed, 1 not programmed (uno).',
  ]);
  // (the job failed, its result kept: each node's outcome, #6651)
  assert.deepEqual(j.result.nodes.map(x => [x.id, x.status]), [['fpga', 'programmed'], ['uno', 'refused']]);
  assert.deepEqual(uploads(), []);
  // (by hand: the second, warned)
  const c = await run('two', { node: 'uno', chosen: { uno: '/dev/cu.usbmodem102' } });
  assert.equal(c.status, 'ok', c.lines.join('\n'));
  assert.deepEqual(c.lines.filter(l => /^WARNING/.test(l)), ['WARNING: uno: its board chosen by hand: USB 2341:0043, serial B2 (port /dev/cu.usbmodem102)']);
  assert.equal(uploads()[0][4], '/dev/cu.usbmodem102');
  // (djtgcfg failing: the Uno still programmed; avrdude failing: said)
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  process.env.FAKE_PROG_FAIL = 'djtgcfg';
  const f = await run('two');
  assert.deepEqual(f.lines.filter(l => /^ERROR: \w+: /.test(l)), ['ERROR: fpga: djtgcfg exited with code 1']);
  assert.deepEqual([f.result.failed, f.result.programmed], [['fpga'], ['uno']]);
  assert.ok(f.lines.includes('  fpga: failed, build/nodes/fpga/build/uart.bit by djtgcfg on USB 1443:0007, serial D1 (Digilent USB Device): djtgcfg exited with code 1'), f.lines.join('\n'));
  assert.ok(f.lines.includes('Program: 1 node(s) programmed (uno), 1 failed (fpga), 0 not programmed.'), f.lines.join('\n'));
  delete process.env.FAKE_PROG_FAIL;
  process.env.STUB_UPLOAD_FAIL = '1';
  const u = await run('two', { node: 'uno' });
  assert.deepEqual(u.lines.filter(l => /^ERROR: \w+: /.test(l)), ['ERROR: uno: arduino-cli upload failed (exit code 1): avrdude: stk500_recv(): programmer is not responding Failed uploading: uploading error: exit status 1']);
  // (what avrdude said, its lines as they came, and in the node's result, #6651)
  assert.ok(u.lines.includes('avrdude: stk500_recv(): programmer is not responding'), u.lines.join('\n'));
  assert.deepEqual(u.result.nodes[0].said, ['avrdude: stk500_recv(): programmer is not responding', 'Failed uploading: uploading error: exit status 1']);
  assert.equal(u.result.nodes[0].programmer, 'arduino-cli upload');
});

test('#5489 the refusals: an untrusted project, no such node, a node not built; MCP: program_board with node and connected', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'mcp.log');
  await built('un', { madeBy: 'mcp' });
  await assert.rejects(startSystemProgram('un', { node: '*' }), { status: 403, message: 'project \'un\' was made through the MCP server (by an assistant): programming the boards runs only once you trust it (Trust Project, in the console when the project opens)' });
  await built('mc');
  await assert.rejects(startSystemProgram('mc', { node: 'term' }), { status: 400, message: 'no device \'term\' to program on the bench of \'mc\' (fpga, uno)' });
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  fs.rmSync(path.join(P.projectDir('mc'), 'build/nodes/fpga/build/uart.bit'));
  const nb = await run('mc', { node: 'fpga' });
  assert.deepEqual(nb.lines.filter(l => /^ERROR/.test(l)), ['ERROR: fpga: not programmed: not built yet (no build/nodes/fpga/build/uart.bit yet): Build All first', 'ERROR: the device(s) fpga not programmed']);
  // MCP
  const tool = TOOLS.find(t => t.name === 'program_board');
  const r = await tool.run({ project: 'mc', device: 'uno' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text.split('\n')[0], 'Programmed uno: 1 node(s) programmed (uno), 0 failed, 0 not programmed.');
  assert.deepEqual([r.data.programmed, r.data.warnings, r.data.errors], [['uno'], [], []]);
  // (its node's outcome and what avrdude said, #6651)
  assert.deepEqual(r.data.devices, [{ id: 'uno', status: 'programmed', image: 'uno/build/hello.hex', programmer: 'arduino-cli upload', board: 'USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)', said: ['avrdude: 2 bytes of flash verified'], error: null }]);
  // (node, device's old name, kept one release, #7926: the same; data.node and data.nodes the same as device and devices)
  const o = await tool.run({ project: 'mc', node: 'uno' });
  assert.deepEqual([o.text.split('\n')[0], o.data.device, o.data.node, o.data.nodes], [r.text.split('\n')[0], 'uno', 'uno', r.data.devices]);
  await assert.rejects(tool.run({ project: 'mc', device: 'uno', node: 'fpga' }), { message: 'device or node (its old name), not both' });
  const h = await tool.run({ project: 'mc', device: 'uno', connected: 'A1' });
  assert.deepEqual(h.data.warnings, ['uno: its board chosen by hand: USB 2341:0043, serial A1 (port /dev/cu.usbmodem101)']);
  const all = await tool.run({ project: 'mc', device: '*' });
  assert.equal(all.isError, true);
  assert.deepEqual(all.data.errors, ['fpga: not programmed: not built yet (no build/nodes/fpga/build/uart.bit yet): Build All first', 'the device(s) fpga not programmed']);
  await assert.rejects(tool.run({ project: 'mc', device: '*', connected: 'A1' }), { message: 'connected: one device\'s board (device its id, not *)' });
  await assert.rejects(tool.run({ project: 'mc', device: 'uno', tool: 'djtgcfg' }), { message: 'device: a device of the bench is programmed with its board\'s own programmer (no tool, position or force)' });
  // (no device chosen on a bench of two: which one asked first, #7925)
  await assert.rejects(tool.run({ project: 'mc', connected: 'A1' }), { message: 'device: which device to program: uno, fpga (or * every one, Program All)' });
});

test('#7925 program_board with no device chosen: several on the bench asked for, none programmed on its own; one alone programmed; none refused', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'ask.log');
  await built('ask');
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  const tool = TOOLS.find(t => t.name === 'program_board');
  const before0 = [uploads().length, progLog()];
  // (two devices, an FPGA and an Uno: asked which, whatever its top; nothing run)
  await assert.rejects(tool.run({ project: 'ask' }), { message: 'device: which device to program: uno, fpga (or * every one, Program All)' });
  assert.deepEqual([uploads().length, progLog()], before0, 'nothing programmed');
  // (the FPGA taken off its bench: the Uno alone, programmed)
  const file = path.join(P.projectDir('ask'), 'bench.circ.json'), m = JSON.parse(fs.readFileSync(file, 'utf8'));
  const fpga = m.parts.find(x => x.label === 'fpga').id;
  fs.writeFileSync(file, JSON.stringify({ ...m, parts: m.parts.filter(x => x.id !== fpga), cables: [], wires: (m.wires || []).filter(w => !JSON.stringify(w).includes(`"${fpga}.`)) }, null, 2));
  const r = await tool.run({ project: 'ask' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text.split('\n')[0], 'Programmed uno: 1 node(s) programmed (uno), 0 failed, 0 not programmed.');
  // (nothing on its bench: refused)
  fs.writeFileSync(file, JSON.stringify({ ...m, parts: [], cables: [], wires: [] }, null, 2));
  await assert.rejects(tool.run({ project: 'ask' }), { message: 'the project \'ask\' has no device on its bench: place a board or a device on it, then program it' });
});

test('#6236 programPlan refuses an untrusted project (the plan the browser\'s Web Serial upload asks for first, its Trust Project button\'s text); a trusted one\'s plan as before', { skip: POSIX_ONLY }, async () => {
  const { programPlan } = await import('../server/bench-program.js');
  const { refusedProject } = await import('../core/trust.js');
  await built('unw', { madeBy: 'mcp' });
  const refusal = 'project \'unw\' was made through the MCP server (by an assistant): programming the boards runs only once you trust it (Trust Project, in the console when the project opens)';
  await assert.rejects(programPlan('unw', { node: 'uno' }), { status: 403, message: refusal });
  await assert.rejects(programPlan('unw'), { status: 403, message: refusal });
  assert.equal(refusedProject(refusal), 'unw');
  await built('trw');
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  const plan = await programPlan('trw', { node: 'uno' });
  assert.deepEqual(plan.steps.map(s => [s.id, s.refused ?? null, s.warning ?? null]), [['uno', null, null]]);
});

test('#5581 the Implement tree\'s, by the MCP: each node\'s plan state (its mark) by check_system; the PIC24\'s Program Node with no board for it (#8492)', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'pic', template: 'uart-fpga-pic24' });
  // (its PIC24's .hex given: no program to build, #5932, the programming this test is about; the assembly's, #7787, #7898)
  await asAssembly(P, 'pic', 'uart-fpga-pic24', 'lcd_uart');
  await P.writeFile('pic', 'pic/build/lcd_uart.hex', pic24Assemble(await P.readFile('pic', 'pic/lcd_uart.asm')));
  await P.deleteFile('pic', 'pic/lcd_uart.asm');
  const sys = await TOOLS.find(t => t.name === 'check_drawing').run({ project: 'pic', file: 'bench.circ.json' });
  assert.deepEqual(sys.data.plan.nodes.map(e => [e.id, e.state]), [['fpga', 'not built'], ['pic', 'given']]);
  boards([ADEPT], []);
  const r = await TOOLS.find(t => t.name === 'program_board').run({ project: 'pic', node: 'pic' });
  assert.equal(r.isError, true);
  // (a PIC24 programmed by MPLAB IPE since #8492: no PKOB4 connected, said)
  assert.deepEqual(r.data.errors, ['pic: not programmed: no board connected for it (Explorer 16/32, USB 04d8)', 'the device(s) pic not programmed']);
  assert.deepEqual(r.data.warnings, []);
});

test('#5697 a CircuitPython node: its program as code.py and its folder\'s other .py files onto the Pico\'s CIRCUITPY drive; none mounted: how to copy them; MCP: program_board', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'cpy', template: 'uart-fpga-pico' });
  await P.writeFile('cpy', 'pico/lib/util.py', 'def double(x):\n    return 2 * x\n');
  const drive = path.join(tmp, 'CIRCUITPY');
  fs.mkdirSync(drive, { recursive: true });
  process.env.SILINX_CIRCUITPY = drive;
  try {
    // (no CircuitPython drive there yet: its boot_out.txt not CircuitPython's)
    const none = await run('cpy', { node: 'pico' });
    assert.deepEqual(none.lines.filter(l => /^(ERROR|WARNING)/.test(l)), ['ERROR: pico: no CIRCUITPY drive mounted: copy pico/code.py as code.py, and pico/lib/util.py at their places in its folder, to the Pico\'s CIRCUITPY drive (the Pico running CircuitPython, connected by USB)', 'ERROR: the device(s) pico not programmed']);
    fs.writeFileSync(path.join(drive, 'boot_out.txt'), 'Adafruit CircuitPython 10.3.2 on 2026-11-11; Raspberry Pi Pico with rp2040\r\n');
    fs.writeFileSync(path.join(drive, 'code.py'), 'print("the old program")\n');
    const j = await run('cpy', { node: 'pico' });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(own(j), ['Program plan (the FPGA nodes first, then the microcontrollers):', '  pico: pico/code.py as code.py onto the Pico\'s CIRCUITPY drive', 'pico: programming pico/code.py.',
      `pico: code.py, lib/util.py written on ${drive}: CircuitPython runs code.py again.`, 'pico: programmed.', 'Program summary (each board in turn):', '  pico: programmed, pico/code.py by a copy to CIRCUITPY', 'Program: 1 node(s) programmed (pico), 0 failed, 0 not programmed.']);
    assert.deepEqual(j.lines.filter(l => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
    assert.equal(fs.readFileSync(path.join(drive, 'code.py'), 'utf8'), fs.readFileSync(path.join(P.projectDir('cpy'), 'pico/code.py'), 'utf8'));
    assert.equal(fs.readFileSync(path.join(drive, 'lib/util.py'), 'utf8'), 'def double(x):\n    return 2 * x\n');
    assert.deepEqual(fs.readdirSync(drive).sort(), ['boot_out.txt', 'code.py', 'lib']);
    // MCP: the same
    const r = await TOOLS.find(t => t.name === 'program_board').run({ project: 'cpy', node: 'pico' });
    assert.equal(r.isError, false, r.text);
    assert.deepEqual([r.data.programmed, r.data.warnings, r.data.errors], [['pico'], [], []]);
  } finally { delete process.env.SILINX_CIRCUITPY; }
});

test('#7787 Program builds first: the Uno\'s assembly with no .hex built before it is programmed, said; built, the next Program builds nothing; a build that fails programs nothing', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'ff', template: 'uart-avr' });
  // (the example ships no .hex, #7787)
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  const j = await run('ff', { node: 'uno' });
  assert.deepEqual(j.lines.filter(l => /firmware first|^Program: /.test(l)), ['Building uno\'s firmware first (no uno/build/hello.hex yet)', 'Program: 1 node(s) programmed (uno), 0 failed, 0 not programmed.']);
  assert.ok(fs.existsSync(path.join(P.projectDir('ff'), 'uno/build/hello.hex')));
  assert.deepEqual(uploads().map(u => path.relative(P.projectDir('ff'), u[u.indexOf('--input-file') + 1])), ['uno/build/hello.hex']);
  const again = await run('ff', { node: 'uno' });
  assert.deepEqual(again.lines.filter(l => /firmware first/.test(l)), []);
  // (its source broken: the build's error, nothing programmed)
  await P.writeFile('ff', 'uno/hello.asm', 'nonsense r99\n');
  fs.rmSync(cfgFile('uploads.json'), { force: true });
  const bad = await run('ff', { node: 'uno' });
  assert.equal(bad.status, 'error');
  assert.ok(bad.lines.includes('Building uno\'s firmware first (uno/hello.asm changed since its last build)'), bad.lines.join('\n'));
  assert.ok(bad.lines.some(l => /^ERROR: uno: its firmware uno\/build\/hello\.hex did not build: /.test(l)), bad.lines.join('\n'));
  assert.deepEqual(uploads(), []);
});

test('#5489 openFPGALoader\'s board by its FTDI serial number; one that is no value refused', async () => {
  const prog = await import('../server/programmer.js');
  assert.deepEqual(prog.buildCommands('program', { tool: 'openFPGALoader', cable: 'digilent_hs2', ftdiSerial: '210183A', position: 0, bitfile: '/w/a.bit' }),
    [{ cmd: 'openFPGALoader', args: ['-c', 'digilent_hs2', '--ftdi-serial', '210183A', '--index-chain', '0', '/w/a.bit'] }]);
  assert.equal(prog.resolveOptions({ ftdiSerial: '210183A' }, {}, 'basys3').ftdiSerial, '210183A');
  assert.throws(() => prog.resolveOptions({ ftdiSerial: '-x;rm' }, {}, 'basys3'), e => e.status === 400 && e.message === 'invalid ftdiSerial \'-x;rm\'');
});

test('#9287 two boards of an FPGA device\'s kind and a programmer that cannot pick one: refused, nothing run; one connected: programmed, noted', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'first.log');
  await built('first');
  const D2 = { ...ADEPT, serial: 'D2' };
  // (adepttool, no djtgcfg here: it picks a board by its index alone, which these listed boards have none of)
  const path0 = process.env.PATH;
  process.env.PATH = isolatedPath(path.dirname(process.execPath));
  try {
    boards([ADEPT, D2], []);
    const why = '2 boards of its kind are connected (USB 1443:0007, serial D1 (Digilent USB Device); USB 1443:0007, serial D2 (Digilent USB Device)) and adepttool cannot pick one by its serial number: connect only this device\'s board';
    const j = await run('first', { node: 'fpga', chosen: { fpga: 'D2' } });
    assert.deepEqual(j.lines.filter(l => /^(ERROR|WARNING|NOTE)/.test(l)), [`ERROR: fpga: not programmed: ${why}`, 'ERROR: the device(s) fpga not programmed']);
    assert.equal(progLog(), '', 'the programmer not run');
    const { programPlan } = await import('../server/bench-program.js');
    assert.deepEqual((await programPlan('first', { node: 'fpga' })).steps.map(s => [s.refused, s.choose]), [[why, false]], 'none asked for');
    boards([D2], []);
    const one = await run('first', { node: 'fpga' });
    assert.equal(one.status, 'ok', one.lines.join('\n'));
    assert.deepEqual(one.lines.filter(l => /^(ERROR|WARNING|NOTE)/.test(l)), ['NOTE: fpga: adepttool cannot pick a board by its serial number: it programs the first Digilent Basys2 it finds.',
      'NOTE: Open-source driver for the on-board Adept USB (github.com/mwkmwkmwk/adepttool); works on macOS where Digilent Adept is not available. Install with scripts/install-adepttool.sh.']);
  } finally { process.env.PATH = path0; }
  // (djtgcfg picks it by its serial number, as before)
  boards([ADEPT, D2], []);
  assert.equal((await run('first', { node: 'fpga', chosen: { fpga: 'D2' } })).status, 'ok');
  assert.match(progLog(), /^djtgcfg prog -d SN:D2 /m);
});

test('#9288 a damaged .hex: not uploaded to the Uno, said', { skip: POSIX_ONLY }, async () => {
  await built('cut');
  await P.writeFile('cut', 'uno/build/hello.hex', (await P.readFile('cut', 'uno/build/hello.hex')).replace(/:00000001FF\s*$/, ''));
  boards([ADEPT], [port('A1', '/dev/cu.usbmodem101')]);
  const j = await run('cut', { node: 'uno' });
  assert.deepEqual(j.lines.filter(l => /^(ERROR|NOTE)/.test(l)), ['ERROR: uno: uno/build/hello.hex: no end-of-file record: the file is cut short', 'ERROR: the device(s) uno not programmed']);
  assert.deepEqual(uploads(), []);
});

test('#9212 a CrossLink-NX Evaluation Board on the bench: with two connected, the one picked, by its serial number, into its SRAM; a damaged .bit: refused, nothing run', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'nexus.log');
  await P.createProject({ name: 'nexus', template: 'uart-avr' });
  await TOOLS.find(t => t.name === 'change_device').run({ project: 'nexus', device: 'fpga', board: 'crosslink-nx-evn' });
  const { projectSystemOf, planOf, takeBuildRecord, writeBuildRecord } = await import('../server/bench-plan.js');
  const sys = await projectSystemOf('nexus'), node = sys.model.nodes.find(n => n.kind === 'fpga'), entry = (await planOf('nexus', sys.model, sys.files)).nodes.find(e => e.id === node.id);
  const bit = path.join(P.projectDir('nexus'), entry.image), write = async data => {
    fs.mkdirSync(path.dirname(bit), { recursive: true });
    fs.writeFileSync(bit, data);
    await writeBuildRecord('nexus', node, await takeBuildRecord('nexus', node, fpgaSources(await P.fileTree('nexus'), node.id)));
  };
  boards(['A1', 'A2'].map(serial => ({ vendor: '0403', product: '6010', serial, name: 'Lattice FTDI' })), []);
  await write(nexusBit());
  const j = await run('nexus', { node: node.id, chosen: { [node.id]: 'A2' } });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.match(progLog(), /^openFPGALoader -b crosslinknx_evn --ftdi-serial A2 -m \S+\.bit\n$/);
  assert.deepEqual(j.lines.filter(l => /^(ERROR|WARNING)/.test(l)), ['WARNING: fpga: its board chosen by hand: USB 0403:6010, serial A2 (Lattice FTDI)']);
  await write(nexusBit().subarray(0, 400));
  const cut = await run('nexus', { node: node.id, chosen: { [node.id]: 'A2' } });
  assert.equal(cut.status, 'error');
  assert.ok(cut.lines.some(l => /^ERROR: .*the bitstream is cut short \(400 bytes\): generate it again$/.test(l)), cut.lines.join('\n'));
  assert.equal(progLog().trim().split('\n').length, 1, 'not run again');
});
