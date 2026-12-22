// Board programming through the REST API with fake programmer binaries (openFPGALoader, xc3sprog,
// djtgcfg, iMPACT, adepttool + Platform Flash PROM): JTAG scan, SRAM programming, PROM operations,
// tool resolution / board defaults, failure detection, and the toolchain detection report.
import { test, before, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { scratchEnv, makeFakes, isolatedPath, startApp, waitJob, writeConfig, makeBit, POSIX_ONLY } from './server-helpers.js';
import { ecp5Bit, gowinFs, nexusBit } from './fixtures/open-bitstreams.js';

let tmp, fakes, app, jobs, P, prog, tc, oldPath;
const FAKE_ENV = ['FAKE_PROG_FAIL', 'FAKE_IMPACT_MODE', 'FAKE_PROG_LOG', 'FAKE_ADEPT_NODONE', 'FAKE_XCF_NOVERIFY', 'FAKE_ADEPT_FAIL', 'FAKE_SOJ_MISSING', 'XILINX'];

before(async () => {
  tmp = await scratchEnv('silinx-prog-test-');
  fakes = await makeFakes(tmp);
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(fakes.prog);
  delete process.env.XILINX;
  await writeConfig({ paths: { adepttool: fakes.adept } });
  jobs = await import('../server/jobs.js');
  P = await import('../server/projects.js');
  prog = await import('../server/programmer.js');
  tc = await import('../server/toolchain.js');
  app = await startApp();
  // a project with a bitstream for the Basys2 (xc3s250e-cp132)
  await P.createProject({ name: 'Prog', board: 'basys2' });
  await P.updateProject('Prog', pj => { pj.top = 'top'; });
  await fs.mkdir(path.join(P.projectDir('Prog'), 'build'), { recursive: true });
  await fs.writeFile(path.join(P.projectDir('Prog'), 'build', 'top.bit'), makeBit());
  await fs.writeFile(path.join(P.projectDir('Prog'), 'build', 'top_prom.bit'), makeBit());
});
afterEach(async () => {
  for (const k of FAKE_ENV) delete process.env[k];
  process.env.PATH = isolatedPath(fakes.prog);
  await writeConfig({ paths: { adepttool: fakes.adept } });
});
after(async () => {
  await app.close();
  process.env.PATH = oldPath;
  await fs.rm(tmp, { recursive: true, force: true });
});

async function run(url, body) {
  const r = await app.call('POST', url, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return waitJob(jobs, r.body.job);
}
const bitPath = name => path.join(P.projectDir('Prog'), 'build', name);

// ------------------------------------------------------------------------------------------------
// JTAG scan
// ------------------------------------------------------------------------------------------------

test('scan: every tool runs and its chain listing is parsed', { skip: POSIX_ONLY }, async () => {
  let j = await run('/jtag/scan', { tool: 'openFPGALoader', cable: 'digilent_hs2' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.devices, [{ idcode: '0x41c22093', name: 'xc3s500e' }]);
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-c', 'digilent_hs2', '--detect'], code: 0 }]);
  assert.equal(j.meta.board, null);

  j = await run('/jtag/scan', { tool: 'xc3sprog', cable: 'xpc' });
  assert.deepEqual(j.result.devices, [{ position: 0, idcode: '0x41c22093', name: 'XC3S500E' }, { position: 1, idcode: '0xf5046093', name: 'XCF04S' }]);

  j = await run('/jtag/scan', { board: 'nexys2' });   // board default: djtgcfg enum + init -d Nexys2
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(j.result.options.tool, 'djtgcfg');
  assert.deepEqual(j.result.devices, [{ adeptDevice: 'Nexys2' }, { position: 0, name: 'XC3S500E' }, { position: 1, name: 'XCF04S' }]);
  assert.ok(j.lines.some(l => /JTAG scan with djtgcfg \(device Nexys2\)/.test(l)));

  j = await run('/jtag/scan', { tool: 'impact', board: 's3e-starter' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.devices, [{ name: 'xc3s500e' }, { position: 1, name: 'Xilinx xc3s500e', version: 1 }]);
  assert.ok(j.lines.includes('iMPACT batch script:'));
  assert.ok(j.lines.includes('  setCable -port auto'));

  j = await run('/jtag/scan', { tool: 'adepttool', board: 'basys2' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.devices, [{ position: 0, idcode: '0x11c1a093', name: 'XC3S250E' }, { position: 1, idcode: '0xf5045093', name: 'XCF02S' }]);
  assert.ok(j.lines.some(l => /^NOTE: Open-source driver/.test(l)));
});

test('scan: failures (exit code, missing tool, bad options, unknown board)', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_FAIL = 'xc3sprog';
  let j = await run('/jtag/scan', { tool: 'xc3sprog', cable: 'xpc' });
  assert.equal(j.status, 'error');
  assert.equal(j.error, 'xc3sprog exited with code 1');
  assert.deepEqual(j.result.commands.map(c => c.code), [1]);
  delete process.env.FAKE_PROG_FAIL;

  j = await run('/jtag/scan', { tool: 'xc3sprog' });
  assert.match(j.error, /xc3sprog needs a cable/);
  j = await run('/jtag/scan', { tool: 'teleport' });
  assert.match(j.error, /unknown programming tool 'teleport'/);
  j = await run('/program', { project: 'Prog', tool: 'openFPGALoader', position: 99 });
  assert.match(j.error, /invalid chain position '99'/);

  await writeConfig({ paths: { openFPGALoader: path.join(tmp, 'nope', 'openFPGALoader'), adepttool: path.join(tmp, 'no-adepttool') } });
  j = await run('/jtag/scan', { tool: 'openFPGALoader' });
  assert.match(j.error, /openFPGALoader not found on PATH \(configured path .* is not executable\)/);
  j = await run('/jtag/scan', { tool: 'adepttool' });
  assert.match(j.error, /adepttool is not installed/);
  process.env.PATH = isolatedPath();
  j = await run('/jtag/scan', { tool: 'xc3sprog', cable: 'xpc' });
  assert.match(j.error, /^xc3sprog not found on PATH\. Install it/);

  const r = await app.call('POST', '/jtag/scan', { board: 'atari2600' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /unknown board 'atari2600'/);
});

// ------------------------------------------------------------------------------------------------
// SRAM programming
// ------------------------------------------------------------------------------------------------

test('program: board default tool, bit header checks, explicit tools and positions', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog.log');
  let j = await run('/program', { project: 'Prog' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(j.result.options.tool, 'djtgcfg');
  assert.equal(j.result.bitfile, bitPath('top.bit'));
  assert.deepEqual(j.result.warnings, []);
  assert.deepEqual(j.result.commands, [{ cmd: 'djtgcfg', args: ['prog', '-d', 'Basys2', '-i', '0', '-f', bitPath('top.bit')], code: 0 }]);
  assert.ok(j.lines.some(l => /device family: Spartan-3E/.test(l)));
  assert.ok(j.lines.includes('Programming finished.'));
  assert.deepEqual(j.meta, { project: 'Prog', bitfile: bitPath('top.bit'), board: 'basys2' });

  // the project's device differs from the bitstream part: refused, nothing run (#3040, as the browser's programming);
  // the request's force: true programs it, warned
  await P.updateProject('Prog', pj => { pj.device = { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' }; });
  const mismatch = "bitstream was built for '3s250ecp132' but the target device is 'xc3s100e-cp132'";
  j = await run('/program', { project: 'Prog', tool: 'openFPGALoader', cable: 'digilent_hs2', position: 1 });
  assert.equal(j.status, 'error');
  assert.equal(j.error, `${mismatch}: not programmed`);
  assert.ok(!j.lines.some(l => /^Programming \(SRAM/.test(l)), j.lines.join('\n'));
  for (const force of [false, 'true', 1]) assert.equal((await run('/program', { project: 'Prog', force })).error, `${mismatch}: not programmed`, String(force));
  j = await run('/program', { project: 'Prog', tool: 'openFPGALoader', cable: 'digilent_hs2', position: 1, force: true });
  assert.equal(j.status, 'ok');
  assert.deepEqual(j.result.warnings, [mismatch]);
  assert.ok(j.lines.includes(`WARNING: ${mismatch}`));
  assert.deepEqual(j.result.commands[0].args, ['-c', 'digilent_hs2', '--index-chain', '0', bitPath('top.bit')]);   // (position 1, #4940)
  assert.ok(j.lines.some(l => /defaults for this board are not verified/.test(l)));
  // the request's expected device is not taken: the project's says (#3040)
  j = await run('/program', { project: 'Prog', tool: 'xc3sprog', cable: 'jtaghs1', expectDevice: { part: 'xc3s250e', package: 'cp132' } });
  assert.equal(j.error, `${mismatch}: not programmed`);
  await P.updateProject('Prog', pj => { pj.device = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }; });
  j = await run('/program', { project: 'Prog', tool: 'xc3sprog', cable: 'jtaghs1', expectDevice: { part: 'xc3s100e', package: 'cp132' } });
  assert.equal(j.status, 'ok');
  assert.deepEqual(j.result.warnings, []);

  // relative bitfile inside the project; unrecognised part in the header (not the project's: refused unless forced)
  await fs.writeFile(bitPath('odd.bit'), makeBit({ part: 'weird123' }));
  j = await run('/program', { project: 'Prog', bitfile: 'build/odd.bit', tool: 'xc3sprog', cable: 'xpc' });
  assert.equal(j.error, "bitstream was built for 'weird123' but the target device is 'xc3s250e-cp132': not programmed");
  j = await run('/program', { project: 'Prog', bitfile: 'build/odd.bit', tool: 'xc3sprog', cable: 'xpc', force: true });
  assert.equal(j.status, 'ok');
  assert.deepEqual(j.result.warnings, ["bitstream was built for 'weird123' but the target device is 'xc3s250e-cp132'", "unrecognised part 'weird123' in the bitstream header"]);
  // absolute bitfile without a project, board from the request: the board's device, refused unless forced
  j = await run('/program', { bitfile: bitPath('top.bit'), board: 'nexys2', device: 'Nexys2b' });
  assert.equal(j.error, "bitstream was built for '3s250ecp132' but the target device is 'xc3s500e-fg320': not programmed");
  j = await run('/program', { bitfile: bitPath('top.bit'), board: 'nexys2', device: 'Nexys2b', force: true });
  assert.equal(j.result.options.tool, 'djtgcfg');
  assert.deepEqual(j.result.commands[0].args.slice(0, 3), ['prog', '-d', 'Nexys2b']);
  assert.deepEqual(j.result.warnings, ["bitstream was built for '3s250ecp132' but the target device is 'xc3s500e-fg320'"]);
  // absolute bitfile with a project
  j = await run('/program', { project: 'Prog', bitfile: bitPath('top.bit'), tool: 'djtgcfg', device: 'Basys2' });
  assert.equal(j.status, 'ok');
  const log = await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8');
  assert.match(log, /^djtgcfg prog -d Basys2 -i 0 -f .*top\.bit$/m);
});

// #2298: the iCE40's .bin, written into the iCEBreaker's SPI flash by openFPGALoader (its board ice40_generic: the
// on-board FT2232H), no JTAG chain; its file's size in bitinfo (its path the project's, #4753); the errors
// (#4683) a Zynq-7000 board's chain: TDI, the ARM DAP, the PL: openFPGALoader -b <board> picks the PL itself (its index 0 the
// DAP), no --index-chain, the interface's position (the PL's, 2) or none; the Z7-10's .bit on the Z7-20 refused as any part
test('#4683 program: a Zybo Z7 project\'s .bit with openFPGALoader -b zybo_z7_20, no --index-chain (the chain\'s ARM DAP skipped)', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-zynq.log');
  await P.createProject({ name: 'Zy', board: 'zybo-z7' });
  await P.updateProject('Zy', pj => { pj.top = 'top'; pj.device = { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' }; });
  const bit = path.join(P.projectDir('Zy'), 'build', 'top.bit');
  await fs.mkdir(path.dirname(bit), { recursive: true });
  await fs.writeFile(bit, makeBit({ part: '7z020clg400' }));
  for (const position of [undefined, 2]) {
    const j = await run('/program', { project: 'Zy', ...(position ? { position } : {}) });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual([j.result.options.tool, j.result.warnings], ['openFPGALoader', []]);
    assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'zybo_z7_20', bit], code: 0 }], String(position));
    assert.ok(j.lines.some(l => /device family: Zynq-7000/.test(l)), j.lines.join('\n'));
    assert.ok(j.lines.includes("Programming (SRAM, volatile) with openFPGALoader position=the chain's FPGA"), j.lines.join('\n'));
    assert.ok(!j.lines.some(l => /^WARNING/.test(l)), j.lines.join('\n'));
  }
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b zybo_z7_20 .*top\.bit$/m);
  // (the Arty Z7's alike: openFPGALoader -b arty_z7_20)
  await P.createProject({ name: 'Az', board: 'arty-z7' });
  await P.updateProject('Az', pj => { pj.top = 'top'; pj.device = { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' }; });
  const abit = path.join(P.projectDir('Az'), 'build', 'top.bit');
  await fs.mkdir(path.dirname(abit), { recursive: true });
  await fs.writeFile(abit, makeBit({ part: '7z020clg400' }));
  const a = await run('/program', { project: 'Az', position: 2 });
  assert.deepEqual([a.status, a.result.commands], ['ok', [{ cmd: 'openFPGALoader', args: ['-b', 'arty_z7_20', abit], code: 0 }]]);
  // (the Z7-10's .bit on the Z7-20: refused, nothing run)
  await fs.writeFile(bit, makeBit({ part: '7z010clg400' }));
  const j = await run('/program', { project: 'Zy' });
  assert.equal(j.status, 'error');
  assert.match(j.error, /bitstream was built for '7z010clg400' but the target device is 'xc7z020-clg400': not programmed/);
});

test('program: an iCE40 project\'s .bin into the iCEBreaker\'s flash with openFPGALoader -b ice40_generic', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-ice40.log');
  await P.createProject({ name: 'Ice', board: 'icebreaker', device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' } });
  await P.updateProject('Ice', pj => { pj.top = 'top'; });
  const bin = path.join(P.projectDir('Ice'), 'build', 'top.bin');
  await fs.mkdir(path.dirname(bin), { recursive: true });
  assert.deepEqual((await app.call('GET', '/projects/Ice/bitinfo')).body, { available: false, path: 'build/top.bin', ice40: true });
  await fs.writeFile(bin, Buffer.alloc(104090, 0xff));
  assert.deepEqual((await app.call('GET', '/projects/Ice/bitinfo')).body, { available: true, path: 'build/top.bin', size: 104090, ice40: true });
  let j = await run('/program', { project: 'Ice' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.equal(j.result.options.tool, 'openFPGALoader');
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'ice40_generic', bin], code: 0 }]);
  assert.deepEqual(j.result.warnings, []);
  assert.equal(j.result.size, 104090);
  for (const l of [`Configuration file ${bin} (104090 bytes, an iCE40's .bin)`, 'Programming (SPI flash, non-volatile) with openFPGALoader board=ice40_generic',
    'NOTE: the openFPGALoader defaults for this board are not verified on real hardware.', 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b ice40_generic .*top\.bin$/m);
  // the request's expected device not taken (#3040); a .bin for a device of another family: warned; another tool, the
  // tool failing, a .bin by an absolute path: errors
  j = await run('/program', { project: 'Ice', expectDevice: { part: 'xc3s250e', package: 'cp132' } });
  assert.deepEqual(j.result.warnings, []);
  const other = jobs.createJob('program', jj => prog.programJob(jj, { board: 'icebreaker', bitfile: bin, expectDevice: { part: 'xc3s250e', package: 'cp132' } }));
  assert.deepEqual((await waitJob(jobs, other.id)).result.warnings, ["a .bin is an iCE40's configuration, but the target device is 'xc3s250e'"]);
  j = await run('/program', { project: 'Ice', tool: 'xc3sprog', cable: 'xpc' });
  assert.equal(j.status, 'error');
  assert.match(j.error, /an iCE40's \.bin is programmed with openFPGALoader, not xc3sprog/);
  process.env.FAKE_PROG_FAIL = 'openFPGALoader';
  j = await run('/program', { project: 'Ice' });
  assert.equal(j.status, 'error');
  assert.match(j.error, /openFPGALoader exited with code 1/);
  const r = await app.call('POST', '/program', { project: 'Ice', bitfile: bin });
  assert.equal(r.status, 400);
});

// #6637: the iCEstick's .bin (its HX1K's, 32220 bytes) into its SPI flash through its FT2232H, as the iCEBreaker's
test('program: an iCE40 project\'s .bin into the iCEstick\'s flash with openFPGALoader -b ice40_generic', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-icestick.log');
  await P.createProject({ name: 'Stick', board: 'icestick', device: { family: 'ice40', part: 'ice40hx1k', package: 'tq144', speed: '' } });
  await P.updateProject('Stick', pj => { pj.top = 'top'; });
  const bin = path.join(P.projectDir('Stick'), 'build', 'top.bin');
  await fs.mkdir(path.dirname(bin), { recursive: true });
  await fs.writeFile(bin, Buffer.alloc(32220, 0xff));
  assert.deepEqual((await app.call('GET', '/projects/Stick/bitinfo')).body, { available: true, path: 'build/top.bin', size: 32220, ice40: true });
  const j = await run('/program', { project: 'Stick' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual([j.result.options.tool, j.result.commands, j.result.warnings, j.result.size], ['openFPGALoader', [{ cmd: 'openFPGALoader', args: ['-b', 'ice40_generic', bin], code: 0 }], [], 32220]);
  for (const l of [`Configuration file ${bin} (32220 bytes, an iCE40's .bin)`, 'Programming (SPI flash, non-volatile) with openFPGALoader board=ice40_generic',
    'NOTE: the openFPGALoader defaults for this board are not verified on real hardware.', 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b ice40_generic .*top\.bin$/m);
});

// #6638: the UPduino v3's .bin through its FT232H: openFPGALoader's ice40_generic board (its pins: iceprog's) on the cable ft232
test('#6638 program: the UPduino v3\'s .bin into its flash with openFPGALoader -b ice40_generic -c ft232', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-upduino.log');
  delete process.env.FAKE_PROG_FAIL;
  await P.createProject({ name: 'Up', board: 'upduino', device: { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' } });
  await P.updateProject('Up', pj => { pj.top = 'top'; });
  const bin = path.join(P.projectDir('Up'), 'build', 'top.bin');
  await fs.mkdir(path.dirname(bin), { recursive: true });
  await fs.writeFile(bin, Buffer.alloc(104090, 0xff));
  const j = await run('/program', { project: 'Up' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'ice40_generic', '-c', 'ft232', bin], code: 0 }]);
  assert.deepEqual(j.result.warnings, []);
  assert.ok(j.lines.includes('Programming (SPI flash, non-volatile) with openFPGALoader board=ice40_generic cable=ft232'), j.lines.join('\n'));
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b ice40_generic -c ft232 .*top\.bin$/m);
});

// #6640: the Colorlight i5's .bit loaded into its LFE5U-25F's SRAM by openFPGALoader -b colorlight-i5 -m, over its extension
// board's DAPLink (CMSIS-DAP); its part checked as the ULX3S's
test('program: the Colorlight i5\'s .bit into its SRAM with openFPGALoader -b colorlight-i5 -m; its part checked', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-i5.log');
  await P.createProject({ name: 'I5', board: 'colorlight-i5', device: { family: 'ecp5', part: 'lfe5u-25f', package: 'cabga381', speed: '-6' } });
  await P.updateProject('I5', pj => { pj.top = 'top'; });
  const bit = path.join(P.projectDir('I5'), 'build', 'top.bit');
  await fs.mkdir(path.dirname(bit), { recursive: true });
  await fs.writeFile(bit, ecp5Bit({ part: 'LFE5U-25F-6CABGA381', idcode: 0x41111043, size: 582369 }));
  let j = await run('/program', { project: 'I5' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual([j.result.options.tool, j.result.family, j.result.target, j.result.size], ['openFPGALoader', 'ecp5', 'sram', 582369]);
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'colorlight-i5', '-m', bit], code: 0 }]);
  assert.deepEqual([j.result.warnings, j.lines.filter(l => /WARNING|ERROR/.test(l))], [[], []]);
  for (const l of [`Bitstream ${bit} (582369 bytes, an ECP5's .bit: part LFE5U-25F-6CABGA381, IDCODE 0x41111043)`,
    "NOTE: The extension board's DAPLink (JTAG): the .bit loaded into the FPGA's SRAM, until the board is powered off.",
    'NOTE: the openFPGALoader defaults for this board are not verified on real hardware.', 'Programming (SRAM, volatile) with openFPGALoader board=colorlight-i5', 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b colorlight-i5 -m .*top\.bit$/m);
  // the ULX3S's 85F's .bit: refused
  await fs.writeFile(bit, ecp5Bit({ size: 1927725 }));
  j = await run('/program', { project: 'I5' });
  assert.equal(j.status, 'error');
  assert.equal(j.error, "bitstream was built for 'LFE5U-85F-6CABGA381' but the target device is 'LFE5U-25F': not programmed");
});

// #2298: an ECP5 project's .bit (ecppack's, no Xilinx header) loaded into the ULX3S's SRAM by openFPGALoader -b ulx3s -m (its
// FT231X, never its flash); its part and IDCODE read and checked against the project's; its size in bitinfo; the errors
test('program: an ECP5 project\'s .bit into the ULX3S\'s SRAM with openFPGALoader -b ulx3s -m; its part checked', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-ecp5.log');
  await P.createProject({ name: 'Ecp', board: 'ulx3s', device: { family: 'ecp5', part: 'lfe5u-85f', package: 'cabga381', speed: '-6' } });
  await P.updateProject('Ecp', pj => { pj.top = 'top'; });
  const bit = path.join(P.projectDir('Ecp'), 'build', 'top.bit');
  await fs.mkdir(path.dirname(bit), { recursive: true });
  assert.deepEqual((await app.call('GET', '/projects/Ecp/bitinfo')).body, { available: false, path: 'build/top.bit', ecp5: true });
  assert.equal((await app.call('POST', '/program', { project: 'Ecp' })).status, 404);
  await fs.writeFile(bit, ecp5Bit({ size: 1927725 }));
  assert.deepEqual((await app.call('GET', '/projects/Ecp/bitinfo')).body, { available: true, path: 'build/top.bit', size: 1927725, ecp5: true });
  let j = await run('/program', { project: 'Ecp' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual([j.result.options.tool, j.result.family, j.result.target, j.result.size], ['openFPGALoader', 'ecp5', 'sram', 1927725]);
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'ulx3s', '-m', bit], code: 0 }]);
  assert.deepEqual(j.result.warnings, []);
  assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  for (const l of [`Bitstream ${bit} (1927725 bytes, an ECP5's .bit: part LFE5U-85F-6CABGA381, IDCODE 0x41113043)`,
    "NOTE: The on-board FT231X (JTAG): the .bit loaded into the FPGA's SRAM, until the board is powered off.",
    'NOTE: the openFPGALoader defaults for this board are not verified on real hardware.', 'Programming (SRAM, volatile) with openFPGALoader board=ulx3s', 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b ulx3s -m .*top\.bit$/m);
  // a .bit for another ECP5: refused, then forced and warned; not an ECP5 .bit (a Xilinx one): refused; another tool, the tool failing
  await fs.writeFile(bit, ecp5Bit({ part: 'LFE5U-25F-6CABGA381', idcode: 0x41111043 }));
  j = await run('/program', { project: 'Ecp' });
  assert.equal(j.status, 'error');
  assert.equal(j.error, "bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F': not programmed");
  j = await run('/program', { project: 'Ecp', force: true });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.warnings, ["bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F'"]);
  assert.deepEqual(j.lines.filter(l => /WARNING/.test(l)), ["WARNING: bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F'"]);
  await fs.writeFile(bit, makeBit());
  j = await run('/program', { project: 'Ecp' });
  assert.equal(j.status, 'error');
  assert.equal(j.error, `${bit}: not an ECP5 bitstream (no Lattice preamble FF FF BD B3)`);
  await fs.writeFile(bit, ecp5Bit());
  j = await run('/program', { project: 'Ecp', tool: 'xc3sprog', cable: 'xpc' });
  assert.equal(j.error, "an ECP5's .bit is programmed with openFPGALoader, not xc3sprog");
  process.env.FAKE_PROG_FAIL = 'openFPGALoader';
  j = await run('/program', { project: 'Ecp' });
  assert.equal(j.error, 'openFPGALoader exited with code 1');
});

// #6639: the OrangeCrab's .bit written into its SPI flash by its DFU bootloader, openFPGALoader -b orangecrab (no -m: DFU has no
// SRAM load); its part checked as the ULX3S's
test('program: an ECP5 project\'s .bit into the OrangeCrab\'s flash with openFPGALoader -b orangecrab (DFU); its part checked', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-crab.log');
  await P.createProject({ name: 'Crab', board: 'orangecrab', device: { family: 'ecp5', part: 'lfe5u-25f', package: 'csfbga285', speed: '-8' } });
  await P.updateProject('Crab', pj => { pj.top = 'top'; });
  const bit = path.join(P.projectDir('Crab'), 'build', 'top.bit');
  await fs.mkdir(path.dirname(bit), { recursive: true });
  await fs.writeFile(bit, ecp5Bit({ part: 'LFE5U-25F-8CSFBGA285', idcode: 0x41111043, size: 582370 }));
  let j = await run('/program', { project: 'Crab' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual([j.result.options.tool, j.result.family, j.result.target, j.result.size], ['openFPGALoader', 'ecp5', 'flash', 582370]);
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'orangecrab', bit], code: 0 }]);
  assert.deepEqual(j.result.warnings, []);
  assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  for (const l of [`Bitstream ${bit} (582370 bytes, an ECP5's .bit: part LFE5U-25F-8CSFBGA285, IDCODE 0x41111043)`,
    'NOTE: Its USB, the DFU bootloader (hold the button while plugging the board in): the .bit written into the SPI flash.',
    'NOTE: the openFPGALoader defaults for this board are not verified on real hardware.', 'Programming (SPI flash, non-volatile) with openFPGALoader board=orangecrab', 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b orangecrab .*top\.bit$/m);
  // the 85F's .bit: refused
  await fs.writeFile(bit, ecp5Bit());
  j = await run('/program', { project: 'Crab' });
  assert.equal(j.status, 'error');
  assert.equal(j.error, "bitstream was built for 'LFE5U-85F-6CABGA381' but the target device is 'LFE5U-25F': not programmed");
});

// #6200: a MachXO3 project's .bit (ecppack's) loaded into the MachXO3LF Starter Kit's SRAM by openFPGALoader -b machXO3SK -m (its
// FT2232H), a MachXO2's into the STEP-MXO2's by -b step-mxo2_v1.1 (the STEP-FT232H module); the part checked; bitinfo's family flag
test('#6200 program: a MachXO3\'s .bit into the MachXO3LF Starter Kit\'s SRAM, a MachXO2\'s into the STEP-MXO2\'s, with openFPGALoader -m; the part checked', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-machxo.log');
  for (const [name, board, device, fpgaBoard, part, idcode, family, what, note] of [
    ['Mx3', 'machxo3-sk', { family: 'machxo3', part: 'lcmxo3lf-6900c', package: 'bg256', speed: '-5' }, 'machXO3SK', 'LCMXO3LF-6900C-5BG256C', 0x612bd043, 'machxo3', "a MachXO3's .bit",
      "NOTE: The on-board FT2232H (JTAG): the .bit loaded into the FPGA's SRAM, until the board is powered off."],
    ['Mx2', 'step-mxo2', { family: 'machxo2', part: 'lcmxo2-1200hc', package: 'mg132', speed: '-4' }, 'step-mxo2_v1.1', 'LCMXO2-1200HC-4MG132C', 0x012ba043, 'machxo2', "a MachXO2's .bit",
      "NOTE: The STEP-FT232H module on the JTAG header P3 (the board's micro USB powers it alone): the .bit loaded into the FPGA's SRAM, until the board is powered off."]]) {
    await P.createProject({ name, board, device });
    await P.updateProject(name, pj => { pj.top = 'top'; });
    const bit = path.join(P.projectDir(name), 'build', 'top.bit');
    await fs.mkdir(path.dirname(bit), { recursive: true });
    assert.deepEqual((await app.call('GET', `/projects/${name}/bitinfo`)).body, { available: false, path: 'build/top.bit', [family]: true });
    await fs.writeFile(bit, ecp5Bit({ part, idcode, size: 5000 }));
    const j = await run('/program', { project: name });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual([j.result.options.tool, j.result.family, j.result.target, j.result.size], ['openFPGALoader', family, 'sram', 5000]);
    assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', fpgaBoard, '-m', bit], code: 0 }]);
    assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
    for (const l of [`Bitstream ${bit} (5000 bytes, ${what}: part ${part}, IDCODE 0x${idcode.toString(16).padStart(8, '0')})`, note,
      `Programming (SRAM, volatile) with openFPGALoader board=${fpgaBoard}`, 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  }
  // another kit's part: refused; a MachXO2's .bit on the MachXO3 project: refused by its part
  await fs.writeFile(path.join(P.projectDir('Mx3'), 'build', 'top.bit'), ecp5Bit({ part: 'LCMXO3L-6900C-5BG256C', idcode: 0x412bd043 }));
  let j = await run('/program', { project: 'Mx3' });
  assert.equal(j.error, "bitstream was built for 'LCMXO3L-6900C-5BG256C' but the target device is 'LCMXO3LF-6900C': not programmed");
  await fs.writeFile(path.join(P.projectDir('Mx3'), 'build', 'top.bit'), ecp5Bit({ part: 'LCMXO3LF-6900C-5BG256C', idcode: 0x412bd043 }));
  j = await run('/program', { project: 'Mx3' });
  assert.equal(j.error, "bitstream is for the IDCODE 0x412bd043 but the target device 'LCMXO3LF-6900C' is 0x612bd043: not programmed");
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b step-mxo2_v1\.1 -m .*top\.bit$/m);
});

// #9212: a CrossLink-NX's and a Certus-NX's .bit (prjoxide's) loaded into their boards' SRAM by openFPGALoader -b … -m; a file cut
// short or damaged, another device's, and two boards of their USB kind connected: refused, openFPGALoader never run; its failure said
test('#9212 program: a Nexus board\'s .bit into its SRAM with openFPGALoader -m; damaged, another device\'s, two boards connected: refused, nothing run', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-nexus.log');
  const progLog = () => fs.readFile(process.env.FAKE_PROG_LOG, 'utf8').catch(() => '');
  const list = path.join(tmp, 'usb-list'), usb = async devices => {
    await fs.writeFile(list, `#!/bin/sh\ncat <<'EOF'\n${JSON.stringify(devices)}\nEOF\n`, { mode: 0o755 });
    await writeConfig({ paths: { adepttool: fakes.adept, 'usb-devices': list } });
  };
  const ftdi = serial => ({ vendor: '0403', product: '6010', serial, name: 'Lattice FTDI' });
  const said = j => j.lines.filter(l => /^(NOTE|WARNING|ERROR)/.test(l));
  for (const [name, board, device, fpgaBoard, idcode, other, family, what, part, bad] of [
    ['Nx', 'crosslink-nx-evn', { family: 'crosslinknx', part: 'lifcl-40', package: 'bg400', speed: '-9' }, 'crosslinknx_evn', 0x110f1043, 0x010f1043, 'crosslinknx', "a CrossLink-NX's .bit", 'LIFCL-40', '0x010f1043'],
    ['Cnx', 'certus-nx-versa', { family: 'certusnx', part: 'lfd2nx-40', package: 'bg256', speed: '-8' }, 'certusnx_versa_evn', 0x310f1043, 0x110f1043, 'certusnx', "a Certus-NX's .bit", 'LFD2NX-40', '0x110f1043']]) {
    await fs.rm(process.env.FAKE_PROG_LOG, { force: true });
    await P.createProject({ name, board, device });
    await P.updateProject(name, pj => { pj.top = 'top'; });
    const bit = path.join(P.projectDir(name), 'build', 'top.bit'), good = nexusBit({ idcode });
    await fs.mkdir(path.dirname(bit), { recursive: true });
    await fs.writeFile(bit, good);
    // two boards of its USB kind: any could be written; refused
    await usb([ftdi('A1'), { vendor: '1443', product: '0007', serial: 'D1', name: 'Digilent' }, ftdi('A2')]);
    let j = await run('/program', { project: name });
    assert.deepEqual([j.status, j.error], ['error', "2 devices of the board's USB kind are connected (USB 0403:6010, serial A1 (Lattice FTDI); USB 0403:6010, serial A2 (Lattice FTDI)) and openFPGALoader would program the first one it finds: connect only the board to program"]);
    // one, its file cut short, damaged (forced too), another device's
    await usb([ftdi('A1')]);
    await fs.writeFile(bit, good.subarray(0, 400));
    j = await run('/program', { project: name });
    assert.equal(j.error, `${bit}: the bitstream is cut short (400 bytes): generate it again`);
    const damaged = Buffer.from(good);
    damaged[200] ^= 1;
    await fs.writeFile(bit, damaged);
    for (const force of [false, true]) {
      j = await run('/program', { project: name, force });
      assert.match(j.error, /: the bitstream is damaged \(the CRC of frame 1 at byte \d+\): generate it again$/);
    }
    await fs.writeFile(bit, nexusBit({ idcode: other }));
    j = await run('/program', { project: name });
    assert.equal(j.error, `bitstream is for the IDCODE ${bad} but the target device '${part}' is 0x${idcode.toString(16)}: not programmed`);
    assert.equal(await progLog(), '', 'openFPGALoader never run');
    // the good one: the exact command, its lines
    await fs.writeFile(bit, good);
    j = await run('/program', { project: name });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    assert.deepEqual([j.result.options.tool, j.result.family, j.result.target, j.result.size, j.result.warnings], ['openFPGALoader', family, 'sram', good.length, []]);
    assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', fpgaBoard, '-m', bit], code: 0 }]);
    assert.deepEqual(said(j), ["NOTE: The on-board FT2232H (JTAG): the .bit loaded into the FPGA's SRAM, until the board is powered off.",
      'NOTE: the openFPGALoader defaults for this board are not verified on real hardware.']);
    for (const l of [`Bitstream ${bit} (${good.length} bytes, ${what}, IDCODE 0x${idcode.toString(16)})`, `Programming (SRAM, volatile) with openFPGALoader board=${fpgaBoard}`, 'Programming finished.']) assert.ok(j.lines.includes(l), l);
    assert.equal(await progLog(), `openFPGALoader -b ${fpgaBoard} -m ${bit}\n`);
    // no board: openFPGALoader's own failure, said
    await usb([]);
    process.env.FAKE_PROG_FAIL = 'openFPGALoader';
    j = await run('/program', { project: name });
    delete process.env.FAKE_PROG_FAIL;
    assert.equal(j.status, 'error');
    assert.equal(j.error, 'openFPGALoader exited with code 1');
    assert.ok(j.lines.includes('fake openFPGALoader: no cable found'));
    assert.ok(!j.lines.includes('Programming finished.'));
  }
});

// #2298: a Gowin project's .fs (gowin_pack's text) loaded into the Tang Nano 9K's SRAM by openFPGALoader -b tangnano9k -m (its
// BL702); its IDCODE checked; the errors
test('program: a Gowin project\'s .fs into the Tang Nano 9K\'s SRAM with openFPGALoader -b tangnano9k -m; its IDCODE checked', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-gowin.log');
  await P.createProject({ name: 'Gw', board: 'tangnano9k', device: { family: 'gowin', part: 'gw1nr-9c', package: 'qn88', speed: '-6' } });
  await P.updateProject('Gw', pj => { pj.top = 'top'; });
  const fsFile = path.join(P.projectDir('Gw'), 'build', 'top.fs');
  assert.deepEqual((await app.call('GET', '/projects/Gw/bitinfo')).body, { available: false, path: 'build/top.fs', gowin: true });
  await fs.mkdir(path.dirname(fsFile), { recursive: true });
  const text = gowinFs();
  await fs.writeFile(fsFile, text);
  assert.deepEqual((await app.call('GET', '/projects/Gw/bitinfo')).body, { available: true, path: 'build/top.fs', size: text.length, gowin: true });
  let j = await run('/program', { project: 'Gw' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual([j.result.family, j.result.target, j.result.warnings], ['gowin', 'sram', []]);
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'tangnano9k', '-m', fsFile], code: 0 }]);
  assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  for (const l of [`Bitstream ${fsFile} (${text.length} bytes, a Gowin's .fs, IDCODE 0x1100481b)`, 'Programming (SRAM, volatile) with openFPGALoader board=tangnano9k',
    "NOTE: The on-board BL702 (JTAG): the .fs loaded into the FPGA's SRAM, until the board is powered off.", 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -b tangnano9k -m .*top\.fs$/m);
  // another device's IDCODE: refused; not a .fs: refused; a .fs for a Spartan-3E's board: warned
  await fs.writeFile(fsFile, gowinFs({ idcode: 0x0900281b }));
  j = await run('/program', { project: 'Gw' });
  assert.equal(j.error, "bitstream is for the IDCODE 0x0900281b but the target device 'GW1NR-9C' is 0x1100481b: not programmed");
  await fs.writeFile(fsFile, 'hello\n');
  j = await run('/program', { project: 'Gw' });
  assert.equal(j.error, `${fsFile}: not a Gowin .fs (line 1: not 8-bit groups of 0s and 1s)`);
  await fs.writeFile(fsFile, text);
  const other = jobs.createJob('program', jj => prog.programJob(jj, { board: 'tangnano9k', bitfile: fsFile, expectDevice: { part: 'xc3s250e', package: 'cp132' } }));
  assert.deepEqual((await waitJob(jobs, other.id)).result.warnings, ["a .fs is a Gowin's configuration, but the target device is 'xc3s250e'"]);
  // (a .fs by an absolute path: only a project's)
  assert.equal((await app.call('POST', '/program', { bitfile: fsFile })).status, 400);
  assert.equal((await app.call('POST', '/program', { project: 'Gw', bitfile: 'src/top.v' })).body.error, "only .bit files, or a project's .bin (the iCE40), .fs (the Gowin) or .svf or .rbf (an Intel FPGA), can be programmed");
});

// #6642: the Tang Primer 20K's .fs (its GW2A-18C's) by openFPGALoader -b tangprimer20k -m (the Dock's BL702); its IDCODE checked
test('program: the Tang Primer 20K\'s .fs into its SRAM with openFPGALoader -b tangprimer20k -m; the GW1N\'s IDCODE refused', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-primer20k.log');
  await P.createProject({ name: 'Tp20', board: 'tangprimer20k', device: { family: 'gowin', part: 'gw2a-18c', package: 'pg256', speed: '-8' } });
  await P.updateProject('Tp20', pj => { pj.top = 'top'; });
  const fsFile = path.join(P.projectDir('Tp20'), 'build', 'top.fs');
  await fs.mkdir(path.dirname(fsFile), { recursive: true });
  const text = gowinFs({ idcode: 0x0000081b });
  await fs.writeFile(fsFile, text);
  let j = await run('/program', { project: 'Tp20' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'tangprimer20k', '-m', fsFile], code: 0 }]);
  assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  for (const l of [`Bitstream ${fsFile} (${text.length} bytes, a Gowin's .fs, IDCODE 0x0000081b)`, 'Programming (SRAM, volatile) with openFPGALoader board=tangprimer20k',
    "NOTE: The Dock's BL702 (JTAG): the .fs loaded into the FPGA's SRAM, until the board is powered off.", 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  await fs.writeFile(fsFile, gowinFs());
  j = await run('/program', { project: 'Tp20' });
  assert.equal(j.error, "bitstream is for the IDCODE 0x1100481b but the target device 'GW2A-18C' is 0x0000081b: not programmed");
});

// #6642: the Tang Primer 25K's .fs (its GW5A-25A's) by openFPGALoader -b tangprimer25k -m (the Dock's BL616); its IDCODE checked
test('program: the Tang Primer 25K\'s .fs into its SRAM with openFPGALoader -b tangprimer25k -m; the GW2A\'s IDCODE refused', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-primer25k.log');
  await P.createProject({ name: 'Tp25', board: 'tangprimer25k', device: { family: 'gowin', part: 'gw5a-25a', package: 'mg121', speed: '-1' } });
  await P.updateProject('Tp25', pj => { pj.top = 'top'; });
  const fsFile = path.join(P.projectDir('Tp25'), 'build', 'top.fs');
  await fs.mkdir(path.dirname(fsFile), { recursive: true });
  const text = gowinFs({ idcode: 0x0001281b });
  await fs.writeFile(fsFile, text);
  let j = await run('/program', { project: 'Tp25' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'tangprimer25k', '-m', fsFile], code: 0 }]);
  assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  for (const l of [`Bitstream ${fsFile} (${text.length} bytes, a Gowin's .fs, IDCODE 0x0001281b)`, 'Programming (SRAM, volatile) with openFPGALoader board=tangprimer25k',
    "NOTE: The Dock's BL616 (JTAG): openFPGALoader -b tangprimer25k <top>.fs loads the .fs into the FPGA's SRAM, until the board is powered off.", 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  await fs.writeFile(fsFile, gowinFs({ idcode: 0x0000081b }));
  j = await run('/program', { project: 'Tp25' });
  assert.equal(j.error, "bitstream is for the IDCODE 0x0000081b but the target device 'GW5A-25A' is 0x0001281b: not programmed");
});

// #6961: the Tang Nano 4K's .fs (its GW1NSR-4C's) by openFPGALoader -b tangnano4k -m (the board's BL702); its IDCODE checked
test('program: the Tang Nano 4K\'s .fs into its SRAM with openFPGALoader -b tangnano4k -m; the GW1NR-9C\'s IDCODE refused', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-nano4k.log');
  await P.createProject({ name: 'Tn4', board: 'tangnano4k', device: { family: 'gowin', part: 'gw1nsr-4c', package: 'qn48', speed: '-6' } });
  await P.updateProject('Tn4', pj => { pj.top = 'top'; });
  const fsFile = path.join(P.projectDir('Tn4'), 'build', 'top.fs');
  await fs.mkdir(path.dirname(fsFile), { recursive: true });
  const text = gowinFs({ idcode: 0x0100981b });
  await fs.writeFile(fsFile, text);
  let j = await run('/program', { project: 'Tn4' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'tangnano4k', '-m', fsFile], code: 0 }]);
  assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  for (const l of [`Bitstream ${fsFile} (${text.length} bytes, a Gowin's .fs, IDCODE 0x0100981b)`, 'Programming (SRAM, volatile) with openFPGALoader board=tangnano4k',
    "NOTE: The on-board BL702 (JTAG): openFPGALoader -b tangnano4k <top>.fs loads the .fs into the FPGA's SRAM, until the board is powered off.", 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  await fs.writeFile(fsFile, gowinFs({ idcode: 0x1100481b }));
  j = await run('/program', { project: 'Tn4' });
  assert.equal(j.error, "bitstream is for the IDCODE 0x1100481b but the target device 'GW1NSR-4C' is 0x0100981b: not programmed");
});

// #6984: the Tang Nano 1K's .fs (its GW1NZ-1's) by openFPGALoader -b tangnano1k -m (the board's BL702); its IDCODE checked
test('program: the Tang Nano 1K\'s .fs into its SRAM with openFPGALoader -b tangnano1k -m; the GW1NR-9C\'s IDCODE refused', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog-nano1k.log');
  await P.createProject({ name: 'Tn1', board: 'tangnano1k', device: { family: 'gowin', part: 'gw1nz-1', package: 'qn48', speed: '-6' } });
  await P.updateProject('Tn1', pj => { pj.top = 'top'; });
  const fsFile = path.join(P.projectDir('Tn1'), 'build', 'top.fs');
  await fs.mkdir(path.dirname(fsFile), { recursive: true });
  const text = gowinFs({ idcode: 0x0100681b });
  await fs.writeFile(fsFile, text);
  let j = await run('/program', { project: 'Tn1' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'tangnano1k', '-m', fsFile], code: 0 }]);
  assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), []);
  for (const l of [`Bitstream ${fsFile} (${text.length} bytes, a Gowin's .fs, IDCODE 0x0100681b)`, 'Programming (SRAM, volatile) with openFPGALoader board=tangnano1k',
    "NOTE: The on-board BL702 (JTAG): openFPGALoader -b tangnano1k <top>.fs loads the .fs into the FPGA's SRAM, until the board is powered off.", 'Programming finished.']) assert.ok(j.lines.includes(l), l);
  await fs.writeFile(fsFile, gowinFs({ idcode: 0x1100481b }));
  j = await run('/program', { project: 'Tn1' });
  assert.equal(j.error, "bitstream is for the IDCODE 0x1100481b but the target device 'GW1NZ-1' is 0x0100681b: not programmed");
});

// #4940: the request's position is iMPACT's (1-based, the Program view's "position N", program_board's), the tool's
// own counted from 0 but iMPACT's: each tool's command line for positions 1 to 3 (the Basys 3's one FPGA, the Nexys2's
// FPGA and PROM, the Nexys2-500's FPGA, PROM and CPLD); the board's defaults already the tool's; 0 and 33 refused
test('#4940 toolPosition and the command lines: iMPACT\'s position 1, 2, 3 as each tool counts', () => {
  assert.deepEqual([1, 2, 3, '2'].map(p => prog.toolPosition('openFPGALoader', p)), [0, 1, 2, 1]);
  for (const tool of ['xc3sprog', 'djtgcfg']) assert.deepEqual([1, 2, 3].map(p => prog.toolPosition(tool, p)), [0, 1, 2], tool);
  assert.deepEqual([1, 2, 3].map(p => prog.toolPosition('impact', p)), [1, 2, 3]);
  for (const p of [undefined, null, '']) assert.equal(prog.toolPosition('djtgcfg', p), null);
  for (const p of [0, -1, 33, 'x']) assert.throws(() => prog.toolPosition('djtgcfg', p), e => e.status === 400 && e.message === `invalid chain position '${p}'`, String(p));
  const cmd = (tool, board, position) => {
    const o = prog.resolveOptions({ tool, ...(position !== undefined && { position }) }, {}, board);
    const c = prog.buildCommands('program', { ...o, bitfile: '/p/top.bit' })[0];
    return c.impactScript ? c.impactScript.split('\n').filter(l => / -p /.test(l)) : c.args;
  };
  // the Basys 3's one FPGA (openFPGALoader -b basys3): position 1, index 0, as with none given
  assert.deepEqual(cmd('openFPGALoader', 'basys3', 1), ['-b', 'basys3', '--index-chain', '0', '/p/top.bit']);
  assert.deepEqual(cmd('openFPGALoader', 'basys3'), ['-b', 'basys3', '--index-chain', '0', '/p/top.bit']);
  // (#6635: the Arty A7's one FPGA, its on-board FT2232H as the Basys 3's: openFPGALoader -b arty_a7_35t)
  assert.deepEqual(cmd('openFPGALoader', 'arty-a7'), ['-b', 'arty_a7_35t', '--index-chain', '0', '/p/top.bit']);
  // the Nexys2's FPGA, its PROM, its CPLD (the Nexys2-500's chain): positions 1, 2, 3
  for (const [pos, i] of [[1, '0'], [2, '1'], [3, '2']]) {
    assert.deepEqual(cmd('djtgcfg', 'nexys2', pos), ['prog', '-d', 'Nexys2', '-i', i, '-f', '/p/top.bit'], `djtgcfg ${pos}`);
    assert.deepEqual(cmd('xc3sprog', 'nexys2', pos), ['-c', 'jtaghs1', '-v', '-p', i, '/p/top.bit'], `xc3sprog ${pos}`);
    assert.deepEqual(cmd('openFPGALoader', 'nexys2', pos), ['-c', 'digilent_hs2', '--index-chain', i, '/p/top.bit'], `openFPGALoader ${pos}`);
    assert.deepEqual(cmd('impact', 'nexys2', pos), [`assignFile -p ${pos} -file "/p/top.bit"`, `Program -p ${pos}`], `impact ${pos}`);
  }
  // none given: the board's defaults, the tool's own numbering (djtgcfg's 0, iMPACT's 1)
  assert.deepEqual(cmd('djtgcfg', 'nexys2'), ['prog', '-d', 'Nexys2', '-i', '0', '-f', '/p/top.bit']);
  assert.deepEqual(cmd('impact', 'nexys2'), ['assignFile -p 1 -file "/p/top.bit"', 'Program -p 1']);
  // adepttool finds the FPGA itself: its --device is the USB board's, whatever the position
  assert.deepEqual(cmd('adepttool', 'basys2', 2), ['--device', '0', '/p/top.bit']);
});

// #2298: openFPGALoader's command lines: an open family's file, no JTAG chain position; a Xilinx .bit's, its position
test('buildCommands: openFPGALoader -m for the SRAM, nothing for the flash, --index-chain for a Xilinx .bit', () => {
  const o = { tool: 'openFPGALoader', fpgaBoard: 'ulx3s', position: 0 };
  assert.deepEqual(prog.buildCommands('program', { ...o, bitfile: '/p/top.bit', target: 'sram' })[0].args, ['-b', 'ulx3s', '-m', '/p/top.bit']);
  assert.deepEqual(prog.buildCommands('program', { ...o, fpgaBoard: 'ice40_generic', bitfile: '/p/top.bin', target: 'flash' })[0].args, ['-b', 'ice40_generic', '/p/top.bin']);
  assert.deepEqual(prog.buildCommands('program', { ...o, fpgaBoard: 'basys3', bitfile: '/p/top.bit' })[0].args, ['-b', 'basys3', '--index-chain', '0', '/p/top.bit']);
  assert.deepEqual([prog.openFamilyOf('/p/a.bin', null), prog.openFamilyOf('/p/a.fs', { part: 'xc3s250e' }), prog.openFamilyOf('/p/a.bit', { part: 'lfe5u-85f' }), prog.openFamilyOf('/p/a.bit', { part: 'xc7a35t' })],
    ['ice40', 'gowin', 'ecp5', null]);
  assert.deepEqual(['machxo2', 'machxo3'].map(f => prog.openFamilyOf('/p/a.bit', { family: f, part: f === 'machxo2' ? 'lcmxo2-1200hc' : 'lcmxo3lf-6900c' })), ['machxo2', 'machxo3']);   // (#6200)
});

test('program: iMPACT success / silent failure / error message; adepttool DONE check; tool exit code', { skip: POSIX_ONLY }, async () => {
  let j = await run('/program', { project: 'Prog', tool: 'impact' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.ok(j.lines.some(l => /assignFile -p 1 -file ".*top\.bit"/.test(l)));
  process.env.FAKE_IMPACT_MODE = 'silent';
  j = await run('/program', { project: 'Prog', tool: 'impact' });
  assert.equal(j.status, 'error');
  assert.equal(j.error, 'iMPACT did not report "Programmed successfully"');
  assert.equal(j.result.options.tool, 'impact');
  process.env.FAKE_IMPACT_MODE = 'error';
  j = await run('/program', { project: 'Prog', tool: 'impact', position: 2 });
  assert.equal(j.error, 'iMPACT reported an error');
  delete process.env.FAKE_IMPACT_MODE;

  j = await run('/program', { project: 'Prog', tool: 'adepttool' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result.commands[0].args, ['--device', '0', bitPath('top.bit')]);
  process.env.FAKE_ADEPT_NODONE = '1';
  j = await run('/program', { project: 'Prog', tool: 'adepttool', device: '1' });
  assert.equal(j.error, 'the FPGA did not assert DONE (configuration failed)');
  delete process.env.FAKE_ADEPT_NODONE;

  process.env.FAKE_PROG_FAIL = 'djtgcfg';
  j = await run('/program', { project: 'Prog' });
  assert.equal(j.error, 'djtgcfg exited with code 1');
  assert.deepEqual(j.result.commands.map(c => c.code), [1]);
});

test('program: iMPACT not on PATH is run through settings64.sh in a bash wrapper (or refused)', { skip: POSIX_ONLY }, async () => {
  // an ISE install whose settings script puts impact on PATH; impact itself is not on PATH
  // (its folder's name with spaces, quotes, `;` and `$( )`: an argument of the wrapper's file, never read as code, #8802)
  const root = path.join(tmp, `Xilinx $(touch PWNED); it's`, '14.7', 'ISE_DS');
  const impactDir = path.join(tmp, 'impact-only');
  await fs.mkdir(impactDir, { recursive: true });
  await fs.copyFile(path.join(fakes.prog, 'impact'), path.join(impactDir, 'impact'));
  await fs.chmod(path.join(impactDir, 'impact'), 0o755);
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, 'settings64.sh'), `export PATH="${impactDir}:$PATH"\n`);
  process.env.PATH = isolatedPath();
  await writeConfig({ local: { settings: path.join(root, 'settings64.sh') } });
  let j = await run('/program', { project: 'Prog', tool: 'impact' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  // a wrapper script's file of the temp folder, never bash -c (#8802): its line the program, the wrapper, the settings
  const line = j.lines.find(l => l.startsWith('$ ') && l.includes('settings64.sh'));
  assert.ok(line, j.lines.join('\n'));
  assert.match(line, /^\$ \S*bash '?\S*silinx-impact-[^ ]*impact\.sh'? '[^']*Xilinx \$\(touch PWNED\); it'\\''s\/14\.7\/ISE_DS\/settings64\.sh' /);
  assert.doesNotMatch(line, / -c /);
  assert.equal(prog.IMPACT_WRAPPER, '. "$1" >/dev/null 2>&1; shift; exec impact "$@"\n');
  assert.ok(!fss.existsSync(path.join(tmp, 'PWNED')) && !fss.existsSync('PWNED'));

  await writeConfig({ local: { settings: '' } });
  j = await run('/program', { project: 'Prog', tool: 'impact' });
  assert.match(j.error, /iMPACT not found: install ISE 14.7/);
});

test('program: request errors', async () => {
  await P.createProject({ name: 'NoTop', board: 'basys2' });
  await fs.writeFile(path.join(tmp, 'notabit.bit'), 'ssh-ed25519 AAAA… not a bitstream');
  for (const [body, status, re] of [
    [{}, 400, /give a project or a bitfile/],
    [{ bitfile: 'build/top.bit' }, 400, /must be an absolute path when no project is given/],
    [{ project: 'NoTop' }, 400, /project has no top module/],
    [{ project: 'Prog', bitfile: 'build/top.ucf' }, 400, /only \.bit files, or a project's \.bin \(the iCE40\), \.fs \(the Gowin\) or \.svf or \.rbf \(an Intel FPGA\), can be programmed/],
    [{ project: 'Prog', bitfile: 'build/none.bit' }, 404, /bitstream not found/],
    [{ project: 'Prog', bitfile: '../../escape.bit' }, 400, /path escapes project/],
    [{ project: 'Prog', board: 'nope' }, 400, /unknown board 'nope'/],
    [{ project: 'Ghost' }, 404, /not found/],
    [{ bitfile: path.join(tmp, 'missing.bit') }, 404, /run the implementation first/],
    // a file outside the project that is not a bitstream: the same answer as a missing one
    [{ bitfile: path.join(tmp, 'notabit.bit') }, 404, new RegExp(`^bitstream not found: .*notabit\\.bit \\(run the implementation first\\)$`)],
    [{ project: 'Prog', bitfile: path.join(tmp, 'notabit.bit') }, 404, /run the implementation first/],
  ]) {
    const r = await app.call('POST', '/program', body);
    assert.equal(r.status, status, JSON.stringify(body));
    assert.match(r.body.error, re);
  }
  // the bitstream disappears between the job's check and its read (#4235): "not found", never the raw ENOENT
  for (const [name, req] of [['vanish.bit', { tool: 'xc3sprog', cable: 'xpc' }], ['vanish.bin', { tool: 'openFPGALoader' }],
    ['vanish.fs', { tool: 'openFPGALoader' }], ['vanish-ecp5.bit', { tool: 'openFPGALoader', expectDevice: { family: 'ecp5' } }]]) {
    const f = path.join(tmp, name);
    await withVanished([f], async () => {
      const job = jobs.createJob('program', jj => prog.programJob(jj, { bitfile: f, ...req }));
      assert.equal((await waitJob(jobs, job.id)).error, `bitstream not found: ${f}`, name);
    });
  }
});

// a file the existence check sees but the read does not: removed in between (#4235)
async function withVanished(files, body) {
  const exists = fss.existsSync, m = mock.method(fss, 'existsSync', p => files.includes(p) || exists(p));
  try { await body(); } finally { m.mock.restore(); }
}

// #3039: a .bit named by its absolute path is its project's when it is in the workspace (by its name or through a
// link): that project's trust applies, with or without a project in the request; a .bit from the disk is no project's
test('program: an absolute bitfile of the workspace is programmed only when its project is trusted', { skip: POSIX_ONLY }, async () => {
  await P.createProject({ name: 'Untr', board: 'basys2', fromOutside: true });
  const untr = path.join(P.projectDir('Untr'), 'build', 'top.bit');
  await fs.mkdir(path.dirname(untr), { recursive: true });
  await fs.writeFile(untr, makeBit());
  const link = path.join(tmp, 'link.bit'), loose = path.join(path.dirname(P.projectDir('Untr')), 'loose.bit'), disk = path.join(tmp, 'disk.bit');
  await fs.symlink(untr, link);
  await fs.mkdir(path.join(path.dirname(untr), 'sub'));
  await fs.symlink(path.join(path.dirname(untr), 'sub'), path.join(tmp, 'linkdir'));
  await fs.writeFile(loose, makeBit());
  await fs.writeFile(disk, makeBit());
  const refused = "project 'Untr' came from outside (imported): programming the board runs only once you trust it (Trust Project, in the console when the project opens)";
  for (const [body, error] of [
    [{ bitfile: untr }, refused],
    [{ project: 'Prog', bitfile: untr }, refused],
    [{ bitfile: link }, refused],
    [{ project: 'Prog', bitfile: link }, refused],
    [{ bitfile: path.join(P.projectDir('Untr'), 'build', 'none.bit') }, refused],
    [{ bitfile: loose }, `${loose} is in the workspace but in no project: a workspace's bitstream is programmed from its project`],
    // a link to a folder of the project, then '..': the system follows the link first (the path checked is the one opened)
    [{ bitfile: `${path.join(tmp, 'linkdir')}/../top.bit` }, refused],   // (path.join would take the '..' off)
  ]) {
    const r = await app.call('POST', '/program', body);
    assert.equal(r.status, 403, JSON.stringify(body));
    assert.deepEqual(r.body, { error }, JSON.stringify(body));
  }
  // a .bit from the disk (iMPACT's file box), with or without the open project; a trusted project's by its path
  for (const body of [{ bitfile: disk }, { project: 'Prog', bitfile: disk }, { bitfile: bitPath('top.bit') }]) {
    const j = await run('/program', { ...body, tool: 'xc3sprog', cable: 'xpc' });
    assert.equal(j.status, 'ok', JSON.stringify(body));
    assert.deepEqual(j.result.warnings, [], JSON.stringify(body));
  }
  // the user trusts it: programmed
  await P.trustProject('Untr');
  for (const bitfile of [untr, link]) {
    const j = await run('/program', { bitfile, tool: 'xc3sprog', cable: 'xpc' });
    assert.equal(j.status, 'ok', bitfile);
    assert.equal(j.result.bitfile, await fs.realpath(bitfile));   // (the file programmed: the link's)
  }
});

// #3358: on a case-insensitive file system (macOS, Windows) the workspace and the project named in another case are
// the same folder: the bitstream is still its project's, and an untrusted one's is refused
test('program: a workspace bitfile named in another case is still its project\'s', { skip: POSIX_ONLY }, async () => {
  const ws = P.workspaceDir(), other = path.join(path.dirname(ws), path.basename(ws).toUpperCase());
  if (!await fs.access(other).then(() => true, () => false)) return;   // a case-sensitive file system: nothing to check
  await P.createProject({ name: 'Cased', board: 'basys2', fromOutside: true });
  await fs.mkdir(path.join(P.projectDir('Cased'), 'build'), { recursive: true });
  await fs.writeFile(path.join(P.projectDir('Cased'), 'build', 'top.bit'), makeBit());
  const refused = "project 'Cased' came from outside (imported): programming the board runs only once you trust it (Trust Project, in the console when the project opens)";
  for (const bitfile of [path.join(other, 'CASED', 'build', 'top.bit'), path.join(other, 'cased', 'BUILD', 'TOP.BIT'),
    path.join(ws, 'cASED', 'build', 'top.bit')]) {
    const r = await app.call('POST', '/program', { bitfile });
    assert.equal(r.status, 403, bitfile);
    assert.deepEqual(r.body, { error: refused }, bitfile);
  }
  const loose = path.join(ws, 'loose-cased.bit'), named = path.join(other, 'LOOSE-CASED.BIT');
  await fs.writeFile(loose, makeBit());
  const r = await app.call('POST', '/program', { bitfile: named });
  assert.deepEqual([r.status, r.body], [403, { error: `${named} is in the workspace but in no project: a workspace's bitstream is programmed from its project` }]);
  await P.trustProject('Cased');
  const j = await run('/program', { bitfile: path.join(other, 'CASED', 'build', 'top.bit'), tool: 'xc3sprog', cable: 'xpc' });
  assert.equal(j.status, 'ok');
  assert.deepEqual(j.result.warnings, []);
});

// ------------------------------------------------------------------------------------------------
// Platform Flash PROM
// ------------------------------------------------------------------------------------------------

test('prom: program (+verify, +reconfigure), verify, erase, read backup, reconfigure', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prom.log');
  let j = await run('/prom', { project: 'Prog', op: 'program', reconfigure: true });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.deepEqual(j.result, { op: 'program', outfile: null });
  assert.ok(j.lines.some(l => /Platform Flash: program \+ reload FPGA from PROM/.test(l)));
  j = await run('/prom', { project: 'Prog', op: 'program', verify: false, device: '2' });
  assert.equal(j.status, 'ok');
  j = await run('/prom', { project: 'Prog', op: 'verify', bitfile: 'build/top.bit' });
  assert.equal(j.status, 'ok');
  assert.ok(j.lines.some(l => /does not look like a PROM bitstream/.test(l)));
  j = await run('/prom', { project: 'Prog', op: 'erase' });
  assert.equal(j.status, 'ok');
  j = await run('/prom', { project: 'Prog', op: 'read' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.match(j.result.outfile, /build[/\\]prom-backup[/\\]prom-.*\.bin$/);
  assert.equal(await fs.readFile(j.result.outfile, 'utf8'), 'PROMDATA');
  j = await run('/prom', { project: 'Prog', op: 'reconfigure' });
  assert.equal(j.status, 'ok');
  const log = await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8');
  assert.match(log, /^python xcf_prog.py --device 0 program .*top_prom\.bit --reconfigure$/m);
  assert.match(log, /^python xcf_prog.py --device 2 program .*top_prom\.bit --no-verify$/m);
  // project device differs from the PROM image: refused, nothing run (#3040); force: true: warned, run
  await P.updateProject('Prog', pj => { pj.device = { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' }; });
  const mismatch = "bitstream was built for '3s250ecp132' but the target device is 'xc3s100e-cp132'";
  for (const op of ['program', 'verify']) {
    j = await run('/prom', { project: 'Prog', op });
    assert.equal(j.error, `${mismatch}: not programmed`, op);
    assert.ok(!j.lines.some(l => /^Platform Flash:/.test(l)), op);
  }
  j = await run('/prom', { project: 'Prog', op: 'verify', force: true });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.ok(j.lines.includes(`WARNING: ${mismatch}`));
  // (erase, read and reconfigure write no bitstream: nothing to check)
  assert.equal((await run('/prom', { project: 'Prog', op: 'erase' })).status, 'ok');
  await P.updateProject('Prog', pj => { pj.device = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }; });
});

test('#4992 prom: the bitstream\'s path an argument of adepttool\'s Python as it is, no shell (its characters a shell would read kept, nothing run)', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prom-shell.log');
  const rel = 'build/a b;$(touch PWNED)`touch PWNED2`\'q"_prom.bit';
  await fs.copyFile(bitPath('top_prom.bit'), path.join(P.projectDir('Prog'), rel));
  try {
    const j = await run('/prom', { project: 'Prog', op: 'verify', bitfile: rel });
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    const log = await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8');
    assert.ok(log.split('\n').includes(`python xcf_prog.py --device 0 verify ${path.join(P.projectDir('Prog'), rel)}`), log);
    assert.deepEqual(fss.readdirSync(tmp, { recursive: true }).filter(f => /^PWNED2?$/.test(path.basename(f))), []);   // (anywhere: the job's folders, the adepttool's)
  } finally { await fs.rm(path.join(P.projectDir('Prog'), rel), { force: true }); delete process.env.FAKE_PROG_LOG; }
});

test('#9550 adepttool: a board of other USB endpoints refused by its message (PROM, scan, program); one installed before warned of, but on a Basys2', { skip: POSIX_ONLY }, async () => {
  const unknown = 'the board\'s USB endpoints are not those of a Digilent Adept that Silinx knows (found none): nothing was sent to it';
  process.env.FAKE_ADEPT_UNKNOWN = unknown;
  try {
    assert.equal((await run('/prom', { project: 'Prog', op: 'erase' })).error, unknown);
    assert.equal((await run('/jtag/scan', { tool: 'adepttool', board: 'basys2' })).error, unknown);
    assert.equal((await run('/program', { project: 'Prog', tool: 'adepttool' })).error, unknown);
  } finally { delete process.env.FAKE_ADEPT_UNKNOWN; }
  const W = 'WARNING: the adepttool installed uses the Basys2\'s USB endpoints on every board, and another board may not answer: install it again with scripts/install-adepttool.sh';
  const warned = async board => { const j = await run('/prom', { project: 'Prog', op: 'erase', board }); assert.equal(j.status, 'ok', j.lines.join('\n')); return j.lines.filter(l => /WARNING/.test(l)); };
  const dir = path.join(fakes.adept, 'src', 'adepttool');
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.writeFile(path.join(dir, 'device.py'), 'class Device:\n    pass\n');
    assert.deepEqual([await warned('nexys2'), await warned('basys2')], [[W], []]);
    await fs.writeFile(path.join(dir, 'device.py'), 'class UnknownEndpointsError(Exception):\n    pass\n');
    assert.deepEqual(await warned('nexys2'), []);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('prom: failures and request errors', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_XCF_NOVERIFY = '1';
  let j = await run('/prom', { project: 'Prog', op: 'verify' });
  assert.equal(j.error, 'verification did not complete');
  delete process.env.FAKE_XCF_NOVERIFY;
  process.env.FAKE_ADEPT_NODONE = '1';
  j = await run('/prom', { project: 'Prog', op: 'reconfigure' });
  assert.match(j.error, /did not load from the PROM/);
  delete process.env.FAKE_ADEPT_NODONE;
  process.env.FAKE_ADEPT_FAIL = '1';
  j = await run('/prom', { project: 'Prog', op: 'erase' });
  assert.equal(j.error, 'xcf_prog exited with code 3');
  assert.deepEqual(j.result, { op: 'erase', code: 3 });
  delete process.env.FAKE_ADEPT_FAIL;
  j = await run('/prom', { project: 'Prog', op: 'format' });
  assert.match(j.error, /unknown PROM operation 'format'/);
  j = await run('/prom', { project: 'Prog', op: 'program', bitfile: 'build/none.bit' });
  assert.match(j.error, /bitstream not found/);
  const gone = path.join(tmp, 'vanish_prom.bit');
  await withVanished([gone], async () => {
    const pj = jobs.createJob('prom', jj => prog.promJob(jj, { op: 'verify', bitfile: gone }));
    assert.equal((await waitJob(jobs, pj.id)).error, `bitstream not found: ${gone} (run Generate Programming File first)`);
  });
  const job = jobs.createJob('prom', jj => prog.promJob(jj, { op: 'read' }));
  assert.match((await waitJob(jobs, job.id)).error, /no output file/);
  await writeConfig({ paths: { adepttool: path.join(tmp, 'no-adepttool') } });
  j = await run('/prom', { project: 'Prog', op: 'erase' });
  assert.match(j.error, /PROM programming uses adepttool, which is not installed/);

  await P.createProject({ name: 'PromNoTop' });
  for (const [body, re] of [
    [{ op: 'erase' }, /give a project/],
    [{ project: 'Prog', op: 'erase', board: 'nope' }, /unknown board/],
    [{ project: 'PromNoTop', op: 'program' }, /project has no top module/],
    [{ project: 'Prog', op: 'program', bitfile: 'build/top.txt' }, /only .bit files/],
    [{ project: 'Prog', op: 'program', bitfile: '../x.bit' }, /path escapes project/],
  ]) {
    const r = await app.call('POST', '/prom', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match(r.body.error, re);
  }
});

// ------------------------------------------------------------------------------------------------
// toolchain detection (programmers, ISE install, versions)
// ------------------------------------------------------------------------------------------------

test('toolchain report: programmers found with versions, adepttool, ISE via settings64.sh / $XILINX', { skip: POSIX_ONLY }, async () => {
  let r = await app.call('GET', '/toolchain');
  const pr = r.body.programmers;
  assert.deepEqual([pr.openFPGALoader.found, pr.openFPGALoader.version], [true, '0.12.1']);
  assert.deepEqual([pr.xc3sprog.found, pr.xc3sprog.version], [true, '$Rev: 795 $']);
  assert.deepEqual([pr.djtgcfg.found, pr.djtgcfg.version], [true, '2.4.3']);
  assert.equal(pr.impact.found, true);
  assert.equal(pr.impact.version, null);
  assert.equal(pr.adepttool.found, true);
  assert.equal(pr.adepttool.path, path.join(fakes.adept, 'src', 'basys2_prog.py'));
  assert.equal(r.body.ise.mode, 'local');

  // an ISE install found through $XILINX: version from the path, impact in its bin dir
  const root = path.join(tmp, 'opt', 'Xilinx', '14.7', 'ISE_DS');
  const bin = path.join(root, 'ISE', 'bin', 'lin64');
  await fs.mkdir(bin, { recursive: true });
  await fs.writeFile(path.join(root, 'settings64.sh'), '# fake\n');
  await fs.copyFile(path.join(fakes.prog, 'impact'), path.join(bin, 'impact'));
  await fs.chmod(path.join(bin, 'impact'), 0o755);
  process.env.XILINX = path.join(root, 'ISE');
  process.env.PATH = isolatedPath();
  r = await app.call('GET', '/toolchain');
  assert.equal(r.body.ise.found, true);
  assert.equal(r.body.ise.root, root);
  assert.equal(r.body.ise.binDir, bin);
  assert.equal(r.body.ise.version, '14.7');
  assert.equal(r.body.ise.available, true);
  assert.match(r.body.ise.reason, /ISE found via .*settings64.sh/);
  assert.deepEqual([r.body.programmers.impact.found, r.body.programmers.impact.path, r.body.programmers.impact.version], [true, path.join(bin, 'impact'), '14.7']);
  assert.equal(r.body.programmers.openFPGALoader.found, false);
  // configured impact path that is not executable: found through settings64.sh instead
  await writeConfig({ paths: { impact: path.join(tmp, 'nope'), adepttool: fakes.adept } });
  r = await app.call('GET', '/toolchain');
  assert.deepEqual(r.body.programmers.impact, { found: true, path: path.join(bin, 'impact'), version: '14.7', viaSettings: true });
  // $XILINX pointing at ISE_DS itself, settings32.sh only
  await fs.rm(path.join(root, 'settings64.sh'));
  await fs.writeFile(path.join(root, 'settings32.sh'), '# fake\n');
  process.env.XILINX = root;
  const ise = tc.detectIse({ local: { settings: '' } });
  assert.equal(ise.settings, path.join(root, 'settings32.sh'));
});

test('pure helpers: resolveOptions fallbacks, command builders, scan parsing, expected device', () => {
  const cfg = { programmer: { tool: '', cable: '' }, paths: { adepttool: fakes.adept } };
  // Basys2 prefers djtgcfg; when it is not installed the on-board adepttool is used
  process.env.PATH = isolatedPath();
  // #1236: a cable or device from the page is a value, never an option
  for (const [k, v] of [['cable', '-v'], ['cable', '--help'], ['device', '-x'], ['cable', 'a\nb'], ['device', 'a;b'], ['cable', '$(id)']])
    assert.throws(() => prog.resolveOptions({ [k]: v }, cfg, 'basys2'), e => e.status === 400 && e.message === `invalid ${k} '${v}'`, `${k} ${v}`);
  for (const [k, v] of [['cable', 'digilent_hs2'], ['cable', 'usb21'], ['cable', 'xpc'], ['device', 'Nexys2'], ['device', '1'], ['device', 'xc3s250e'], ['cable', 'ft2232:0403/6010']])
    assert.equal(prog.resolveOptions({ [k]: v }, cfg, 'basys2')[k], v, `${k} ${v}`);
  assert.equal(prog.resolveOptions({}, cfg, 'basys2').tool, 'adepttool');
  assert.equal(prog.resolveOptions({}, { ...cfg, paths: { adepttool: path.join(tmp, 'x') } }, 'basys2').tool, 'djtgcfg');
  process.env.PATH = isolatedPath(fakes.prog);
  assert.equal(prog.resolveOptions({}, cfg, 'basys2').tool, 'djtgcfg');
  assert.equal(prog.toolAvailable('xc3sprog', cfg), true);
  // the old global defaults (legacy.programmer since #6800): a project's with none of its own, after the board's
  const legacy = { legacy: { programmer: { tool: 'xc3sprog', cable: 'ftdi' } } };
  const g = prog.resolveOptions({}, legacy, null);
  assert.deepEqual([g.tool, g.cable, g.position, g.board, g.fromBoard], ['xc3sprog', 'ftdi', 0, null, false]);
  assert.equal(prog.resolveOptions({}, { ...cfg, ...legacy }, 'nexys2').tool, 'djtgcfg');
  // the project's programmer (#6800): before the board's, after the request's; its cable with its tool, or alone with the
  // board's tool; the old global one not read then
  const own = (o, req = {}, board = 'nexys2') => { const r = prog.resolveOptions(req, { ...cfg, ...legacy }, board, o); return [r.tool, r.cable, r.fromBoard]; };
  assert.deepEqual(own({ tool: 'xc3sprog', cable: 'nexys2' }), ['xc3sprog', 'nexys2', false]);
  assert.deepEqual(own({ tool: 'openFPGALoader' }), ['openFPGALoader', prog.resolveOptions({ tool: 'openFPGALoader' }, cfg, 'nexys2').cable, false]);
  assert.deepEqual(own({ cable: 'Nexys2b' }), ['djtgcfg', 'Nexys2b', true]);
  assert.deepEqual(own({ tool: 'xc3sprog', cable: 'nexys2' }, { tool: 'impact' }), ['impact', 'auto', false]);
  assert.deepEqual(own({ tool: 'xc3sprog' }, {}, null), ['xc3sprog', '', false]);
  assert.deepEqual(own({}, {}, null), ['openFPGALoader', '', false]);
  assert.deepEqual(prog.resolveOptions({ own: { tool: 'impact' } }, {}, null).tool, 'impact');
  for (const bad of [{ tool: 'rm' }, { cable: '-c evil' }]) assert.throws(() => prog.resolveOptions({}, {}, null, bad), e => e.status === 400 && /^invalid programmer of the project: /.test(e.message));
  assert.equal(prog.resolveOptions({}, {}, null).tool, 'openFPGALoader');
  assert.equal(prog.resolveOptions({ tool: 'impact' }, {}, null).cable, 'auto');
  assert.equal(prog.resolveOptions({ tool: 'impact', position: 3 }, {}, 'nexys2').position, 3);
  assert.equal(prog.resolveOptions({ tool: 'djtgcfg' }, {}, 'nexys2').fromBoard, true);
  assert.equal(prog.resolveOptions({ tool: 'impact' }, {}, 'nexys2').fromBoard, false);
  assert.throws(() => prog.resolveOptions({}, { legacy: { programmer: { tool: 'magic' } } }, null), e => e.status === 400 && /unknown programming tool 'magic'/.test(e.message));

  assert.deepEqual(prog.buildCommands('scan', { tool: 'openFPGALoader' }), [{ cmd: 'openFPGALoader', args: ['--detect'] }]);
  assert.deepEqual(prog.buildCommands('program', { tool: 'openFPGALoader', bitfile: '/b.bit' }), [{ cmd: 'openFPGALoader', args: ['/b.bit'] }]);
  assert.deepEqual(prog.buildCommands('scan', { tool: 'djtgcfg' }), [{ cmd: 'djtgcfg', args: ['enum'] }]);
  assert.deepEqual(prog.buildCommands('scan', { tool: 'adepttool' }), [{ cmd: 'adepttool', script: 'list.py', args: [] }]);
  assert.deepEqual(prog.buildCommands('program', { tool: 'adepttool', device: 'x', bitfile: '/b.bit' }), [{ cmd: 'adepttool', script: 'basys2_prog.py', args: ['--device', '0', '/b.bit'] }]);
  assert.deepEqual(prog.buildCommands('program', { tool: 'xc3sprog', cable: 'xpc', bitfile: '/b.bit', position: '' }), [{ cmd: 'xc3sprog', args: ['-c', 'xpc', '-v', '-p', '0', '/b.bit'] }]);
  assert.match(prog.buildCommands('scan', { tool: 'impact', cable: 'usb21' })[0].impactScript, /setCable -port usb21\n/);
  assert.throws(() => prog.buildCommands('program', { tool: 'impact' }), /no bitstream file/);
  for (const position of [-1, 32, 'x']) assert.throws(() => prog.buildCommands('scan', { tool: 'impact', position }), /invalid chain position/);
  assert.throws(() => prog.impactScript({ cable: 'usb; rm -rf /' }), /invalid iMPACT cable port/);
  assert.throws(() => prog.impactScript({ bitfile: '/a"b.bit' }), /unsupported characters/);
  assert.match(prog.impactScript({ bitfile: '/a.bit', position: 'x' }), /assignFile -p 1 /);

  const lines = [
    'index 0:', '\tmodel  stray',   // a model line before any idcode is ignored
    '\tidcode 0x41c22093', '\tmodel  xc3s500e',
  ];
  assert.deepEqual(prog.parseScanOutput('openFPGALoader', lines), [{ idcode: '0x41c22093', name: 'xc3s500e' }]);
  assert.deepEqual(prog.parseScanOutput('unknown', lines), []);

  assert.deepEqual(prog.expectedDevice({ device: { part: 'xc3s500e' } }, 'basys2'), { part: 'xc3s500e' });
  assert.equal(prog.expectedDevice({ device: {} }, 'basys2').part, 'xc3s250e');
  assert.equal(prog.expectedDevice(null, null), null);
  assert.equal(prog.expectedDevice(null, 'nope'), null);
  assert.equal(prog.checkBitPart(null, { part: 'x' }), null);
  assert.equal(prog.checkBitPart({ part: '3s250ecp132' }, {}), null);
  assert.equal(prog.checkBitPart({ part: 'xc3s250ecp132' }, { part: 'XC3S250E', package: 'CP132' }), null);
  assert.throws(() => prog.parseBitHeader(makeBit().subarray(0, 13)), /no part name/);
  const weird = makeBit();
  weird[13] = 'z'.charCodeAt(0);
  assert.throws(() => prog.parseBitHeader(weird), /unexpected .bit header field 'z'/);
  const badMagic = makeBit();
  badMagic[5] = 0;
  assert.throws(() => prog.parseBitHeader(badMagic), /bad magic/);
  assert.equal(prog.parseBitHeader(new Uint8Array(makeBit({ design: 'top.ncd' }))).userId, null);
  assert.deepEqual(prog.adepttoolPaths({ paths: { adepttool: path.join(tmp, 'x'), adepttoolPython: '/usr/bin/false' } }), { root: path.join(tmp, 'x'), src: path.join(tmp, 'x'), py: '/usr/bin/false', ok: false });
});

const SOJ_MISSING = 'ERROR: openFPGALoader\'s spiOverJtag bitstreams were not found: install openFPGALoader (make install), or set OPENFPGALOADER_SOJ_DIR to its spiOverJtag/ folder before starting Silinx.';

// #7480: the EDGE Spartan 6's SPI flash, behind its FPGA, written by openFPGALoader through its SPI-over-JTAG bridge (-c ft2232
// --fpga-part xc6slx9tqg144 -f), verified unless verify false; another device's file refused; the other operations refused
test('#7480 prom: the EDGE Spartan 6\'s SPI flash written with openFPGALoader --fpga-part xc6slx9tqg144 -f [--verify]; the other ops refused', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prom-edge.log');
  assert.deepEqual(prog.spiFlashOf((await import('../server/devices.js')).findBoard('edge-spartan6')), { fpgaPart: 'xc6slx9tqg144', part: 'W25Q80DV' });
  assert.equal(prog.spiFlashOf((await import('../server/devices.js')).findBoard('basys2')), null);
  await P.createProject({ name: 'Edge', board: 'edge-spartan6' });
  await P.updateProject('Edge', pj => { pj.top = 'top'; pj.device = { family: 'spartan6', part: 'xc6slx9', package: 'tqg144', speed: '-2' }; });
  const prom = path.join(P.projectDir('Edge'), 'build', 'top_prom.bit');
  await fs.mkdir(path.dirname(prom), { recursive: true });
  await fs.writeFile(prom, makeBit({ part: '6slx9tqg144' }));
  let j = await run('/prom', { project: 'Edge', op: 'program' });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  const args = ['-c', 'ft2232', '--fpga-part', 'xc6slx9tqg144', '-f'];
  assert.deepEqual(j.result, { op: 'program', outfile: null, flash: 'W25Q80DV', commands: [{ cmd: 'openFPGALoader', args: [...args, '--verify', prom], code: 0 }] });
  assert.ok(j.lines.includes('SPI flash W25Q80DV: program + verify with openFPGALoader cable=ft2232 (its SPI-over-JTAG bridge for the xc6slx9tqg144)'), j.lines.join('\n'));
  assert.ok(j.lines.includes('SPI flash program finished.'));
  assert.ok(!j.lines.some(l => /^WARNING|^ERROR|Platform Flash|spiOverJtag/.test(l)), j.lines.join('\n'));
  j = await run('/prom', { project: 'Edge', op: 'program', verify: false });
  assert.deepEqual(j.result.commands[0].args, [...args, prom]);
  assert.match(await fs.readFile(process.env.FAKE_PROG_LOG, 'utf8'), /^openFPGALoader -c ft2232 --fpga-part xc6slx9tqg144 -f --verify .*top_prom\.bit\nopenFPGALoader -c ft2232 --fpga-part xc6slx9tqg144 -f .*top_prom\.bit\n$/);
  // (a JTAG-clock bitstream: warned, written)
  await fs.writeFile(path.join(P.projectDir('Edge'), 'build', 'top.bit'), makeBit({ part: '6slx9tqg144' }));
  j = await run('/prom', { project: 'Edge', op: 'program', bitfile: 'build/top.bit' });
  assert.equal(j.status, 'ok');
  assert.ok(j.lines.includes('WARNING: this does not look like a PROM bitstream (built with StartUpClk:Cclk); a JTAG-clock bitstream will not boot from flash.'), j.lines.join('\n'));
  // the other operations: refused, nothing run
  await fs.rm(process.env.FAKE_PROG_LOG);
  for (const op of ['verify', 'erase', 'read', 'reconfigure']) {
    j = await run('/prom', { project: 'Edge', op });
    assert.equal(j.error, `the board's W25Q80DV SPI flash is written by openFPGALoader: program only (verified unless verify false), not ${op}`, op);
  }
  // another device's file (the Mimas V2's CSG324): refused, nothing run; force: warned, written
  await fs.writeFile(prom, makeBit({ part: '6slx9csg324' }));
  j = await run('/prom', { project: 'Edge', op: 'program' });
  assert.equal(j.error, "bitstream was built for '6slx9csg324' but the target device is 'xc6slx9-tqg144': not programmed");
  assert.ok(!fss.existsSync(process.env.FAKE_PROG_LOG));
  j = await run('/prom', { project: 'Edge', op: 'program', force: true });
  assert.equal(j.status, 'ok', j.lines.join('\n'));
  assert.ok(j.lines.includes("WARNING: bitstream was built for '6slx9csg324' but the target device is 'xc6slx9-tqg144'"), j.lines.join('\n'));
  // openFPGALoader failing (no cable): the job fails with its code
  process.env.FAKE_PROG_FAIL = 'openFPGALoader';
  await fs.writeFile(prom, makeBit({ part: '6slx9tqg144' }));
  j = await run('/prom', { project: 'Edge', op: 'program' });
  assert.equal(j.error, 'openFPGALoader exited with code 1');
  assert.ok(!j.lines.some(l => /spiOverJtag/.test(l)), j.lines.join('\n'));
  delete process.env.FAKE_PROG_FAIL;
  // #7922: openFPGALoader built and not installed (its spiOverJtag bitstream not found): the job fails as before, one ERROR
  // line saying how to give it its bitstreams
  process.env.FAKE_SOJ_MISSING = '1';
  j = await run('/prom', { project: 'Edge', op: 'program' });
  assert.equal(j.error, 'openFPGALoader exited with code 1');
  assert.deepEqual(j.lines.slice(j.lines.findIndex(l => l.startsWith('$ '))), [
    `$ ${path.join(fakes.prog, 'openFPGALoader')} -c ft2232 --fpga-part xc6slx9tqg144 -f --verify ${prom}`,
    'Error: fail to open /usr/local/share/openFPGALoader/spiOverJtag_xc6slx9tqg144.bit.gz',
    SOJ_MISSING, 'ERROR: openFPGALoader exited with code 1']);
  assert.ok(!j.lines.some(l => /^WARNING/.test(l)), j.lines.join('\n'));
  delete process.env.FAKE_SOJ_MISSING;
  // no adepttool needed (the Platform Flash's)
  delete process.env.FAKE_PROG_FAIL;
  await writeConfig({ paths: { adepttool: path.join(tmp, 'no-adepttool') } });
  assert.equal((await run('/prom', { project: 'Edge', op: 'program' })).status, 'ok');
});
