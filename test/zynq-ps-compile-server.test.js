// A Zynq board's PS program compiled by the local server (#4687, part 1; server/zynq-ps-compile.js): arm-none-eabi-gcc
// found (config.json's path: a stand-in for it, test/fixtures/arm-gcc-stub) or not; a single device project's ps/ (its device's
// folder's, its node a System's, #7200's step 3) and a System node's compiled to their ELF in their build folders (Silinx's startup and linker script beside the sources), the job's
// exact lines (the compiler's errors and warnings by the project's file and line, none when there is none, the OCM
// overflowed); the refusals; the MCP's run_process ps and toolchain_info.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, makeFakes, isolatedPath, ROOT } from './server-helpers.js';
import { PS_LINKER_SCRIPT, PS_STARTUP } from '../core/zynq-ps-compile.js';

const STUB = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const WIN = process.platform === 'win32' ? 'the stand-in for arm-none-eabi-gcc is a script run by its #! line, not on Windows' : false;
let tmp, fakes;
before(async () => { tmp = await scratchEnv('silinx-ps-compile-'); fakes = await makeFakes(tmp); await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': STUB } }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startPsCompile, detectArmGcc, armGccPath } = await import('../server/zynq-ps-compile.js');
const { TOOLS } = await import('../server/mcp.js');
// (Linux: the docker run as this process's user, so that out/ is not root's: server/image-remote.js's rule)
const USER = process.platform === 'linux' && typeof process.getuid === 'function' ? ` --user ${process.getuid()}:${process.getgid()}` : '';
const tool = (n) => TOOLS.find((t) => t.name === n);

const MAIN = 'int main(void) { for (;;) { } }\n';
const FLAGS = ['-mcpu=cortex-a9', '-marm', '-mfloat-abi=soft', '-mno-unaligned-access', '-O2', '-g', '-Wall', '-ffreestanding', '-nostartfiles', '--specs=nosys.specs'];
let made = 0;
// (a single device project, its files in its device's folder, zybo_z7/: its node's id, #7200's step 3)
async function boardProject(files = { 'zybo_z7/ps/main.c': MAIN }, board = 'zybo-z7') {
  const name = `zb${++made}`;
  await P.createProject({ name, template: 'empty', board });
  for (const [f, t] of Object.entries(files)) await P.writeFile(name, f, t);
  return name;
}
const SYS = { format: 'silinx-system', version: 2, name: 'zynq', nodes: [
  { id: 'zybo', kind: 'fpga', module: 'uart', board: 'zybo-z7', variant: '20', ps: 'zybo/ps/main.c', interfaces: [], x: 0, y: 0 },
  { id: 'b2', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', interfaces: [], x: 300, y: 0 },
], links: [] };
async function systemProject(files = { 'zybo/ps/main.c': MAIN }) {
  const name = `zs${++made}`;
  await P.createProject({ name, template: 'uart-fpga' });
  await P.writeFile(name, 'zynq.sys.json', JSON.stringify(SYS, null, 2));
  for (const [f, t] of Object.entries(files)) await P.writeFile(name, f, t);
  // (a System of before: its description of format 5 says what it is, #7925)
  const pj = JSON.parse(fs.readFileSync(at(name, 'silinx.json'), 'utf8'));
  fs.writeFileSync(at(name, 'silinx.json'), JSON.stringify({ ...pj, version: 5, profile: 'system', board: null, constraints: null, top: null }, null, 2));
  fs.rmSync(at(name, 'bench.circ.json'), { force: true });   // (a System of before has no bench: its description says what it is)
  // (opened: its System document migrated onto its bench, the only reader of one, #7925)
  const m = await (await import('../server/bench-migrate.js')).migrateOnOpen(P, name);
  assert.deepEqual([m?.refused ?? null, fs.existsSync(at(name, 'zynq.sys.json')), fs.existsSync(at(name, 'bench.circ.json'))], [null, false, true]);
  return name;
}
const run = async (name, node) => waitJob(jobs, (await startPsCompile(name, node === undefined ? {} : { node })).id);
const at = (name, f) => path.join(P.projectDir(name), f);

const NONE = 'arm-none-eabi-gcc not found (the Arm GNU Toolchain: on the PATH or in config.json\'s paths[\'arm-none-eabi-gcc\'])';
const NO_MACHINE = 'no ISE machine (no ssh host in the toolchain settings)';

test('#4687 the compiler found: this computer\'s (its version), else the ISE machine\'s image over ssh; which one and why not the other; Arm\'s installer\'s folder', { skip: WIN }, async () => {
  const local = { available: true, reason: 'arm-none-eabi-gcc 14.2.1 installed here' };
  assert.deepEqual(await detectArmGcc(), { available: true, via: 'local', path: STUB, version: '14.2.1', image: null, reason: 'arm-none-eabi-gcc 14.2.1 installed here',
    local, remote: { available: false, reason: NO_MACHINE } });
  const gone = { 'arm-none-eabi-gcc': path.join(tmp, 'none') };
  assert.deepEqual(await detectArmGcc({ paths: gone }), { available: false, via: null, path: null, version: null, image: null, reason: `${NONE}; ${NO_MACHINE}`,
    local: { available: false, reason: NONE }, remote: { available: false, reason: NO_MACHINE } });
  const ssh = { host: 'mini', user: 'dev', remoteDir: 'silinx-build' };
  const both = await detectArmGcc({ paths: { 'arm-none-eabi-gcc': STUB }, ssh });
  assert.deepEqual([both.via, both.reason, both.remote], ['local', 'arm-none-eabi-gcc 14.2.1 installed here (the ISE machine\'s image not used)', { available: true, reason: 'the image silinx/arm-none-eabi:12.2 on the ISE machine, over ssh' }]);
  const r = await detectArmGcc({ paths: gone, ssh });
  assert.deepEqual([r.available, r.via, r.image, r.version, r.reason], [true, 'ssh', 'silinx/arm-none-eabi:12.2', '12.2', `arm-none-eabi-gcc in the image silinx/arm-none-eabi:12.2 on the ISE machine, over ssh (${NONE})`]);
  const forced = await detectArmGcc({ paths: { 'arm-none-eabi-gcc': STUB }, ssh, armGcc: { mode: 'ssh', image: 'me/arm:13.2' } });
  assert.deepEqual([forced.via, forced.version, forced.reason], ['ssh', '13.2', 'arm-none-eabi-gcc in the image me/arm:13.2 on the ISE machine, over ssh (not used (config.json\'s armGcc.mode is ssh))']);
  const only = await detectArmGcc({ paths: { 'arm-none-eabi-gcc': STUB }, ssh, armGcc: { mode: 'local' } });
  assert.deepEqual([only.via, only.remote.reason], ['local', 'not used (config.json\'s armGcc.mode is local)']);
  assert.equal((await detectArmGcc({ paths: gone, ssh, armGcc: { image: 'bad image;' } })).remote.reason, 'config.json\'s armGcc.image is not an image\'s name');
  const apps = path.join(tmp, 'ArmGNUToolchain'), bin = path.join(apps, '14.2.rel1', 'arm-none-eabi', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.copyFileSync(STUB, path.join(bin, 'arm-none-eabi-gcc')); fs.chmodSync(path.join(bin, 'arm-none-eabi-gcc'), 0o755);
  const found = armGccPath({}, { apps });
  assert.ok(found === path.join(bin, 'arm-none-eabi-gcc') || /arm-none-eabi-gcc$/.test(found || ''), String(found));
});

test('#4687 a single device project on the Zybo Z7: its zybo_z7/ps/ compiled to build/nodes/zybo_z7/ps/out/zybo_z7.elf with Silinx\'s startup and linker script; its lines exact, no warning', { skip: WIN }, async () => {
  const name = await boardProject({ 'zybo_z7/ps/main.c': MAIN, 'zybo_z7/ps/uart.h': '#define X 1\n', 'zybo_z7/ps/lib/util.c': 'int util(void) { return 1; }\n' });
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines, [
    'zybo_z7: its PS program (2 C and assembly file(s) of zybo_z7/ps/) for the Cortex-A9, by arm-none-eabi-gcc, with Silinx\'s startup code and Silinx\'s linker script (the on-chip memory), in build/nodes/zybo_z7/ps/.',
    'zybo_z7: its PS program build/nodes/zybo_z7/ps/out/zybo_z7.elf, 8 bytes loaded in the on-chip memory (16392 of its 192 KB used, its .bss and stack included), its entry 0x00000000.',
    'zybo_z7: its boot image build/nodes/zybo_z7/ps/out/BOOT.bin, 3072 bytes: in the root of a microSD card (FAT), the board\'s boot jumper on SD, it starts the program at power-on (not proved on a board yet).',
  ]);
  assert.deepEqual(j.result, { node: 'zybo_z7', elf: 'build/nodes/zybo_z7/ps/out/zybo_z7.elf', boot: 'build/nodes/zybo_z7/ps/out/BOOT.bin', entry: 0, size: 8, memsz: 16392, warnings: 0 });
  const dir = at(name, 'build/nodes/zybo_z7/ps');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'args.json'), 'utf8')), [...FLAGS, '-T', 'silinx/ps.ld', 'silinx/startup.S', 'src/lib/util.c', 'src/main.c', '-o', 'out/zybo_z7.elf', '-Wl,-Map=out/zybo_z7.map']);
  assert.deepEqual([fs.readFileSync(path.join(dir, 'silinx/startup.S'), 'utf8'), fs.readFileSync(path.join(dir, 'silinx/ps.ld'), 'utf8'), fs.readFileSync(path.join(dir, 'src/uart.h'), 'utf8')], [PS_STARTUP, PS_LINKER_SCRIPT, '#define X 1\n']);
  // (its boot image, #4692: the program's 8 bytes at 0x900, after the header)
  const boot = fs.readFileSync(path.join(dir, 'out/BOOT.bin'));
  assert.deepEqual([boot.length, boot.readUInt32LE(0x24), [...boot.subarray(0x900, 0x908)]], [3072, 0x584C4E58, [0xfe, 0xff, 0xff, 0xea, 0xfe, 0xff, 0xff, 0xea]]);
  // (the build folder's files, and the record of what was compiled, the header too: each source's hash, SHA-256's first 16 digits, #4690)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['args.json', 'built-from.json', 'out', 'silinx', 'src']);
  const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'built-from.json'), 'utf8')),
    { sources: { 'zybo_z7/ps/lib/util.c': hash('int util(void) { return 1; }\n'), 'zybo_z7/ps/main.c': hash(MAIN), 'zybo_z7/ps/uart.h': hash('#define X 1\n') }, part: 'F1' });   // (its device's part on the bench, #11362)
});

test('#4687 a System\'s Zynq node: its zybo/ps/ compiled to build/nodes/zybo/ps/out/zybo.elf; the user\'s linker script and startup in place of Silinx\'s', { skip: WIN }, async () => {
  const name = await systemProject({ 'zybo/ps/main.c': MAIN, 'zybo/ps/startup.S': '  .global _start\n_start: b .\n', 'zybo/ps/mine.ld': 'ENTRY(_start)\n' });
  const j = await run(name, 'zybo');
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines, [
    'zybo: its PS program (2 C and assembly file(s) of zybo/ps/) for the Cortex-A9, by arm-none-eabi-gcc, with its zybo/ps/startup.S and its zybo/ps/mine.ld, in build/nodes/zybo/ps/.',
    'zybo: its PS program build/nodes/zybo/ps/out/zybo.elf, 8 bytes loaded in the on-chip memory (16392 of its 192 KB used, its .bss and stack included), its entry 0x00000000.',
    'zybo: its boot image build/nodes/zybo/ps/out/BOOT.bin, 3072 bytes: in the root of a microSD card (FAT), the board\'s boot jumper on SD, it starts the program at power-on (not proved on a board yet); it does not configure the PL: it has no bitstream yet: run Generate Programming File, then Compile PS Program.',
  ]);
  assert.deepEqual(JSON.parse(fs.readFileSync(at(name, 'build/nodes/zybo/ps/args.json'), 'utf8')).slice(FLAGS.length), ['-T', 'src/mine.ld', 'src/main.c', 'src/startup.S', '-o', 'out/zybo.elf', '-Wl,-Map=out/zybo.map']);
});

test('#4687 the compiler\'s errors and warnings by the project\'s file; the OCM overflowed; an ELF outside the OCM refused', { skip: WIN }, async () => {
  const name = await boardProject({ 'zybo_z7/ps/main.c': '#warning check the clock\nint main(void) {\n  #error not yet\n}\n' });
  const j = await run(name);
  assert.equal(j.status, 'error');
  assert.deepEqual(j.lines.slice(1), ['ERROR: zybo_z7/ps/main.c:3:4: #error not yet', 'WARNING: zybo_z7/ps/main.c:1:2: #warning check the clock', 'ERROR: its PS program did not compile (1 error(s), 1 warning(s))']);
  await P.writeFile(name, 'zybo_z7/ps/main.c', MAIN);
  process.env.STUB_OVERFLOW = '1200';
  try {
    const o = await run(name);
    assert.deepEqual(o.lines.slice(1), ['ERROR: collect2: error: ld returned 1 exit status',
      'ERROR: the program does not fit in the on-chip memory\'s 192 KB (its stack\'s 16 KB included): 1200 bytes too many', 'ERROR: its PS program did not compile (2 error(s), 0 warning(s))']);
  } finally { delete process.env.STUB_OVERFLOW; }
  // (#6262 regression: a failure no parser knows, said once with the compiler's last lines, each once)
  process.env.STUB_CRASH = '1';
  try {
    const c = await run(name);
    assert.deepEqual(c.lines.slice(1), ['ERROR: arm-none-eabi-gcc failed (exit code 3): stub: first stub: second', 'ERROR: its PS program did not compile (1 error(s), 0 warning(s))']);
  } finally { delete process.env.STUB_CRASH; }
  process.env.STUB_ADDR = String(0x00100000);
  try {
    const d = await run(name);
    assert.deepEqual(d.lines.slice(1), ['ERROR: its ELF: a segment at 0x00100000–0x00100007, outside the on-chip memory\'s 0x00000000–0x0002FFFF (its linker script)']);
  } finally { delete process.env.STUB_ADDR; }
});

test('#4687 the refusals: no node in a System, a node in a single device project, a board with no PS, no C, untrusted, no compiler', { skip: WIN }, async () => {
  const sys = await systemProject();
  const refused = (name, args, message) => assert.rejects(startPsCompile(name, args), { message });
  await refused(sys, {}, 'node: the device whose PS program is compiled (its Zynq devices: zybo)');
  await refused(sys, { node: 'b2' }, 'b2: not an FPGA on a Zynq board (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7): no processing system');
  await refused(sys, { node: 'nope' }, `no device 'nope' on the bench of '${sys}' (its Zynq devices: zybo)`);
  const zb = await boardProject();
  await refused(zb, { node: 'zybo' }, `node: the project '${zb}' has one Zynq device: its PS program is compiled with no node`);
  const b3 = await boardProject({ 'basys3/ps/main.c': MAIN }, 'basys3');
  await refused(b3, {}, `the project '${b3}' is not on a Zynq board (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7): its board basys3 has no processing system`);
  const empty = await boardProject({});
  await refused(empty, {}, 'zybo_z7: no C in its zybo_z7/ps/ (its PS program: a .c, Add Source\'s PS Program)');
  await P.updateProject(zb, (p) => ({ ...p, trusted: false }));
  await assert.rejects(startPsCompile(zb, {}), (e) => e.status === 403 && /arm-none-eabi-gcc/.test(e.message));
  await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': path.join(tmp, 'none') } });
  try {
    await refused(await boardProject(), {}, `Compile PS Program needs arm-none-eabi-gcc on the local server or the ISE machine: ${NONE}; ${NO_MACHINE}`);
  } finally { await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': STUB } }); }
});

test('#4687 MCP: run_process ps, its warnings and locations; its refusals; toolchain_info says arm-none-eabi-gcc', { skip: WIN }, async () => {
  const name = await boardProject({ 'zybo_z7/ps/main.c': '#warning check the clock\nint main(void) { for (;;) { } }\n' });
  const r = await tool('run_process').run({ project: name, process: 'ps' });
  assert.equal(r.isError, false, r.text);
  assert.ok(r.text.includes('Process "ps" of <PS program> completed successfully with 1 warning(s) (arm-none-eabi-gcc).'), r.text);
  assert.deepEqual([r.data.toolchain, r.data.ok, r.data.errors, r.data.warnings], ['arm-gcc', true, [], ['WARNING: zybo_z7/ps/main.c:1:2: #warning check the clock']]);
  assert.deepEqual(r.data.locations, [{ severity: 'warning', text: 'WARNING: zybo_z7/ps/main.c:1:2: #warning check the clock', file: 'zybo_z7/ps/main.c', line: 1, col: 2 }]);
  const sys = await systemProject();
  const s = await tool('run_process').run({ project: sys, process: 'ps', node: 'zybo' });
  assert.ok(s.text.includes('Process "ps" of <device zybo> completed successfully (arm-none-eabi-gcc).'), s.text);
  assert.deepEqual(s.data.warnings, []);
  await assert.rejects(tool('run_process').run({ project: name, process: 'ps', toolchain: 'ise' }), { message: 'toolchain: a PS program is compiled by arm-none-eabi-gcc (no toolchain to choose)' });
  await assert.rejects(tool('run_process').run({ project: sys, process: 'ps' }), { message: 'node: the device whose PS program is compiled (its Zynq devices: zybo)' });
  const t = await tool('toolchain_info').run({});
  assert.equal(t.text.split('\n').find((l) => l.startsWith('arm-none-eabi-gcc')), 'arm-none-eabi-gcc 14.2.1 (a Zynq\'s Compile PS Program): available, on this computer: arm-none-eabi-gcc 14.2.1 installed here.');
  assert.deepEqual(t.data.armGcc, { available: true, via: 'local', version: '14.2.1', reason: 'arm-none-eabi-gcc 14.2.1 installed here', local: 'arm-none-eabi-gcc 14.2.1 installed here', remote: NO_MACHINE });
});

test('#6019 arm-none-eabi-gcc in its image in this computer\'s Docker (armGcc.mode docker, the ISE runner\'s): build.sh run there on the build folder, its ELF made; the image missing said; toolchain_info says so', { skip: WIN }, async () => {
  const dlog = path.join(tmp, 'docker-local.log');
  const was = process.env.PATH;
  // (the stand-in found in the "image" on its PATH: the fake docker runs it here)
  process.env.PATH = isolatedPath(fakes.docker, path.dirname(STUB), path.dirname(process.execPath));
  Object.assign(process.env, { FAKE_DOCKER_LOG: dlog });
  await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': STUB }, armGcc: { mode: 'docker' } });
  try {
    const d = await detectArmGcc();
    assert.deepEqual([d.available, d.via, d.image, d.version, d.docker, d.reason], [true, 'docker', 'silinx/arm-none-eabi:12.2', '12.2', path.join(fakes.docker, 'docker'),
      'arm-none-eabi-gcc in the image silinx/arm-none-eabi:12.2 in this computer\'s Docker (not used (config.json\'s armGcc.mode is docker))']);
    const name = await systemProject({ 'zybo/ps/main.c': '#warning check the clock\n' + MAIN });
    const j = await run(name, 'zybo');
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines, [
      'zybo: its PS program (1 C and assembly file(s) of zybo/ps/) for the Cortex-A9, by arm-none-eabi-gcc in the image silinx/arm-none-eabi:12.2 in this computer\'s Docker, with Silinx\'s startup code and Silinx\'s linker script (the on-chip memory), in build/nodes/zybo/ps/.',
      'WARNING: zybo/ps/main.c:1:2: #warning check the clock',
      'zybo: its PS program build/nodes/zybo/ps/out/zybo.elf, 8 bytes loaded in the on-chip memory (16392 of its 192 KB used, its .bss and stack included), its entry 0x00000000.',
      'zybo: its boot image build/nodes/zybo/ps/out/BOOT.bin, 3072 bytes: in the root of a microSD card (FAT), the board\'s boot jumper on SD, it starts the program at power-on (not proved on a board yet); it does not configure the PL: it has no bitstream yet: run Generate Programming File, then Compile PS Program.',
    ]);
    const calls = fs.readFileSync(dlog, 'utf8').trim().split('\n');
    assert.deepEqual(calls.map((c) => c.split(' ')[0]), ['image', 'image', 'run'], calls.join('\n'));
    assert.equal(calls[2], `run --rm --pull=never --network none --cap-drop ALL --security-opt no-new-privileges --pids-limit 512 -v ${at(name, 'build/nodes/zybo/ps')}:/work -w /work${USER} silinx/arm-none-eabi:12.2 bash build.sh`);
    const t = await tool('toolchain_info').run({});
    assert.equal(t.text.split('\n').find((l) => l.startsWith('arm-none-eabi-gcc')), 'arm-none-eabi-gcc 12.2 (a Zynq\'s Compile PS Program): available, in this computer\'s Docker: arm-none-eabi-gcc in the image silinx/arm-none-eabi:12.2 in this computer\'s Docker (not used (config.json\'s armGcc.mode is docker)).');
    // (the image not in this computer's Docker: not there, said; Compile PS Program refused)
    process.env.FAKE_DOCKER_NO_IMAGE = '1';
    assert.deepEqual((await detectArmGcc()).remote, { available: false, reason: 'the image silinx/arm-none-eabi:12.2 is not in this computer\'s Docker' });
    await assert.rejects(startPsCompile(name, { node: 'zybo' }), { message: 'Compile PS Program needs arm-none-eabi-gcc on the local server or the ISE machine: not used (config.json\'s armGcc.mode is docker); the image silinx/arm-none-eabi:12.2 is not in this computer\'s Docker' });
  } finally {
    process.env.PATH = was;
    for (const k of ['FAKE_DOCKER_LOG', 'FAKE_DOCKER_NO_IMAGE']) delete process.env[k];
    await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': STUB } });
  }
});

test('#4687 arm-none-eabi-gcc in its image on the ISE machine: the build folder sent over ssh, build.sh run in the image, its ELF brought back; the remote folder removed', { skip: WIN }, async () => {
  const home = path.join(tmp, 'remote-home'), log = path.join(tmp, 'ssh.log'), dlog = path.join(tmp, 'docker.log');
  const was = process.env.PATH;
  // (the stand-in found in the "image" on its PATH: the fake docker runs it here)
  process.env.PATH = isolatedPath(fakes.ssh, fakes.docker, path.dirname(STUB), path.dirname(process.execPath));
  Object.assign(process.env, { FAKE_SSH_HOME: home, FAKE_SSH_LOG: log, FAKE_DOCKER_LOG: dlog });
  await writeConfig({ mode: 'silinx', ssh: { host: 'mini', user: 'dev', remoteDir: 'silinx-build' }, armGcc: { mode: 'ssh' } });
  try {
    const name = await systemProject({ 'zybo/ps/main.c': '#warning check the clock\n' + MAIN });
    const j = await run(name, 'zybo');
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual(j.lines, [
      'zybo: its PS program (1 C and assembly file(s) of zybo/ps/) for the Cortex-A9, by arm-none-eabi-gcc in the image silinx/arm-none-eabi:12.2 on the ISE machine, with Silinx\'s startup code and Silinx\'s linker script (the on-chip memory), in build/nodes/zybo/ps/.',
      'WARNING: zybo/ps/main.c:1:2: #warning check the clock',
      'zybo: its PS program build/nodes/zybo/ps/out/zybo.elf, 8 bytes loaded in the on-chip memory (16392 of its 192 KB used, its .bss and stack included), its entry 0x00000000.',
      'zybo: its boot image build/nodes/zybo/ps/out/BOOT.bin, 3072 bytes: in the root of a microSD card (FAT), the board\'s boot jumper on SD, it starts the program at power-on (not proved on a board yet); it does not configure the PL: it has no bitstream yet: run Generate Programming File, then Compile PS Program.',
    ]);
    const rdir = `silinx-build/${name}.zybo.arm`;
    const calls = fs.readFileSync(log, 'utf8').trim().split('\n');
    assert.equal(calls.length, 4, calls.join('\n'));
    assert.ok(calls.every((c) => c.startsWith('dev@mini ')));
    assert.ok(calls[0].includes(`mkdir -p ${rdir} && tar -C ${rdir} -xf -`));
    assert.ok(calls[1].includes(`cd ${rdir} && docker run --rm --pull=never --network none`) && calls[1].endsWith('silinx/arm-none-eabi:12.2 bash build.sh'), calls[1]);
    assert.ok(calls[2].endsWith(`tar -C ${rdir} -cf - out`) && calls[3].endsWith(`rm -rf ${rdir}`));
    assert.ok(!fs.existsSync(path.join(home, rdir)), 'the remote folder removed');
    assert.deepEqual(fs.readFileSync(at(name, 'build/nodes/zybo/ps/build.sh'), 'utf8').split('\n').slice(-2),
      [`arm-none-eabi-gcc ${FLAGS.join(' ')} -T silinx/ps.ld silinx/startup.S src/main.c -o out/zybo.elf -Wl,-Map=out/zybo.map`, '']);
    // (a single device project's remote folder: <project>.<its node>.arm, its node its device's folder, #7200's step 3)
    const zb = await boardProject();
    assert.equal((await run(zb)).status, 'ok');
    assert.ok(fs.readFileSync(log, 'utf8').includes(`silinx-build/${zb}.zybo_z7.arm`));
    // (the image not on the ISE machine: said so)
    const none = path.join(tmp, 'docker-none');
    fs.mkdirSync(none, { recursive: true });
    fs.writeFileSync(path.join(none, 'docker'), '#!/bin/sh\necho "docker: Error response from daemon: No such image: silinx/arm-none-eabi:12.2." >&2\nexit 125\n', { mode: 0o755 });
    process.env.PATH = isolatedPath(fakes.ssh, none, path.dirname(process.execPath));
    const e = await run(name, 'zybo');
    assert.deepEqual(e.lines.slice(1), ['ERROR: the image silinx/arm-none-eabi:12.2 is not on the ISE machine (build it there from Debian\'s gcc-arm-none-eabi and libnewlib-arm-none-eabi)',
      'ERROR: its PS program did not compile (1 error(s), 0 warning(s))']);
    // (the ISE machine refuses the connection)
    process.env.FAKE_SSH_FAIL = '1';
    const f = await run(name, 'zybo');
    assert.deepEqual(f.lines.slice(1, 2), ['ERROR: zybo: its sources could not be sent to the ISE machine (exit code 255)']);
  } finally {
    process.env.PATH = was;
    for (const k of ['FAKE_SSH_HOME', 'FAKE_SSH_LOG', 'FAKE_DOCKER_LOG', 'FAKE_SSH_FAIL']) delete process.env[k];
    await writeConfig({ mode: 'silinx', paths: { 'arm-none-eabi-gcc': STUB } });
  }
});
