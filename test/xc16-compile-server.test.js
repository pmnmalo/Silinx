// A System's PIC24 node's firmware compiled by XC16 (#5482, server/xc16-compile.js): XC16 found on this computer (its
// bin folder in config.json, a stand-in for it: test/fixtures/xc16-stub) or in its Docker image on the ISE machine (over
// ssh: the fake ssh and docker of server-helpers.js), which one used and why the other not; the uart-fpga-pic24 example's
// pic node's C compiled to its .hex (its folder, the node's firmware; set when it had none), run by the PIC24 emulator;
// the job's exact lines (gcc's, the assembler's and the linker's errors and warnings by the project's file and line, no
// warning when there is none); the refusals; the MCP's run_process firmware and toolchain_info. With the real XC16
// (Silinx's, or Microchip's when asked for: test/compilers-lib.mjs), a C program compiled with no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, makeFakes, isolatedPath, ROOT } from './server-helpers.js';
import { ASKED_OR_SILINX, assertThere, compilersConfig } from './compilers-lib.mjs';
import { readBenchModel } from '../core/bench-doc.js';
import { parseHex } from '../packages/silinx-pic24/src/hex.js';
import { pic24Main } from './node-main-helpers.mjs';
import { asAssembly } from './xc16-example-build.mjs';

const STUB = path.join(ROOT, 'test/fixtures/xc16-stub/v2.10/bin');
const WIN = process.platform === 'win32' ? 'the stand-in for XC16 is a script run by its #! line, not on Windows' : false;
// (the stand-in XC16's output: test/fixtures/xc16-stub/lcd_uart.hex)
const LCD_HEX = fs.readFileSync(path.join(ROOT, 'test/fixtures/xc16-stub/lcd_uart.hex'), 'utf8');
let tmp, fakes;
before(async () => { tmp = await scratchEnv('silinx-xc16-'); fakes = await makeFakes(tmp); await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'local' } }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startFirmwareCompile } = await import('../server/avr-compile.js');
const { detectXc16 } = await import('../server/xc16-compile.js');
const { TOOLS } = await import('../server/mcp.js');
// (Linux: the docker run as this process's user, so that out/ is not root's: server/image-remote.js's rule)
const USER = process.platform === 'linux' && typeof process.getuid === 'function' ? ` --user ${process.getuid()}:${process.getgid()}` : '';
const tool = n => TOOLS.find(t => t.name === n);

// (the JTAG port off: port A's RA0, RA1, RA4, RA5 the program's, #6027)
const MAIN = '#include <xc.h>\n#pragma config JTAGEN = OFF\n\nint main(void) {\n  TRISA = 0;\n  for (;;) LATA = 0x55;\n}\n';
let made = 0;
async function project(files = { 'pic/main.c': MAIN }) {
  const name = `up${++made}`;
  await P.createProject({ name, template: 'uart-fpga-pic24' });
  await asAssembly(P, name, 'uart-fpga-pic24', 'lcd_uart');   // (its program as these tests knew it: in assembly, #7898)
  for (const [f, t] of Object.entries(files)) await P.writeFile(name, f, t);
  return name;
}
const run = async (name, node = 'pic') => waitJob(jobs, (await startFirmwareCompile(name, { node })).id);
const fileOf = (name, f) => fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');
const HEAD = n => `pic: its program (${n} C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by XC16 2.10 on this computer, -O1 (XC16's free licence: -O0 to -O2), in build/nodes/pic/firmware/.`;
const WORDS = parseHex(LCD_HEX).words;
// its memory report (#6542): its program words, the data memory XC16's linker map says (the stand-in's: 528 bytes)
const MEMORY = ['Memory of pic (PIC24FJ1024GB610, Explorer 16/32):', `  Flash: ${WORDS} of 352256 program words (0%)`, '  RAM: 528 of 32768 bytes (2%), its static data (its global variables)'];

test('#5482 #7813 XC16 found: Silinx\'s by default; Microchip\'s by config.json\'s xc16.mode, local (this computer\'s, its version) or ssh (the ISE machine\'s image); which one and why not the other', { skip: WIN }, async () => {
  const local = { available: true, reason: 'XC16 2.10 installed here' };
  const LOCAL = { xc16: { mode: 'local' } };
  assert.deepEqual(await detectXc16(), { available: true, via: 'local', bin: STUB, root: path.dirname(STUB), version: '2.10', image: null, reason: 'XC16 2.10 installed here',
    local, remote: { available: false, reason: 'not used (config.json\'s xc16.mode is local)' } });
  // (no mode, or one Silinx does not know: Silinx's XC16, this computer's and the ISE machine's not looked for, #7813)
  const ssh = { host: 'mini', user: 'dev', remoteDir: 'silinx-build' };
  for (const xc16 of [undefined, {}, { mode: 'auto' }, { mode: 'silinx' }]) {
    const o = await detectXc16({ paths: { xc16: STUB }, ssh, xc16 });
    assert.deepEqual([o.available, o.via, o.version, o.bin, o.image, o.local, o.remote], [true, 'silinx', '2.10', null, null,
      { available: false, reason: 'not used (Silinx\'s XC16 builds)' }, { available: false, reason: 'not used (Silinx\'s XC16 builds)' }]);
    assert.match(o.reason, /^Silinx's XC16 v2\.10 \(Microchip's XC16 in WebAssembly, @silinx\/xc16 0\.2\.0\)/);
  }
  const none = 'no XC16 installed here (MPLAB XC16: its bin folder on the PATH or in config.json\'s paths.xc16)';
  if (!(await detectXc16({ ssh: {}, ...LOCAL })).available) {
    assert.deepEqual(await detectXc16({ ssh: {}, ...LOCAL }, { dirs: [] }), { available: false, via: null, bin: null, root: null, version: null, image: null,
      reason: `${none}; not used (config.json's xc16.mode is local)`, local: { available: false, reason: none }, remote: { available: false, reason: 'not used (config.json\'s xc16.mode is local)' } });
  }
  // (config.json's xc16: its mode, its image)
  const forced = await detectXc16({ paths: { xc16: STUB }, ssh, xc16: { mode: 'ssh', image: 'me/xc16:2.10' } });
  assert.deepEqual([forced.via, forced.version, forced.reason], ['ssh', '2.10', 'XC16 in the image me/xc16:2.10 on the ISE machine, over ssh (not used (config.json\'s xc16.mode is ssh))']);
  assert.deepEqual((await detectXc16({ ssh: {}, xc16: { mode: 'ssh' } })).remote, { available: false, reason: 'no ISE machine (no ssh host in the toolchain settings)' });
  const only = await detectXc16({ paths: { xc16: STUB }, ssh, ...LOCAL });
  assert.deepEqual([only.via, only.remote.reason], ['local', 'not used (config.json\'s xc16.mode is local)']);
  assert.equal((await detectXc16({ paths: { xc16: path.join(tmp, 'none') }, ssh: {}, ...LOCAL })).local.reason, 'config.json\'s paths.xc16 is not a bin folder of XC16 (its xc16-gcc and xc16-bin2hex)');
  // (its install's folders: <folder>/<version>/bin, the newest; its linker script needed)
  const inst = path.join(tmp, 'microchip-xc16');
  for (const v of ['v1.70', 'v2.10', 'v2.9']) fs.cpSync(path.dirname(STUB), path.join(inst, v), { recursive: true });
  fs.rmSync(path.join(inst, 'v2.10', 'support'), { recursive: true });
  if (!(await detectXc16({ ssh: {}, ...LOCAL })).available) {
    const i = await detectXc16({ ssh: {}, ...LOCAL }, { dirs: [inst] });
    assert.deepEqual([i.available, i.version, i.local.reason], [false, '2.10', 'XC16 2.10 installed here, without the PIC24FJ1024GB610\'s or the dsPIC33EP512MU810\'s linker script (its PIC24F or dsPIC33E support)']);
    // (#11823: the dsPIC33E's support alone is enough)
    const gld = path.join(inst, 'v2.10', 'support/dsPIC33E/gld');
    fs.mkdirSync(gld, { recursive: true });
    fs.writeFileSync(path.join(gld, 'p33EP512MU810.gld'), '');
    const ds = await detectXc16({ ssh: {}, ...LOCAL }, { dirs: [inst] });
    assert.deepEqual([ds.available, ds.via, ds.version, ds.reason], [true, 'local', '2.10', 'XC16 2.10 installed here']);
  }
});

test('#5482 the pic node\'s C compiled: its .hex the node\'s firmware, read by the PIC24 emulator; its lines exact, no warning; xc16-gcc\'s and xc16-bin2hex\'s arguments', { skip: WIN }, async () => {
  const name = await project({ 'pic/main.c': MAIN, 'pic/lcd.h': '#define LCD 1\n', 'pic/delay.s': '; a delay\n' });
  fs.mkdirSync(path.join(P.projectDir(name), 'pic/build'), { recursive: true });
  fs.writeFileSync(path.join(P.projectDir(name), 'pic/build/lcd_uart.hex'), ':00000001FF\n');
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines, [HEAD(2), `pic: its firmware pic/build/lcd_uart.hex, ${WORDS} program word(s).`, ...MEMORY]);
  assert.equal(fileOf(name, 'build/nodes/pic/memory.txt').split('\n').slice(3, 5).join('\n'), MEMORY.slice(1).map(l => l.trim()).join('\n'));
  assert.equal(fileOf(name, 'pic/build/lcd_uart.hex'), LCD_HEX, 'the node\'s firmware replaced by the one XC16 made');
  assert.deepEqual(j.result, { nodes: [{ node: 'pic', hex: 'pic/build/lcd_uart.hex', size: WORDS, warnings: 0, set: false }] });
  const dir = path.join(P.projectDir(name), 'build/nodes/pic/firmware');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'xc16-gcc.json'), 'utf8')), ['-mcpu=24FJ1024GB610', '-omf=elf', '-O1', '-g', '-Wall', '-o', 'out/pic.elf', 'src/delay.s', 'src/main.c',
    '-T', path.join(path.dirname(STUB), 'support/PIC24F/gld/p24FJ1024GB610.gld'), '-Wl,--heap=512,-Map=out/pic.map']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'xc16-bin2hex.json'), 'utf8')), ['out/pic.elf', '-a', '-omf=elf']);
  assert.equal(fs.readFileSync(path.join(dir, 'src/lcd.h'), 'utf8'), '#define LCD 1\n', 'the node\'s folder copied into src/');
  // (the emulator runs the .hex made, the empty one it replaced not: the UART's greeting, its echo by the FPGA)
  const r = await tool('simulate').run({ project: name, time_ns: 40e6 });
  const text = w => String.fromCharCode(...r.data.traffic.find(t => t.wire === w).bytes.map(b => b.byte));
  assert.deepEqual([text('serial_pic'), text('serial_fpga'), r.data.warnings, r.data.errors], ['Hi from PIC24!\r\n', 'Hi from PIC24!\r\n', [], []]);
});

// #7388 (#7193 step 3): a state diagram outside the pic node's folder (src/), listed by the node (its Modules): its C made
// for the PIC24's pins in its build folder's src/, compiled with the node's own C (xc16-gcc's arguments); the build's line
// naming it, a name of no drawing warned; its build record taking the drawing; nothing written beside the drawing
test('#7388 a drawing the pic node lists from src/: its C made in its build, compiled with its program; nothing beside the drawing', { skip: WIN }, async () => {
  const name = await project();
  const fsm = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8'));
  delete fsm.generatedFile;
  await P.writeFile(name, 'lib/traffic.fsm.json', JSON.stringify(fsm, null, 2));
  const bench = JSON.parse(await P.readFile(name, 'bench.circ.json'));
  bench.parts.find((p) => p.type === 'explorer-1632').modules = ['traffic', 'gone'];
  await P.writeFile(name, 'bench.circ.json', JSON.stringify(bench, null, 2));
  const before = await P.fileTree(name);
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.slice(0, 3), ['pic: its Library modules, made for its pins: traffic.c (lib/traffic.fsm.json)',
    'WARNING: pic: its module gone (its Modules) is no drawing of the Library (lib/)', HEAD(1)]);
  assert.deepEqual(j.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ['WARNING: pic: its module gone (its Modules) is no drawing of the Library (lib/)']);
  const dir = path.join(P.projectDir(name), 'build/nodes/pic/firmware');
  const gcc = JSON.parse(fs.readFileSync(path.join(dir, 'xc16-gcc.json'), 'utf8'));
  assert.deepEqual(gcc.filter((a) => /^src\//.test(a)), ['src/main.c', 'src/traffic.c']);
  assert.match(fs.readFileSync(path.join(dir, 'src/traffic.c'), 'utf8'), /traffic/);
  assert.ok(fileOf(name, 'build/nodes/pic/firmware/built-from.json').includes('lib/traffic.fsm.json'), 'the build record takes the drawing');
  assert.deepEqual((await P.fileTree(name)).filter((f) => !before.includes(f) && !/^build\//.test(f) && !/\.hex$/.test(f)), [], 'nothing beside the drawing');
});

test('#6027 a program that leaves the JTAG port on (its .hex\'s FICD erased) and uses port A: warned, once, naming the source; none with JTAGEN off or no port A; the MCP\'s run_process the same', { skip: WIN }, async () => {
  const WARN = 'WARNING: pic: its program leaves the JTAG port on (FICD\'s JTAGEN, erased) and pic/main.c uses port A: RA0, RA1, RA4 and RA5 (the LEDs D3, D4, D7, D8) are the JTAG port\'s TMS, TCK, TDI and TDO, not the program\'s (#pragma config JTAGEN = OFF; in assembly config __FICD, JTAGEN_OFF)';
  const on = '#include <xc.h>\n//stub-jtag-on\nint main(void) {\n  TRISA = 0;\n  for (;;) LATA = 0x55;\n}\n';
  const name = await project({ 'pic/main.c': on });
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.filter(x => /^(ERROR|WARNING)/.test(x)), [WARN]);
  assert.equal(j.result.nodes[0].warnings, 1);
  const r = await tool('run_process').run({ project: name, process: 'firmware', node: 'pic' });
  assert.deepEqual([r.data.ok, r.data.errors, r.data.warnings], [true, [], [WARN]]);
  // (no port A, or only in a comment: no warning; the JTAG port off: none)
  for (const main of ['//stub-jtag-on\nint main(void) {\n  TRISB = 0; // not TRISA\n  for (;;);\n}\n', MAIN]) {
    await P.writeFile(name, 'pic/main.c', main);
    const k = await run(name);
    assert.deepEqual([k.status, k.lines.filter(x => /^(ERROR|WARNING)/.test(x))], ['ok', []], main);
  }
});

test('#5482 XC16\'s errors and warnings: gcc\'s, the assembler\'s, the linker\'s, as ERROR and WARNING lines by the project\'s file and line; no .hex written', { skip: WIN }, async () => {
  const name = await project({ 'pic/main.c': '#warning check the baud\nint main(void) {\n  #error no main yet\n}\n', 'pic/lib/delay.s': '  .error "no delay"\n' });
  const j = await run(name);
  assert.equal(j.status, 'error');
  assert.deepEqual(j.lines, [HEAD(2),
    'ERROR: pic/lib/delay.s:1: no delay',
    'ERROR: pic/main.c:3:4: #error no main yet',
    'WARNING: pic/main.c:1:2: #warning check the baud',
    'ERROR: pic: pic: its program did not compile (2 error(s), 1 warning(s))',
    'ERROR: the device(s) pic failed',
  ]);
  assert.ok(!fs.existsSync(path.join(P.projectDir(name), 'pic/build/lcd_uart.hex')), 'no .hex written (the example ships none, #7787)');
  const l = await project({ 'pic/main.c': 'int main(void) { for (;;); }  //stub-link-error\n' });
  const jl = await run(l);
  assert.deepEqual(jl.lines.slice(1), ['ERROR: Could not allocate section .nbss, size = 9000 bytes, attributes = bss near',
    'ERROR: pic: pic: its program did not compile (1 error(s), 0 warning(s))', 'ERROR: the device(s) pic failed']);
  // (#6262 regression: a failure no parser knows, said once with XC16's last lines, each once)
  const c = await project({ 'pic/main.c': 'int main(void) { for (;;); }  //stub-crash\n' });
  const jc = await run(c);
  assert.deepEqual(jc.lines.slice(1), ['ERROR: pic: XC16 failed (exit code 3): stub: first stub: second',
    'ERROR: pic: pic: its program did not compile (1 error(s), 0 warning(s))', 'ERROR: the device(s) pic failed']);
  // (warnings only: compiled, its warnings said)
  const w = await project({ 'pic/main.c': '#warning check the baud\nint main(void) { for (;;); }\n' });
  const jw = await run(w);
  assert.equal(jw.status, 'ok');
  assert.deepEqual(jw.lines.filter(x => /^(ERROR|WARNING)/.test(x)), ['WARNING: pic/main.c:1:2: #warning check the baud']);
});

test('#5482 a node with no firmware gets the one made, <id>/build/<id>.hex (#7787): its System document written', { skip: WIN }, async () => {
  const name = await project();
  // (its System its bench's, #6477: the node's firmware its part's property)
  const file = 'bench.circ.json';
  const bench = JSON.parse(await P.readFile(name, file));
  delete bench.parts.find(p => p.label === 'pic').firmware;
  await P.writeFile(name, file, `${JSON.stringify(bench, null, 2)}\n`);
  assert.equal(readBenchModel(await P.readFile(name, file), { path: file }).system.nodes.find(n => n.id === 'pic').firmware ?? null, null);
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines.slice(-5), [`pic: its firmware pic/build/pic.hex, ${WORDS} program word(s).`, ...MEMORY, 'pic: its firmware set to pic/build/pic.hex in bench.circ.json.']);
  const after = JSON.parse(await P.readFile(name, file));
  assert.equal(after.format, 'silinx-circuit', 'still a circuit');
  assert.equal(after.parts.find(p => p.label === 'pic').firmware, 'pic/build/pic.hex');
  assert.equal(readBenchModel(await P.readFile(name, file), { path: file }).system.nodes.find(n => n.id === 'pic').firmware, 'pic/build/pic.hex');
  // (the build plan: up to date, compiled by XC16)
  const c = await tool('check_drawing').run({ project: name, file });
  assert.equal(c.data.plan.lines.find(l => /^ {2}pic:/.test(l)), '  pic: up to date; compiled by XC16 to pic/build/pic.hex, programmed by its PKOB4 (MPLAB IPE)');
});

test('#5482 the refusals: no C nor assembly in the node\'s folder, no XC16 anywhere', { skip: WIN }, async () => {
  const name = await project({});
  await P.deleteFile(name, 'pic/lcd_uart.asm');   // (its assembly is silinx-pic24's assembler's, #5932)
  const j = await run(name);
  assert.equal(j.status, 'error');
  assert.deepEqual(j.lines, ['ERROR: pic: pic: no C or assembly in its folder pic/ (a .c or a .s: write one)', 'ERROR: the device(s) pic failed']);
  await writeConfig({ mode: 'silinx', paths: { xc16: path.join(tmp, 'none') }, xc16: { mode: 'local' } });
  try {
    await assert.rejects(startFirmwareCompile(name, { node: 'pic' }), { message: 'Build needs XC16 on the local server or the ISE machine: config.json\'s paths.xc16 is not a bin folder of XC16 (its xc16-gcc and xc16-bin2hex); not used (config.json\'s xc16.mode is local)' });
  } finally { await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'local' } }); }
});

test('#5482 XC16 in its image on the ISE machine: the build folder sent over ssh, build.sh run in the image, its .hex brought back; the remote folder removed', { skip: WIN }, async () => {
  const home = path.join(tmp, 'remote-home'), log = path.join(tmp, 'ssh.log'), dlog = path.join(tmp, 'docker.log');
  const was = process.env.PATH;
  // (the stand-in found in the "image" on its PATH: the fake docker runs it here)
  process.env.PATH = isolatedPath(fakes.ssh, fakes.docker, STUB, path.dirname(process.execPath));
  Object.assign(process.env, { FAKE_SSH_HOME: home, FAKE_SSH_LOG: log, FAKE_DOCKER_LOG: dlog });
  await writeConfig({ mode: 'silinx', ssh: { host: 'mini', user: 'dev', remoteDir: 'silinx-build' }, xc16: { mode: 'ssh' } });
  try {
    const name = await project({ 'pic/main.c': '#warning check the baud\nint main(void) { for (;;); }\n' });
    const j = await run(name);
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines, [
      'pic: its program (1 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by XC16 in the image silinx/xc16:2.10 on the ISE machine, -O1 (XC16\'s free licence: -O0 to -O2), in build/nodes/pic/firmware/.',
      'WARNING: pic/main.c:1:2: #warning check the baud',
      `pic: its firmware pic/build/lcd_uart.hex, ${WORDS} program word(s).`,
      ...MEMORY,
    ]);
    assert.equal(fileOf(name, 'pic/build/lcd_uart.hex'), LCD_HEX);
    const rdir = `silinx-build/${name}.pic.xc16`;
    const calls = fs.readFileSync(log, 'utf8').trim().split('\n');
    assert.equal(calls.length, 4, calls.join('\n'));
    assert.ok(calls.every(c => c.startsWith('dev@mini ')));
    assert.ok(calls[0].includes(`mkdir -p ${rdir} && tar -C ${rdir} -xf -`));
    assert.ok(calls[1].includes(`cd ${rdir} && docker run --rm --pull=never --network none`) && calls[1].endsWith('silinx/xc16:2.10 bash build.sh'), calls[1]);
    assert.ok(calls[2].endsWith(`tar -C ${rdir} -cf - out`));
    assert.ok(calls[3].endsWith(`rm -rf ${rdir}`));
    assert.ok(!fs.existsSync(path.join(home, rdir)), 'the remote folder removed');
    const script = fs.readFileSync(path.join(P.projectDir(name), 'build/nodes/pic/firmware/build.sh'), 'utf8').split('\n');
    assert.deepEqual(script.slice(-3), ['"$XC16_BIN/xc16-gcc" -mcpu=24FJ1024GB610 -omf=elf -O1 -g -Wall -o out/pic.elf src/main.c -T "$XC16_ROOT/support/PIC24F/gld/p24FJ1024GB610.gld" -Wl,--heap=512,-Map=out/pic.map || exit $?',
      '"$XC16_BIN/xc16-bin2hex" out/pic.elf -a -omf=elf', '']);
    // (the image not on the ISE machine: said so)
    const none = path.join(tmp, 'docker-none');
    fs.mkdirSync(none, { recursive: true });
    fs.writeFileSync(path.join(none, 'docker'), '#!/bin/sh\necho "docker: Error response from daemon: No such image: silinx/xc16:latest." >&2\nexit 125\n', { mode: 0o755 });
    process.env.PATH = isolatedPath(fakes.ssh, none, path.dirname(process.execPath));
    const e = await run(name);
    assert.equal(e.status, 'error');
    assert.deepEqual(e.lines.slice(1), ['ERROR: pic: the image silinx/xc16:2.10 is not on the ISE machine (build it there from Microchip\'s XC16 installer)',
      'ERROR: pic: pic: its program did not compile (1 error(s), 0 warning(s))', 'ERROR: the device(s) pic failed']);
    // (the ISE machine refuses the connection)
    process.env.FAKE_SSH_FAIL = '1';
    const f = await run(name);
    assert.deepEqual(f.lines.slice(1, 2), ['ERROR: pic: its sources could not be sent to the ISE machine (exit code 255)']);
  } finally {
    process.env.PATH = was;
    for (const k of ['FAKE_SSH_HOME', 'FAKE_SSH_LOG', 'FAKE_DOCKER_LOG', 'FAKE_SSH_FAIL']) delete process.env[k];
    await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'local' } });
  }
});

test('#6019 XC16 in its image in this computer\'s Docker (xc16.mode docker, the ISE runner\'s): build.sh run there on the build folder, its .hex made; the image missing said; toolchain_info says so', { skip: WIN }, async () => {
  const dlog = path.join(tmp, 'docker-local.log');
  const was = process.env.PATH;
  // (the stand-in found in the "image" on its PATH: the fake docker runs it here)
  process.env.PATH = isolatedPath(fakes.docker, STUB, path.dirname(process.execPath));
  Object.assign(process.env, { FAKE_DOCKER_LOG: dlog });
  await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'docker' } });
  try {
    const d = await detectXc16();
    assert.deepEqual([d.available, d.via, d.image, d.version, d.docker, d.reason, d.local.reason], [true, 'docker', 'silinx/xc16:2.10', '2.10', path.join(fakes.docker, 'docker'),
      'XC16 in the image silinx/xc16:2.10 in this computer\'s Docker (not used (config.json\'s xc16.mode is docker))', 'not used (config.json\'s xc16.mode is docker)']);
    const name = await project({ 'pic/main.c': '#warning check the baud\nint main(void) { for (;;); }\n' });
    const j = await run(name);
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines, [
      'pic: its program (1 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by XC16 in the image silinx/xc16:2.10 in this computer\'s Docker, -O1 (XC16\'s free licence: -O0 to -O2), in build/nodes/pic/firmware/.',
      'WARNING: pic/main.c:1:2: #warning check the baud',
      `pic: its firmware pic/build/lcd_uart.hex, ${WORDS} program word(s).`,
      ...MEMORY,
    ]);
    assert.equal(fileOf(name, 'pic/build/lcd_uart.hex'), LCD_HEX);
    const calls = fs.readFileSync(dlog, 'utf8').trim().split('\n');
    assert.deepEqual(calls.map(c => c.split(' ')[0]), ['image', 'image', 'run'], calls.join('\n'));
    assert.equal(calls[2], `run --rm --pull=never --network none --cap-drop ALL --security-opt no-new-privileges --pids-limit 512 -v ${path.join(P.projectDir(name), 'build/nodes/pic/firmware')}:/work -w /work${USER} silinx/xc16:2.10 bash build.sh`);
    const t = await tool('toolchain_info').run({});
    assert.equal(t.text.split('\n').find(l => l.startsWith('XC16')), 'XC16 2.10 (a PIC24\'s Build): available, in this computer\'s Docker: XC16 in the image silinx/xc16:2.10 in this computer\'s Docker (not used (config.json\'s xc16.mode is docker)).');
    // (the image not in this computer's Docker: not there, said; Compile Firmware refused)
    process.env.FAKE_DOCKER_NO_IMAGE = '1';
    assert.deepEqual((await detectXc16()).remote, { available: false, reason: 'the image silinx/xc16:2.10 is not in this computer\'s Docker' });
    await assert.rejects(startFirmwareCompile(name, { node: 'pic' }), { message: 'Build needs XC16 on the local server or the ISE machine: not used (config.json\'s xc16.mode is docker); the image silinx/xc16:2.10 is not in this computer\'s Docker' });
  } finally {
    process.env.PATH = was;
    for (const k of ['FAKE_DOCKER_LOG', 'FAKE_DOCKER_NO_IMAGE']) delete process.env[k];
    await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'local' } });
  }
});

test('#5482 MCP: run_process firmware on a PIC24 node, its errors, warnings and locations as the console\'s; toolchain_info says XC16', { skip: WIN }, async () => {
  const name = await project({ 'pic/main.c': '#warning check the baud\nint main(void) { for (;;); }\n' });
  const r = await tool('run_process').run({ project: name, process: 'firmware', node: 'pic' });
  assert.equal(r.isError, false);
  assert.ok(r.text.includes('Process "firmware" of <device pic> completed successfully with 1 warning(s) (XC16).'), r.text);
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['xc16', true, [], ['WARNING: pic/main.c:1:2: #warning check the baud']]);
  assert.deepEqual(r.data.locations, [{ severity: 'warning', text: 'WARNING: pic/main.c:1:2: #warning check the baud', file: 'pic/main.c', line: 1, col: 2 }]);
  await P.writeFile(name, 'pic/main.c', 'int main(void) {\n#error nope\n}\n');
  const e = await tool('run_process').run({ project: name, process: 'firmware', node: 'pic' });
  assert.equal(e.isError, true);
  assert.deepEqual(e.data.errors, ['ERROR: pic/main.c:2:2: #error nope', 'ERROR: pic: pic: its program did not compile (1 error(s), 0 warning(s))', 'ERROR: the device(s) pic failed']);
  assert.deepEqual(e.data.warnings, []);
  await assert.rejects(tool('run_process').run({ project: name, process: 'firmware', node: 'pic', toolchain: 'ise' }), { message: 'toolchain: a firmware is compiled by its device\'s own compiler (an Arduino\'s sketch by Silinx\'s avr-gcc, or arduino-cli when config.json names it, its .asm by Silinx\'s AVR assembler; a PIC24\'s C by XC16, its assembly by silinx-pic24\'s assembler; a PIC16\'s C by Silinx\'s own compiler): no toolchain to choose' });
  const t = await tool('toolchain_info').run({});
  assert.equal(t.text.split('\n').find(l => l.startsWith('XC16')), 'XC16 2.10 (a PIC24\'s Build): available, on this computer: XC16 2.10 installed here.');
  assert.deepEqual(t.data.xc16, { available: true, via: 'local', version: '2.10', reason: 'XC16 2.10 installed here', local: 'XC16 2.10 installed here', remote: 'not used (config.json\'s xc16.mode is local)' });
});

// the real XC16: Silinx's, or Microchip's when asked for (SILINX_TEST_COMPILERS, test/compilers-lib.mjs)
const REAL = compilersConfig(ASKED_OR_SILINX);
const real = await detectXc16({ ssh: {}, ...REAL });
test('#5482 the real XC16: a C program compiled with no warning, its .hex read by the emulator; an error by file and line', { skip: WIN, timeout: 300000 }, async () => {
  assertThere(real, 'XC16', ASKED_OR_SILINX);
  await writeConfig({ mode: 'silinx', ...REAL });
  try {
    const name = await project();
    const j = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'pic' })).id, { timeoutMs: 280000 });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines.filter(l => /^(ERROR|WARNING)/.test(l)), [], 'no warning');
    const hex = parseHex(fileOf(name, 'pic/build/lcd_uart.hex'));
    assert.ok(hex.words > 10 && !hex.warnings.length, `a program of the flash (${hex.words} words)`);
    await P.writeFile(name, 'pic/main.c', '#include <xc.h>\nint main(void) {\n  TRISQ = 0;\n}\n');
    const e = await waitJob(jobs, (await startFirmwareCompile(name, { node: 'pic' })).id, { timeoutMs: 280000 });
    assert.equal(e.status, 'error');
    assert.ok(e.lines.some(l => /^ERROR: pic\/main\.c:3(:\d+)?: .*TRISQ/.test(l)), e.lines.join('\n'));
  } finally { await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'local' } }); }
});

test('#5552 a drawing in the pic node: its C made (MCP write_file), compiled with the user\'s main.c calling it (#7197) by run_process firmware with them; the plan\'s sources the drawing too', { skip: WIN }, async () => {
  const name = await project({});
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/lock-fpga/src/lock.fsm.json'), 'utf8'));
  delete lock.generatedFile;
  const w = await tool('write_file').run({ project: name, path: 'pic/lock.fsm.json', text: JSON.stringify(lock, null, 2) });
  assert.deepEqual(w.text.split('\n').slice(1), ['pic/lock.c generated from pic/lock.fsm.json']);
  // (its main.c the user's, calling the drawing's functions: none made from the drawings, #7197)
  await tool('write_file').run({ project: name, path: 'pic/main.c', text: pic24Main('pic', [{ module: 'lock', file: 'pic/lock.fsm.json' }]) });
  const r = await tool('run_process').run({ project: name, process: 'firmware', node: 'pic' });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
  assert.ok(r.text.includes('pic: its program (2 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by XC16 2.10 on this computer, -O1 (XC16\'s free licence: -O0 to -O2), in build/nodes/pic/firmware/.'), r.text);
  const args = JSON.parse(fs.readFileSync(path.join(P.projectDir(name), 'build/nodes/pic/firmware/xc16-gcc.json'), 'utf8'));
  assert.deepEqual(args.filter(a => a.startsWith('src/')), ['src/lock.c', 'src/main.c']);
  const c = await tool('check_drawing').run({ project: name, file: 'bench.circ.json' })   // (migrated onto its bench when the MCP opened it, #6477);
  assert.deepEqual(c.data.plan.nodes.find(e => e.id === 'pic').sources, ['pic/lock.c', 'pic/lock.fsm.json', 'pic/main.c']);
  assert.equal(c.data.plan.lines.find(l => /^ {2}pic:/.test(l)), '  pic: up to date; compiled by XC16 to pic/build/lcd_uart.hex, programmed by its PKOB4 (MPLAB IPE)');
  // (the drawing, its C and the main.c deleted: nothing left to compile but its assembly)
  for (const f of ['pic/lock.fsm.json', 'pic/lock.c', 'pic/main.c']) await tool('delete_file').run({ project: name, path: f });
  const j = await run(name);
  // (its assembly alone left: silinx-pic24's assembler, #5932)
  assert.deepEqual(j.lines, ['pic: its program pic/lcd_uart.asm for the PIC24FJ1024GB610 (Explorer 16/32), by silinx-pic24\'s assembler.',
    `pic: its firmware pic/build/lcd_uart.hex, ${WORDS} program word(s).`,
    'Memory of pic (PIC24FJ1024GB610, Explorer 16/32):', `  Flash: ${WORDS} of 352256 program words (0%)`, '  RAM: not known (32768 bytes): an assembly program\'s is what it uses at run time']);
});
