// The MCP server's board programming (#2674, #2298, server/mcp-board.js): program_board through the interface's function
// (impl-routes.js startProgramming), with a fake openFPGALoader / djtgcfg (test/server-helpers.js makeFakes), never a real
// board: an ECP5's .bit into the ULX3S's SRAM, a Gowin's .fs into the Tang Nano 9K's, an iCE40's .bin into the iCEBreaker's
// flash, a Spartan-3E's .bit with the Basys2's programmer; its refusals (an untrusted project, no file, another device's
// bitstream unless force, no top), the tool failing; the warnings in its text and its data.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv, makeFakes, isolatedPath, writeConfig, makeBit, POSIX_ONLY } from './server-helpers.js';
import { ecp5Bit, gowinFs, nexusBit } from './fixtures/open-bitstreams.js';

let tmp, fakes, oldPath, P, handle, TOOLS;
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ECP5 = { family: 'ecp5', part: 'lfe5u-85f', package: 'cabga381', speed: '-6' };
const GOWIN = { family: 'gowin', part: 'gw1nr-9c', package: 'qn88', speed: '-6' };
const ICE40 = { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' };

async function project(name, board, device, file, data) {
  await P.createProject({ name, board, ...(device && { device }) });
  await P.updateProject(name, pj => { pj.top = 'top'; });
  if (file) {
    await fs.mkdir(path.join(P.projectDir(name), 'build'), { recursive: true });
    await fs.writeFile(path.join(P.projectDir(name), 'build', file), data);
  }
  return `<workspace>/${name}/build/${file || ''}`;   // (as the MCP server names the workspace's paths, #3418)
}
const progLog = () => fs.readFile(process.env.FAKE_PROG_LOG, 'utf8');

before(async () => {
  tmp = await scratchEnv('silinx-mcp-board-');
  fakes = await makeFakes(tmp);
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(fakes.prog);
  await writeConfig({ paths: { adepttool: fakes.adept } });
  ({ handle, TOOLS } = await import('../server/mcp.js'));
  P = await import('../server/projects.js');
});
afterEach(() => { delete process.env.FAKE_PROG_FAIL; delete process.env.FAKE_PROG_LOG; });
after(async () => { process.env.PATH = oldPath; await fs.rm(tmp, { recursive: true, force: true }); });

test('program_board: destructive, the project required; its programmers', () => {
  const t = TOOLS.find(x => x.name === 'program_board');
  assert.deepEqual(t.annotations, { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false });
  assert.deepEqual(t.inputSchema.required, ['project']);
  assert.deepEqual(t.inputSchema.properties.tool.enum, ['openFPGALoader', 'xc3sprog', 'djtgcfg', 'impact', 'adepttool']);
  assert.deepEqual([t.inputSchema.properties.position.type, t.inputSchema.properties.position.minimum], ['integer', 1]);
  assert.match(t.inputSchema.properties.position.description, /iMPACT's numbering from 1/);
});

test('program_board: an ECP5\'s .bit into the ULX3S\'s SRAM, with openFPGALoader -b ulx3s -m; no warning', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'ecp5.log');
  const bit = await project('Ulx', 'ulx3s', ECP5, 'top.bit', ecp5Bit());
  const r = await call('program_board', { project: 'Ulx' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text.split('\n')[0], 'Programmed the board (ulx3s) with build/top.bit.');
  assert.ok(!/WARNING/.test(r.text), r.text);
  assert.deepEqual([r.data.ok, r.data.file, r.data.tool, r.data.target, r.data.warnings], [true, 'build/top.bit', 'openFPGALoader', 'sram', []]);
  assert.deepEqual(r.data.commands, [{ cmd: 'openFPGALoader', args: ['-b', 'ulx3s', '-m', bit], code: 0 }]);
  assert.ok(r.data.log.includes('Programming (SRAM, volatile) with openFPGALoader board=ulx3s'), r.data.log.join('\n'));
  assert.match(await progLog(), /^openFPGALoader -b ulx3s -m .*top\.bit$/m);
  // another ECP5's .bit: refused, nothing run; then forced: programmed, warned
  await fs.writeFile(path.join(P.projectDir('Ulx'), 'build', 'top.bit'), ecp5Bit({ part: 'LFE5U-25F-6CABGA381', idcode: 0x41111043 }));
  await fs.rm(process.env.FAKE_PROG_LOG);
  const no = await call('program_board', { project: 'Ulx' });
  assert.equal(no.isError, true);
  assert.equal(no.text.split('\n')[0], "Programming failed: bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F': not programmed");
  await assert.rejects(progLog());
  const forced = await call('program_board', { project: 'Ulx', force: true });
  assert.equal(forced.isError, false, forced.text);
  assert.deepEqual(forced.data.warnings, ["bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F'"]);
  assert.equal(forced.text.split('\n')[1], "WARNING: bitstream was built for 'LFE5U-25F-6CABGA381' but the target device is 'LFE5U-85F'");
});

test('program_board: a Gowin\'s .fs into the Tang Nano 9K\'s SRAM, an iCE40\'s .bin into the iCEBreaker\'s flash', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'open.log');
  const fsFile = await project('Tang', 'tangnano9k', GOWIN, 'top.fs', gowinFs());
  const g = await call('program_board', { project: 'Tang' });
  assert.equal(g.isError, false, g.text);
  assert.deepEqual([g.data.target, g.data.warnings, g.data.commands[0].args], ['sram', [], ['-b', 'tangnano9k', '-m', fsFile]]);
  const bin = await project('Ice', 'icebreaker', ICE40, 'top.bin', Buffer.alloc(1024, 0xff));
  const i = await call('program_board', { project: 'Ice' });
  assert.equal(i.isError, false, i.text);
  assert.equal(i.text.split('\n')[0], 'Programmed the board (icebreaker) with build/top.bin (its SPI flash).');
  assert.deepEqual([i.data.target, i.data.warnings, i.data.commands[0].args], ['flash', [], ['-b', 'ice40_generic', bin]]);
  assert.deepEqual((await progLog()).trim().split('\n'), [`openFPGALoader -b tangnano9k -m ${path.join(P.projectDir('Tang'), 'build', 'top.fs')}`,
    `openFPGALoader -b ice40_generic ${path.join(P.projectDir('Ice'), 'build', 'top.bin')}`]);
});

test('#6200 program_board: a MachXO3\'s .bit into the MachXO3LF Starter Kit\'s SRAM, a MachXO2\'s into the STEP-MXO2\'s, with openFPGALoader -m; another part\'s refused', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'machxo.log');
  const x3 = await project('Mx3', 'machxo3-sk', { family: 'machxo3', part: 'lcmxo3lf-6900c', package: 'bg256', speed: '-5' }, 'top.bit', ecp5Bit({ part: 'LCMXO3LF-6900C-5BG256C', idcode: 0x612bd043 }));
  const r = await call('program_board', { project: 'Mx3' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text.split('\n')[0], 'Programmed the board (machxo3-sk) with build/top.bit.');
  assert.deepEqual([r.data.target, r.data.warnings, r.data.commands], ['sram', [], [{ cmd: 'openFPGALoader', args: ['-b', 'machXO3SK', '-m', x3], code: 0 }]]);
  const x2 = await project('Mx2', 'step-mxo2', { family: 'machxo2', part: 'lcmxo2-1200hc', package: 'mg132', speed: '-4' }, 'top.bit', ecp5Bit({ part: 'LCMXO2-1200HC-4MG132C', idcode: 0x012ba043 }));
  const s2 = await call('program_board', { project: 'Mx2' });
  assert.equal(s2.isError, false, s2.text);
  assert.deepEqual([s2.data.target, s2.data.warnings, s2.data.commands[0].args], ['sram', [], ['-b', 'step-mxo2_v1.1', '-m', x2]]);
  await fs.writeFile(path.join(P.projectDir('Mx2'), 'build', 'top.bit'), ecp5Bit({ part: 'LCMXO2-1200ZE-1MG132C', idcode: 0x012b2043 }));
  const no = await call('program_board', { project: 'Mx2' });
  assert.equal(no.isError, true);
  assert.equal(no.text.split('\n')[0], "Programming failed: bitstream was built for 'LCMXO2-1200ZE-1MG132C' but the target device is 'LCMXO2-1200HC': not programmed");
});

test('#9212 program_board: a CrossLink-NX\'s and a Certus-NX\'s .bit into their boards\' SRAM with openFPGALoader -m; a damaged file, two boards connected: refused, nothing run', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'nexus.log');
  const list = path.join(tmp, 'usb-list'), one = [{ vendor: '0403', product: '6010', serial: 'A1' }];
  const usb = devices => fs.writeFile(list, `#!/bin/sh\necho '${JSON.stringify(devices)}'\n`, { mode: 0o755 });
  await writeConfig({ paths: { adepttool: fakes.adept, 'usb-devices': list } });
  try {
    await usb(one);
    for (const [name, board, device, fpgaBoard, idcode] of [['Nx', 'crosslink-nx-evn', { family: 'crosslinknx', part: 'lifcl-40', package: 'bg400', speed: '-9' }, 'crosslinknx_evn', 0x110f1043],
      ['Cnx', 'certus-nx-versa', { family: 'certusnx', part: 'lfd2nx-40', package: 'bg256', speed: '-8' }, 'certusnx_versa_evn', 0x310f1043]]) {
      const bit = await project(name, board, device, 'top.bit', nexusBit({ idcode }));
      const r = await call('program_board', { project: name });
      assert.equal(r.isError, false, r.text);
      assert.equal(r.text.split('\n')[0], `Programmed the board (${board}) with build/top.bit.`);
      assert.deepEqual([r.data.target, r.data.warnings, r.data.commands], ['sram', [], [{ cmd: 'openFPGALoader', args: ['-b', fpgaBoard, '-m', bit], code: 0 }]]);
      assert.ok(r.data.log.includes('NOTE: the openFPGALoader defaults for this board are not verified on real hardware.'));
    }
    const ran = await progLog(), file = path.join(P.projectDir('Nx'), 'build', 'top.bit');
    await usb([...one, { vendor: '0403', product: '6010', serial: 'A2' }]);
    const two = await call('program_board', { project: 'Nx' });
    assert.equal(two.isError, true);
    assert.equal(two.text.split('\n')[0], "Programming failed: 2 devices of the board's USB kind are connected (USB 0403:6010, serial A1; USB 0403:6010, serial A2) and openFPGALoader would program the first one it finds: connect only the board to program");
    await usb(one);
    await fs.writeFile(file, nexusBit().subarray(0, 400));
    const cut = await call('program_board', { project: 'Nx', force: true });
    assert.equal(cut.isError, true);
    assert.match(cut.text.split('\n')[0], /^Programming failed: .*top\.bit: the bitstream is cut short \(400 bytes\): generate it again$/);
    assert.equal(await progLog(), ran, 'openFPGALoader not run again');
  } finally { await writeConfig({ paths: { adepttool: fakes.adept } }); }
});

test('program_board: a Spartan-3E\'s .bit with the board\'s programmer, or the one asked', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 's3e.log');
  await project('B2', 'basys2', null, 'top.bit', makeBit());
  const r = await call('program_board', { project: 'B2', tool: 'djtgcfg' });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual([r.data.tool, r.data.warnings], ['djtgcfg', []]);
  assert.match(await progLog(), /^djtgcfg prog -d Basys2 -i 0 -f .*top\.bit$/m);
});

// #4940: program_board's position is iMPACT's, as the Program view's: the Nexys2's FPGA position 1 (djtgcfg's -i 0, iMPACT's
// -p 1), its PROM position 2 (-i 1); none given: the board's FPGA
test('#4940 program_board: the chain position as iMPACT numbers it, djtgcfg\'s -i from 0', { skip: POSIX_ONLY }, async () => {
  process.env.FAKE_PROG_LOG = path.join(tmp, 'pos.log');
  await project('N2', 'nexys2', { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' }, 'top.bit', makeBit({ part: '3s500efg320' }));
  for (const [position, i] of [[undefined, 0], [1, 0], [2, 1]]) {
    await fs.rm(process.env.FAKE_PROG_LOG, { force: true });
    const r = await call('program_board', { project: 'N2', tool: 'djtgcfg', ...(position && { position }) });
    assert.equal(r.isError, false, r.text);
    assert.deepEqual(r.data.warnings, []);
    assert.deepEqual(r.data.commands.map(c => c.args.slice(0, 5)), [['prog', '-d', 'Nexys2', '-i', String(i)]], String(position));
    assert.match(await progLog(), new RegExp(`^djtgcfg prog -d Nexys2 -i ${i} -f .*top\\.bit$`, 'm'));
  }
  const bad = await call('program_board', { project: 'N2', tool: 'djtgcfg', position: 0 });
  assert.equal(bad.isError, true);
});

test('program_board\'s refusals: untrusted, no top, no file yet, the programmer failing', { skip: POSIX_ONLY }, async () => {
  await project('Mcp', 'ulx3s', ECP5, 'top.bit', ecp5Bit());
  await P.updateProject('Mcp', pj => ({ ...pj, trusted: false, madeBy: 'mcp' }));
  const u = await call('program_board', { project: 'Mcp' });
  assert.equal(u.isError, true);
  assert.match(u.text, /^program_board: project 'Mcp' .*: programming the board runs only once you trust it \(Trust Project, in the console when the project opens\)$/);
  await P.createProject({ name: 'NoTop', board: 'ulx3s', device: ECP5 });
  assert.equal((await call('program_board', { project: 'NoTop' })).text, "program_board: 'NoTop' has no top module: set_top first");
  const noFile = await project('NoFile', 'tangnano9k', GOWIN);
  assert.equal((await call('program_board', { project: 'NoFile' })).text, `program_board: bitstream not found: ${noFile}top.fs (run the implementation first)`);   // (the workspace's path named)
  await project('Fail', 'ulx3s', ECP5, 'top.bit', ecp5Bit());
  process.env.FAKE_PROG_FAIL = 'openFPGALoader';
  const f = await call('program_board', { project: 'Fail' });
  assert.equal(f.isError, true);
  assert.equal(f.text.split('\n')[0], 'Programming failed: openFPGALoader exited with code 1');
  assert.equal(f.data.ok, false);
});
