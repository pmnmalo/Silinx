// A Zynq board's PS program loaded over JTAG and started by the local server's OpenOCD (#4687, part 3b;
// server/zynq-ps-run.js): OpenOCD found (config.json's path: a stand-in for it, test/fixtures/openocd-stub) or not, said;
// the ELF Compile PS Program made (by the stand-in arm-none-eabi-gcc) run from its build folder's run/ (the Tcl from its
// checked plan, the segments' files); the job's exact lines, OpenOCD's warnings and errors; the refusals before OpenOCD
// runs (no ELF, an old one, a board with no PS, an untrusted project, no OpenOCD); the MCP's program_board ps and
// toolchain_info. A single device project's PS program its node's, its device's folder's (zybo_z7/ps/, #7200's step 3).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, ROOT } from './server-helpers.js';

const GCC = path.join(ROOT, 'test/fixtures/arm-gcc-stub/arm-none-eabi-gcc');
const OCD = path.join(ROOT, 'test/fixtures/openocd-stub/openocd');
const WIN = process.platform === 'win32' ? 'the stand-ins are scripts run by their #! line, not on Windows' : false;
let tmp;
const config = (paths = { 'arm-none-eabi-gcc': GCC, openocd: OCD }) => writeConfig({ mode: 'silinx', paths });
before(async () => { tmp = await scratchEnv('silinx-ps-run-'); await config(); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { startPsCompile } = await import('../server/zynq-ps-compile.js');
const { startPsRun, detectOpenocd } = await import('../server/zynq-ps-run.js');
const { TOOLS } = await import('../server/mcp.js');
const tool = (n) => TOOLS.find((t) => t.name === n);

const MAIN = 'int main(void) { for (;;) { } }\n';
let made = 0;
async function boardProject({ compile = true, board = 'zybo-z7' } = {}) {
  const name = `zr${++made}`;
  await P.createProject({ name, template: 'empty', board });
  await P.writeFile(name, `${board.replace(/-/g, '_')}/ps/main.c`, MAIN);   // (its device's folder's ps/)
  if (compile) assert.equal((await waitJob(jobs, (await startPsCompile(name, {})).id)).status, 'ok');
  return name;
}
const run = async (name, node) => waitJob(jobs, (await startPsRun(name, node === undefined ? {} : { node })).id);
const NONE = 'OpenOCD not found (install it: on the PATH or in config.json\'s paths.openocd; Silinx does not install it)';

test('#4687 OpenOCD found: its version; not found, said why (Silinx does not install it)', { skip: WIN }, async () => {
  assert.deepEqual(await detectOpenocd(), { available: true, path: OCD, version: '0.12.0', reason: 'OpenOCD 0.12.0 found' });
  assert.deepEqual(await detectOpenocd({ paths: { openocd: path.join(tmp, 'none') } }), { available: false, path: null, version: null, reason: NONE });
});

test('#4687 Run PS Program on a single device project: the ELF loaded by OpenOCD from build/nodes/zybo_z7/ps/run/, its lines exact; its warning said', { skip: WIN }, async () => {
  const name = await boardProject();
  const j = await run(name);
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.lines, [
    'zybo_z7: its PS program build/nodes/zybo_z7/ps/out/zybo_z7.elf (8 bytes) loaded over JTAG by OpenOCD 0.12.0, after ps7_init (26 register operations of the SLCR), CPU 0 started at 0x00000000; its script build/nodes/zybo_z7/ps/run/run.tcl.',
    'WARNING: OpenOCD: zynq.cpu1: ran after reset and before halt ...',
    'zybo_z7: its PL is configured: its level shifters enabled, its resets released.',
    'zybo_z7: its PS program runs on CPU 0 (its UART on the board\'s USB serial port).',
  ]);
  assert.deepEqual(j.result, { node: 'zybo_z7', elf: 'build/nodes/zybo_z7/ps/out/zybo_z7.elf', bytes: 8, entry: 0, pl: true, warnings: 1 });
  const dir = path.join(P.projectDir(name), 'build/nodes/zybo_z7/ps/run');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'args.json'), 'utf8')), { args: ['-f', 'run.tcl'], images: [{ file: 'ps-0.bin', addr: '0x00000000', size: 8 }] });
  assert.match(fs.readFileSync(path.join(dir, 'run.tcl'), 'utf8'), /\nresume 0x00000000\nshutdown\n$/);
  // (no board: OpenOCD's error, said, the job failed)
  process.env.STUB_OPENOCD_NO_BOARD = '1';
  try {
    const f = await run(name);
    assert.equal(f.status, 'error');
    assert.deepEqual(f.lines.slice(1), ['ERROR: OpenOCD: unable to open ftdi device with vid 0403, pid 6010, description \'*\', serial \'*\' at bus location \'*\'',
      'ERROR: its PS program was not started (is the board connected and on, its boot jumper on JTAG?)']);
  } finally { delete process.env.STUB_OPENOCD_NO_BOARD; }
});

test('#4692 a single device\'s PS program in its board\'s DDR: linked, set up and loaded there; compiled for the other memory, refused', { skip: WIN }, async () => {
  const name = await boardProject({ compile: false, board: 'arty-z7' }), bench = path.join(P.projectDir(name), 'bench.circ.json');
  const setMem = (v) => { const b = JSON.parse(fs.readFileSync(bench, 'utf8')); for (const p of b.parts) if (p.type === 'fpga-arty-z7') { if (v) p.psMem = v; else delete p.psMem; } fs.writeFileSync(bench, JSON.stringify(b)); };
  const compile = async () => waitJob(jobs, (await startPsCompile(name, {})).id);
  setMem('ddr');
  // (an ELF linked at 0, as by a linker script of the user's: refused)
  const at0 = await compile();
  assert.deepEqual([at0.status, at0.lines.filter((l) => l.startsWith('ERROR'))], ['error', ['ERROR: its ELF: a segment at 0x00000000–0x00000007, outside the DDR\'s 0x00100000–0x1FFFFFFF (its linker script)']]);
  process.env.STUB_ADDR = '0x00100000';
  try {
    const c = await compile(), dir = path.join(P.projectDir(name), 'build/nodes/arty_z7/ps');
    assert.equal(c.status, 'ok', c.lines.join('\n'));
    assert.match(c.lines.at(-2), /8 bytes loaded in the DDR \(16392 of its 511 MB used, its \.bss and stack included\), its entry 0x00100000\.$/);
    assert.match(fs.readFileSync(path.join(dir, 'silinx/ps.ld'), 'utf8'), /DDR \(rwx\) : ORIGIN = 0x00100000/);
    assert.match(fs.readFileSync(path.join(dir, 'silinx/startup.S'), 'utf8'), /mcr p15, 0, r0, c12, c0, 0/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'built-from.json'), 'utf8')).memory, 'ddr');
    // (its boot image: the 8 bytes first, copied to the DDR by the stage, #4692)
    assert.match(c.lines.at(-1), /^arty_z7: its boot image build\/nodes\/arty_z7\/ps\/out\/BOOT\.bin, \d+ bytes: /);
    assert.deepEqual([...fs.readFileSync(path.join(dir, 'out/BOOT.bin')).subarray(0x900, 0x908)], [0xfe, 0xff, 0xff, 0xea, 0xfe, 0xff, 0xff, 0xea]);
    const j = await run(name);
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.match(j.lines[0], /after ps7_init \(\d+ register operations of the SLCR\) and the DDR's set-up \(\d+, not proved on a board yet\), CPU 0 started at 0x00100000; its script /);
    assert.deepEqual([j.result.entry, JSON.parse(fs.readFileSync(path.join(dir, 'run/args.json'), 'utf8')).images], [0x00100000, [{ file: 'ps-0.bin', addr: '0x00100000', size: 8 }]]);
  } finally { delete process.env.STUB_ADDR; }
  setMem('');
  await assert.rejects(startPsRun(name, {}), { message: 'build/nodes/arty_z7/ps/out/arty_z7.elf was compiled for the DDR, not for the on-chip memory: compile the PS program again (Compile PS Program)' });
});

test('#10758 the PL not configured: said, the program started; a warning when it uses the PL, in the job and in the MCP', { skip: WIN }, async () => {
  const name = await boardProject(), bench = path.join(P.projectDir(name), 'bench.circ.json');
  process.env.STUB_OPENOCD_NO_PL = '1';
  try {
    const j = await run(name);
    assert.deepEqual([j.status, j.lines.slice(2), j.result.pl, j.result.warnings], ['ok', [
      'zybo_z7: its PL is not configured: its level shifters and resets left as they were. If you configure it now, Run PS Program again to connect the two.',
      'zybo_z7: its PS program runs on CPU 0 (its UART on the board\'s USB serial port).'], false, 1]);
    const b = JSON.parse(fs.readFileSync(bench, 'utf8'));
    for (const p of b.parts) if (p.type === 'fpga-zybo-z7') p.psEmio = { 0: 'led[0]' };
    fs.writeFileSync(bench, JSON.stringify(b));
    const WARN = 'WARNING: zybo_z7: its PL is not configured, which this program uses: configure the PL, then Run PS Program again.';
    const w = await run(name);
    assert.deepEqual([w.status, w.lines[2], w.result.warnings], ['ok', WARN, 2]);
    const m = await tool('program_board').run({ project: name, ps: true });
    assert.deepEqual([m.isError, m.text.split('\n').includes(WARN), m.data.pl], [false, true, false]);
  } finally { delete process.env.STUB_OPENOCD_NO_PL; }
});

test('#4692 a program whose register map has an interrupt (written by the MCP, checked by it): Silinx\'s startup code has its handler; compiled, run; the map without it, or in error, refused', { skip: WIN }, async () => {
  const name = await boardProject({ compile: false }), bench = path.join(P.projectDir(name), 'bench.circ.json'), map = 'zybo_z7/cnt_regs.regs.json';
  const write = async (irq, again = true) => {
    if (again) await tool('read_file').run({ project: name, path: map });   // (its HDL file's name noted in it as it was made)
    await tool('write_file').run({ project: name, path: map, text: JSON.stringify({ format: 'silinx-regmap', version: 1, name: 'cnt_regs', bus: 'axi', ...(irq ? { irq } : {}), registers: [{ name: 'ack', addr: 0, width: 1, access: 'wo', strobe: true }] }) });
  };
  const checked = async () => (await tool('check_drawing').run({ project: name, file: map })).data;
  const b = JSON.parse(fs.readFileSync(bench, 'utf8'));
  for (const p of b.parts) if (p.type === 'fpga-zybo-z7') p.psMap = map;
  fs.writeFileSync(bench, JSON.stringify(b));
  await write('tick', false);
  assert.deepEqual([(await checked()).errors, (await checked()).warnings], [[], []]);
  const c = await waitJob(jobs, (await startPsCompile(name, {})).id), dir = path.join(P.projectDir(name), 'build/nodes/zybo_z7/ps');
  assert.equal(c.status, 'ok', c.lines.join('\n'));
  assert.match(c.lines[0], /, with Silinx's startup code \(its IRQ handler calls cnt_regs_irq\) and Silinx's linker script /);
  assert.deepEqual(c.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), ['WARNING: zybo_z7: its boot image does not configure the PL, which this program uses: it has no bitstream yet: run Generate Programming File, then Compile PS Program.']);
  assert.match(fs.readFileSync(path.join(dir, 'silinx/startup.S'), 'utf8'), / {2}bleq cnt_regs_irq\n/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'built-from.json'), 'utf8')).irq, 'cnt_regs_irq');
  assert.equal((await run(name)).status, 'ok');
  await write(null);
  await assert.rejects(startPsRun(name, {}), { message: `build/nodes/zybo_z7/ps/out/zybo_z7.elf is out of date (the interrupt of ${map} changed): compile the PS program again (Compile PS Program)` });
  await write('ack');
  const E = 'the interrupt ack is a register\'s name: one port of the module for both';
  assert.match(JSON.stringify((await checked()).errors), new RegExp(E));
  await assert.rejects(startPsCompile(name, {}), { message: `zybo_z7: ${map}: ${E}` });
});

test('#4687 the refusals before OpenOCD runs: no ELF, an old one, a board with no PS, an untrusted project, no OpenOCD', { skip: WIN }, async () => {
  const refused = (name, args, message) => assert.rejects(startPsRun(name, args), { message });
  const fresh = await boardProject({ compile: false });
  await refused(fresh, {}, 'no build/nodes/zybo_z7/ps/out/zybo_z7.elf yet: compile the PS program first (Compile PS Program)');
  const old = await boardProject();
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(path.join(P.projectDir(old), 'zybo_z7/ps/main.c'), later, later);
  await refused(old, {}, 'build/nodes/zybo_z7/ps/out/zybo_z7.elf is older than zybo_z7/ps/main.c: compile the PS program again (Compile PS Program)');
  // (compiled for the device that had its name before a pull, #11362: its record says another part of the bench)
  const pulled = await boardProject(), rec = path.join(P.projectDir(pulled), 'build/nodes/zybo_z7/ps/built-from.json'), own = JSON.parse(fs.readFileSync(rec, 'utf8'));
  assert.equal(typeof own.part, 'string');
  fs.writeFileSync(rec, JSON.stringify({ ...own, part: 'other' }));
  await refused(pulled, {}, "build/nodes/zybo_z7/ps/out/zybo_z7.elf is another device's, which had the name zybo_z7: compile the PS program again (Compile PS Program)");
  const b3 = await boardProject({ compile: false, board: 'basys3' });
  await refused(b3, {}, `the project '${b3}' is not on a Zynq board (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7): its board basys3 has no processing system`);
  const un = await boardProject();
  await P.updateProject(un, (p) => ({ ...p, trusted: false }));
  await assert.rejects(startPsRun(un, {}), (e) => e.status === 403 && /OpenOCD runs only once you trust it/.test(e.message));
  const ok = await boardProject();
  await config({ 'arm-none-eabi-gcc': GCC, openocd: path.join(tmp, 'none') });
  try { await refused(ok, {}, `Run PS Program needs OpenOCD on the local server: ${NONE}`); } finally { await config(); }
  assert.equal(fs.existsSync(path.join(P.projectDir(ok), 'build/nodes/zybo_z7/ps/run')), false, 'nothing written');
});

test('#4687 MCP: program_board ps starts the PS program, its lines; its refusals; toolchain_info says OpenOCD', { skip: WIN }, async () => {
  const name = await boardProject();
  const r = await tool('program_board').run({ project: name, ps: true });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text.split('\n')[0], 'Started the PS program (build/nodes/zybo_z7/ps/out/zybo_z7.elf).');
  assert.deepEqual([r.data.ok, r.data.elf, r.data.bytes], [true, 'build/nodes/zybo_z7/ps/out/zybo_z7.elf', 8]);
  await assert.rejects(tool('program_board').run({ project: name, ps: true, tool: 'openFPGALoader' }), { message: 'ps: a PS program is loaded by OpenOCD over the board\'s JTAG (no tool, position or connected)' });
  await assert.rejects(tool('program_board').run({ project: await boardProject({ compile: false }), ps: true }), { message: /compile the PS program first/ });
  const t = await tool('toolchain_info').run({});
  assert.equal(t.text.split('\n').find((l) => l.startsWith('OpenOCD')), 'OpenOCD 0.12.0 (a Zynq\'s Run PS Program): available: OpenOCD 0.12.0 found.');
  assert.deepEqual(t.data.openocd, { available: true, version: '0.12.0', reason: 'OpenOCD 0.12.0 found' });
});
