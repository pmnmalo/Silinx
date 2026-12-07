// A System's Arduino node's firmware compiled by the local server (#5503, server/avr-compile.js): arduino-cli found (its
// path in config.json, a stand-in for it: test/fixtures/arduino-cli-stub) or not, its AVR core installed or not; the
// uart-avr example's uno node's sketch compiled to its .hex (its folder, the node's firmware; set when it had none), the
// job's exact lines (the compiler's errors and warnings by the project's file and line, no warning when there is none);
// the refusals; the MCP's run_process firmware and toolchain_info. With the real arduino-cli and its core, a sketch
// compiled and its .hex read as the Board Emulator reads it (skipped, said why, when they are not on this computer). Silinx's
// avr-gcc's failed build leaves process.exitCode as it was (#7383).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { scratchEnv, waitJob, writeConfig, ROOT } from './server-helpers.js';
import { readSystem, systemFileText } from '../core/system-doc.js';
import { readFirmware } from '../core/avr-firmware.js';
import { nodeMain } from './node-main-helpers.mjs';

const STUB = path.join(ROOT, 'test/fixtures/arduino-cli-stub/arduino-cli');
const WIN = process.platform === 'win32' ? 'the stand-in for arduino-cli is a script run by its #! line, not on Windows' : false;
let tmp;
before(async () => { tmp = await scratchEnv('silinx-avr-compile-'); await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': STUB } }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startFirmwareCompile, detectAvrCompiler } = await import('../server/avr-compile.js');
const { TOOLS } = await import('../server/mcp.js');
const tool = n => TOOLS.find(t => t.name === n);

const SKETCH = 'void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.println("hello");\n}\n';
let made = 0;
async function project(files = { 'uno/hello.ino': SKETCH }) {
  const name = `ua${++made}`;
  await P.createProject({ name, template: 'uart-avr' });
  for (const [f, t] of Object.entries(files)) await P.writeFile(name, f, t);
  return name;
}
const run = async (name, node = 'uno') => waitJob(jobs, (await startFirmwareCompile(name, { node })).id);
const hexOf = (name, f) => fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');

test('#5503 the compiler found: arduino-cli\'s version and its AVR core\'s; without its core, or not found, said why', { skip: WIN }, async () => {
  assert.deepEqual(await detectAvrCompiler(), { available: true, path: STUB, version: '1.6.0', core: '1.8.6', reason: 'arduino-cli 1.6.0 with the Arduino AVR core 1.8.6' });
  process.env.STUB_NO_CORE = '1';
  try {
    assert.deepEqual(await detectAvrCompiler(), { available: false, path: STUB, version: '1.6.0', core: null, reason: 'arduino-cli 1.6.0 found, without its Arduino AVR core (arduino-cli core install arduino:avr)' });
    const name = await project();
    await assert.rejects(startFirmwareCompile(name, { node: 'uno' }), { message: 'Build needs arduino-cli on the local server: arduino-cli 1.6.0 found, without its Arduino AVR core (arduino-cli core install arduino:avr)' });
  } finally { delete process.env.STUB_NO_CORE; }
  assert.deepEqual(await detectAvrCompiler({ paths: { 'arduino-cli': path.join(tmp, 'none') } }),
    { available: false, path: null, version: null, core: null, reason: 'arduino-cli not found (install it and its Arduino AVR core: arduino-cli core install arduino:avr)' });
});

test('#5503 the uno node\'s sketch compiled: its .hex the node\'s firmware, its lines exact, no warning; built in build/nodes/uno/firmware/', { skip: WIN }, async () => {
  const name = await project();
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines, [
    'System node uno: its sketch uno/hello.ino (1 file(s) of uno/) for arduino-uno (arduino:avr:uno), by arduino-cli, in build/nodes/uno/firmware/.',
    'System node uno: its firmware uno/build/hello.hex, 2 bytes of the flash.',
    // (its memory report, #6542: the static data arduino-cli's compile says)
    'Memory of System node uno (ATmega328P, Arduino Uno):',
    '  Flash: 2 of 32256 bytes (0%)',
    '  RAM: 0 of 2048 bytes (0%), its static data (its global variables)',
  ]);
  assert.equal(hexOf(name, 'build/nodes/uno/memory.txt').split('\n')[3], 'Flash: 2 of 32256 bytes (0%)');
  assert.equal(hexOf(name, 'uno/build/hello.hex'), ':02000000FFCF30\n:00000001FF\n', 'the sketch\'s .hex');
  assert.deepEqual([...readFirmware('uno/build/hello.hex', hexOf(name, 'uno/build/hello.hex')).program.slice(0, 1)], [0xcfff]);
  const dir = path.join(P.projectDir(name), 'build/nodes/uno/firmware');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'args.json'), 'utf8')),
    ['compile', '--fqbn', 'arduino:avr:uno', '--warnings', 'default', '--build-path', path.join(dir, 'build'), '--output-dir', path.join(dir, 'out'), path.join(dir, 'hello')]);
  assert.equal(fs.readFileSync(path.join(dir, 'hello/hello.ino'), 'utf8'), SKETCH, 'the node\'s folder copied as a sketch');
  assert.deepEqual(j.result, { nodes: [{ node: 'uno', hex: 'uno/build/hello.hex', size: 2, warnings: 0, set: false }] });
});

test('#7197 a drawing\'s C the sketch does not call: said by the build, not built; called, nothing said', { skip: WIN }, async () => {
  const unit = '// lock: a Moore machine, generated by Silinx from the state diagram lock.fsm.json (edit the drawing, not this file).\nvoid lock_init(void) {}\nvoid lock_tick(void) {}\n';
  const name = await project({ 'uno/hello.ino': SKETCH, 'uno/lock.c': unit });
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(j.lines[0], 'lock (uno/lock.c): not built: uno\'s program calls neither lock_init() nor lock_tick()');
  await P.writeFile(name, 'uno/hello.ino', 'extern "C" void lock_tick(void);\nvoid setup() {}\nvoid loop() { lock_tick(); }\n');
  const k = await run(name);
  assert.ok(!k.lines.some((l) => /not built/.test(l)), k.lines.join('\n'));
});

test('#7239 two drawings writing the same pins: said by the build', { skip: WIN }, async () => {
  const unit = (m, out) => `// ${m}: a Moore machine, generated by Silinx from the state diagram ${m}.fsm.json (edit the drawing, not this file).\n// Outputs: ${out}.\nvoid ${m}_init(void) {}\nvoid ${m}_tick(void) {}\n`;
  const sketch = 'extern "C" { void a_tick(void); void b_tick(void); }\nvoid setup() {}\nvoid loop() { a_tick(); b_tick(); }\n';
  const name = await project({ 'uno/hello.ino': sketch, 'uno/a.c': unit('a', 'y D5'), 'uno/b.c': unit('b', 'z D5') });
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(j.lines[0], 'WARNING: uno: D5 is a\'s y and b\'s z: give one of them its pins (a GPIO interface of the node named as its port)');
});

test('#5503 the compiler\'s errors and warnings: the job\'s ERROR and WARNING lines by the project\'s file, line and column; no .hex written', { skip: WIN }, async () => {
  const name = await project({ 'uno/hello.ino': '#warning check the baud\nvoid setup() {}\n', 'uno/lib/util.cpp': 'int f() {\n  #error no f yet\n}\n' });
  const before = fs.existsSync(path.join(P.projectDir(name), 'uno/build/hello.hex'));   // (none: the example ships none, #7787)
  const j = await run(name);
  assert.equal(j.status, 'error');
  assert.deepEqual(j.lines, [
    'System node uno: its sketch uno/hello.ino (2 file(s) of uno/) for arduino-uno (arduino:avr:uno), by arduino-cli, in build/nodes/uno/firmware/.',
    'ERROR: uno/lib/util.cpp:2:4: #error no f yet',
    'WARNING: uno/hello.ino:1:2: #warning check the baud',
    'ERROR: System node uno: uno: its sketch did not compile (1 error(s), 1 warning(s))',
    'ERROR: the System node(s) uno failed',
  ]);
  assert.equal(fs.existsSync(path.join(P.projectDir(name), 'uno/build/hello.hex')), before, 'no .hex written');
  // (warnings only: compiled, its warnings said)
  const w = await project({ 'uno/hello.ino': '#warning check the baud\nvoid setup() {}\n' });
  const jw = await run(w);
  assert.equal(jw.status, 'ok');
  assert.deepEqual(jw.lines.filter(l => /^(ERROR|WARNING)/.test(l)), ['WARNING: uno/hello.ino:1:2: #warning check the baud']);
});

test('#5503 a node with no firmware gets the one made: its System document written', { skip: WIN }, async () => {
  const name = await project({ 'uno/blink.ino': SKETCH });
  const file = 'bench.circ.json';
  const old = await P.readFile(name, file);
  const sys = readSystem(old, { path: file }).system;
  sys.nodes.find(n => n.id === 'uno').firmware = null;
  await P.writeFile(name, file, systemFileText(file, sys, old));
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.slice(-5), ['System node uno: its firmware uno/build/blink.hex, 2 bytes of the flash.', 'Memory of System node uno (ATmega328P, Arduino Uno):',
    '  Flash: 2 of 32256 bytes (0%)', '  RAM: 0 of 2048 bytes (0%), its static data (its global variables)', 'System node uno: its firmware set to uno/build/blink.hex in bench.circ.json.']);
  assert.equal(readSystem(await P.readFile(name, file), { path: file }).system.nodes.find(n => n.id === 'uno').firmware, 'uno/build/blink.hex');
});

test('#5503 the refusals: an FPGA node, no such node, no sketch, a project with no System as its top', { skip: WIN }, async () => {
  const name = await project({});
  await P.deleteFile(name, 'uno/hello.asm');   // (an .asm is assembled by Silinx, #5933)
  await assert.rejects(startFirmwareCompile(name, { node: 'fpga' }), { message: 'fpga: a firmware is compiled for a microcontroller node (this one is fpga)' });
  await assert.rejects(startFirmwareCompile(name, { node: 'nano' }), { message: `no node 'nano' in the System of '${name}' (its microcontroller nodes: uno)` });
  const j = await run(name);
  assert.equal(j.status, 'error');
  assert.deepEqual(j.lines, ['ERROR: System node uno: uno: no sketch in its folder uno/ (an .ino: write one, its program, calling its drawings\' <module>_init() and <module>_tick())', 'ERROR: the System node(s) uno failed']);
  await P.createProject({ name: 'plain', template: 'blinky-fpga' });
  await assert.rejects(startFirmwareCompile('plain', { node: 'uno' }), { message: 'the project \'plain\' has no System as its top: a firmware is compiled for a System\'s microcontroller node' });
});

test('#5933 an assembly program (its folder\'s .asm, no sketch) assembled by Silinx\'s AVR assembler: no arduino-cli; its errors and warnings by line; MCP', async () => {
  // (arduino-cli not found: an assembly program does not need it)
  await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': '/nowhere/arduino-cli' } });
  try {
    const name = await project({});
    // (the example ships no .hex, #7787)
    assert.ok(!fs.existsSync(path.join(P.projectDir(name), 'uno/build/hello.hex')));
    const j = await run(name);
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines, ['System node uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', 'System node uno: its firmware uno/build/hello.hex, 148 bytes of the flash.',
      'Memory of System node uno (ATmega328P, Arduino Uno):', '  Flash: 148 of 32256 bytes (0%)', '  RAM: not known (2048 bytes): an assembly program\'s is what it uses at run time']);
    // (the .hex the example shipped until #7787, byte for byte: its SHA-256)
    assert.equal(crypto.createHash('sha256').update(hexOf(name, 'uno/build/hello.hex')).digest('hex'), '79662a4627f3c716c10880a92dd1043adf9d725f2f15b3f244e16e1ef8f72bed');
    // (what it was built from: the System's plan sees it up to date)
    const rec = JSON.parse(hexOf(name, 'build/nodes/uno/firmware/built-from.json'));
    assert.deepEqual(Object.keys(rec.sources), ['uno/hello.asm']);
    // an error and a warning: by file and line; the job fails
    await P.writeFile(name, 'uno/hello.asm', 'ld r26, X+\nfrob r1\nrjmp PC\n');
    const e = await run(name);
    assert.equal(e.status, 'error');
    assert.deepEqual(e.lines, ['System node uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.', 'ERROR: uno/hello.asm:2: no instruction frob',
      'WARNING: uno/hello.asm:1: ld with r26, a byte of the pointer X+ it changes: the result is undefined',
      'ERROR: System node uno: uno: its program did not assemble (1 error(s), 1 warning(s))', 'ERROR: the System node(s) uno failed']);
    // MCP: run_process firmware, the same lines and locations
    const r = await tool('run_process').run({ project: name, process: 'firmware', node: 'uno' });
    assert.equal(r.isError, true);
    assert.ok(r.text.includes('Process "firmware" of <node uno> failed (3 error(s), 1 warning(s)) (Silinx\'s AVR assembler).'), r.text);
    assert.deepEqual([r.data.toolchain, r.data.ok], ['avr-asm', false]);
    assert.deepEqual(r.data.locations.map(l => [l.severity, l.file, l.line]), [['error', 'uno/hello.asm', 2], ['warning', 'uno/hello.asm', 1]]);
    await P.writeFile(name, 'uno/hello.asm', 'loop: rjmp loop\n');
    const ok = await tool('run_process').run({ project: name, process: 'firmware', node: 'uno' });
    assert.ok(ok.text.includes('Process "firmware" of <node uno> completed successfully (Silinx\'s AVR assembler).'), ok.text);
    assert.deepEqual([ok.data.errors, ok.data.warnings], [[], []]);   // no warnings
    assert.equal(hexOf(name, 'uno/build/hello.hex'), ':02000000FFCF30\n:00000001FF\n');
  } finally { await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': STUB } }); }
});

test('#5503 MCP: run_process firmware, its errors, warnings and locations as the console\'s; its refusals; toolchain_info says arduino-cli', { skip: WIN }, async () => {
  const name = await project({ 'uno/hello.ino': '#warning check the baud\nvoid setup() {}\n' });
  const r = await tool('run_process').run({ project: name, process: 'firmware', node: 'uno' });
  assert.equal(r.isError, false);
  assert.ok(r.text.includes('Process "firmware" of <node uno> completed successfully with 1 warning(s) (arduino-cli).'), r.text);
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['arduino', true, [], ['WARNING: uno/hello.ino:1:2: #warning check the baud']]);
  assert.deepEqual(r.data.locations, [{ severity: 'warning', text: 'WARNING: uno/hello.ino:1:2: #warning check the baud', file: 'uno/hello.ino', line: 1, col: 2 }]);
  await P.writeFile(name, 'uno/hello.ino', 'void setup() {\n#error nope\n}\n');
  const e = await tool('run_process').run({ project: name, process: 'firmware', node: 'uno' });
  assert.equal(e.isError, true);
  assert.deepEqual(e.data.errors, ['ERROR: uno/hello.ino:2:2: #error nope', 'ERROR: System node uno: uno: its sketch did not compile (1 error(s), 0 warning(s))', 'ERROR: the System node(s) uno failed']);
  assert.deepEqual(e.data.warnings, []);
  const refused = async (args, message) => assert.rejects(tool('run_process').run({ project: name, process: 'firmware', ...args }), { message });
  await refused({}, 'node: the firmware process compiles a System microcontroller node\'s firmware (its id, or * every Arduino and PIC24 node)');
  await refused({ node: 'uno', toolchain: 'ise' }, 'toolchain: a firmware is compiled by its node\'s own compiler (an Arduino\'s sketch by Silinx\'s avr-gcc, or arduino-cli when config.json names it, its .asm by Silinx\'s AVR assembler; a PIC24\'s C by XC16, its assembly by silinx-pic24\'s assembler): no toolchain to choose');
  await refused({ node: 'fpga' }, 'fpga: a firmware is compiled for a microcontroller node (this one is fpga)');
  const t = await tool('toolchain_info').run({});
  assert.equal(t.text.split('\n').find(l => l.startsWith('Arduino (Build)')), 'Arduino (Build): available: arduino-cli 1.6.0 with the Arduino AVR core 1.8.6.');
  // (an assembly program's, #5933: Silinx's own, always there)
  assert.equal(t.text.split('\n').find(l => l.startsWith('Arduino assembly')), 'Arduino assembly (Build of an .asm): available: Silinx\'s AVR assembler, built in.');
  assert.deepEqual(t.data.avrAsm, { available: true, builtin: true });
  assert.deepEqual(t.data.arduino, { compiler: 'arduino-cli', available: true, version: '1.6.0', core: '1.8.6', reason: 'arduino-cli 1.6.0 with the Arduino AVR core 1.8.6' });
});

// Silinx's avr-gcc (#5934: config.json naming no arduino-cli), the real package downloaded once into the tests' shared folder
process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
test('#5934 no arduino-cli: Silinx\'s avr-gcc compiles a sketch, its .hex read as the Board Emulator reads it; its errors by line; a drawing\'s C', { timeout: 300000 }, async () => {
  await writeConfig({ mode: 'silinx' });
  try {
    const name = await project();
    const j = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'uno' })).id, { timeoutMs: 280000 });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines.filter(l => /^(ERROR|WARNING)/.test(l)), [], 'no warning');
    const fw = readFirmware('uno/build/hello.hex', hexOf(name, 'uno/build/hello.hex'));
    assert.ok(!fw.error && fw.size > 1000, `a program of the flash (${fw.size} bytes)`);
    await P.writeFile(name, 'uno/hello.ino', 'void setup() {\n  int unused = 1;\n  digitalWrit(13, HIGH);\n}\nvoid loop() {}\n');
    const e = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'uno' })).id, { timeoutMs: 280000 });
    assert.equal(e.status, 'error');
    assert.ok(e.lines.some(l => /^ERROR: uno\/hello\.ino:3:3: 'digitalWrit' was not declared in this scope/.test(l)), e.lines.join('\n'));
    // (#5486's generated C: a state diagram drawn in the uno node, its C uno/traffic.c, and the node's sketch uno/uno.ino
    // calling it, the user's since #7197 (none made from the drawings), compiled)
    const d = await project({});
    const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
    delete fsm.generatedFile;
    await tool('write_file').run({ project: d, path: 'uno/traffic.fsm.json', text: JSON.stringify(fsm, null, 2) });
    await tool('write_file').run({ project: d, path: 'uno/uno.ino', text: nodeMain('uno', [{ module: 'traffic', file: 'uno/traffic.fsm.json', code: '', cpp: false }]).code });
    const g = await waitJob(jobs, (await startFirmwareCompile(d, { node: 'uno' })).id, { timeoutMs: 280000 });
    assert.equal(g.status, 'ok', g.lines.join('\n'));
    assert.deepEqual(g.lines.filter(l => /^(ERROR|WARNING)/.test(l)), [], 'no warning');
    assert.equal(g.lines.find(l => /its sketch/.test(l)), 'System node uno: its sketch uno/uno.ino (2 file(s) of uno/) for arduino-uno, by Silinx\'s avr-gcc 7.3.0 (Arduino\'s toolchain in WebAssembly, @silinx/avr-gcc 0.1.0).');
    assert.ok(!readFirmware('uno/build/hello.hex', hexOf(d, 'uno/build/hello.hex')).error);
  } finally { await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': STUB } }); }
});

test('#5561 #5934 Silinx\'s avr-gcc: uart-avr\'s hello.ino compiled, its Serial read by the FPGA and echoed byte for byte; no warning', { timeout: 300000 }, async () => {
  await writeConfig({ mode: 'silinx' });
  try {
    // (the Arduino core's start-up before Serial.begin: D1 an input for about 100 µs, the line at rest high)
    const name = await project({ 'uno/hello.ino': 'int count = 0;\n\nvoid setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.print("hello ");\n  Serial.println(count++);\n  delay(1000);\n}\n' });
    const j = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'uno' })).id, { timeoutMs: 280000 });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines.filter(l => /^(ERROR|WARNING)/.test(l)), [], 'no warning');
    const r = await tool('simulate').run({ project: name, time_ns: 20e6 });
    const text = w => String.fromCharCode(...r.data.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
    assert.equal(text('serial_uno'), 'hello 0\r\n');
    assert.equal(text('serial_fpga'), 'hello 0\r\n', 'the FPGA\'s echo: no byte misread while D1 was an input');
    assert.deepEqual([r.data.warnings, r.data.errors], [[], []]);
  } finally { await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': STUB } }); }
});

// #7193 step 3: a state diagram outside the uno node's folder (src/), listed by the node (its Modules): its C made for the
// node's pins in its build, beside its sketch, which calls it; nothing written beside the drawing; a name of no drawing said
test('#7193 a drawing the uno node lists from src/: its C made in its build for its pins, compiled with its sketch; nothing beside the drawing', { timeout: 300000 }, async () => {
  await writeConfig({ mode: 'silinx' });
  try {
    const d = await project({});
    const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
    delete fsm.generatedFile;
    await P.writeFile(d, 'lib/traffic.fsm.json', JSON.stringify(fsm, null, 2));
    await P.writeFile(d, 'uno/uno.ino', nodeMain('uno', [{ module: 'traffic', file: 'lib/traffic.fsm.json', code: '', cpp: false }]).code);
    const bench = JSON.parse(await P.readFile(d, 'bench.circ.json'));
    const uno = bench.parts.find((p) => /arduino-uno/.test(p.type));
    uno.modules = ['traffic', 'gone'];
    await P.writeFile(d, 'bench.circ.json', JSON.stringify(bench, null, 2));
    const before = await P.fileTree(d);
    const g = await waitJob(jobs, (await startFirmwareCompile(d, { node: 'uno' })).id, { timeoutMs: 280000 });
    assert.equal(g.status, 'ok', g.lines.join('\n'));
    assert.ok(g.lines.includes('System node uno: its Library modules, made for its pins: traffic.c (lib/traffic.fsm.json)'), g.lines.join('\n'));
    assert.deepEqual(g.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ['WARNING: System node uno: its module gone (its Modules) is no drawing of the Library (lib/)']);
    assert.deepEqual((await P.fileTree(d)).filter((f) => !before.includes(f) && !/^build\//.test(f) && !/\.hex$/.test(f)), [], 'nothing beside the drawing');
  } finally { await writeConfig({ mode: 'silinx', paths: { 'arduino-cli': STUB } }); }
});

test('#7383 Silinx\'s avr-gcc: a failed build leaves process.exitCode as it was (Emscripten\'s runtime sets it to a tool\'s exit)', { timeout: 300000 }, async () => {
  const { serverAvrGcc } = await import('../server/avr-gcc.js');
  const gcc = await serverAvrGcc();
  const was = process.exitCode;
  try {
    for (const before of [undefined, 3]) {
      process.exitCode = before;
      const r = await gcc.buildSketch({ files: { 'a.ino': 'void setup() { x = 1; }\nvoid loop() {}\n' } });
      assert.equal(r.ok, false);
      assert.deepEqual(r.log.trimEnd().split('\n'), [
        'a.ino: In function \'void setup()\':',
        'a.ino:1:16: error: \'x\' was not declared in this scope',
        ' void setup() { x = 1; }',
        '                ^',
      ]);
      assert.equal(process.exitCode, before, `process.exitCode ${before} before the build`);
    }
  } finally { process.exitCode = was; }
});
