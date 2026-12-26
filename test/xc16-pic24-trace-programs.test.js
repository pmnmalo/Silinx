// The PIC24 oracle's programs (#5483, test/fixtures/pic24-mplab): their committed .hex files are Silinx's XC16's build of
// their sources (@silinx/xc16, the pinned version: scripts/pic24-trace-programs.mjs), and programs.json's steps the
// emulator's to their _done loop, so that MPLAB X's traces and the emulator run the programs as their sources say. The
// IDE's test (it builds through server/xc16-open.js, the pinned package downloaded by its first use), so named out of
// silinx-pic24's own set, test/pic24-*.test.js. And MPLAB X's MDB found by scripts/pic24-mplab-traces.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { serverXc16 } from '../server/xc16-open.js';
import { DIR, buildProgram, stepsTo } from '../scripts/pic24-trace-programs.mjs';
import { findMdb, mdbVersion } from '../scripts/pic24-mplab-traces.mjs';
import { sha256 } from './pic24-trace-lib.mjs';

const PROGRAMS = JSON.parse(fs.readFileSync(path.join(DIR, 'programs.json'), 'utf8')).programs;

test('#5483 every oracle program\'s .hex is Silinx\'s XC16\'s build of its source, its steps to its end programs.json\'s', async () => {
  const xc16 = await serverXc16();
  assert.deepEqual(fs.readdirSync(path.join(DIR, 'src')).sort(), PROGRAMS.map((p) => `${p.name}.s`).sort());
  for (const p of PROGRAMS) {
    const { hex, done, log } = await buildProgram(xc16, p.name);
    assert.equal(log.split('\n').filter((l) => l.trim() && !/^Program: /.test(l)).join('\n'), '', `${p.name}.s: no message of the tools`);
    assert.equal(hex, fs.readFileSync(path.join(DIR, 'hex', `${p.name}.hex`), 'utf8'), `${p.name}.hex: node scripts/pic24-trace-programs.mjs`);
    assert.equal(sha256(hex), p.sha256);
    assert.equal(stepsTo(hex, done, p.name), p.steps, `${p.name}: its steps`);
  }
});

test('#5483 stepsTo: a program that never reaches its _done, an error that says where it is', () => {
  const hex = fs.readFileSync(path.join(DIR, 'hex', 'alu.hex'), 'utf8');
  assert.throws(() => stepsTo(hex, 0x7ffffe, 'alu'), /^Error: alu: no _done \(0x7ffffe\) in 5000 steps \(at 0x[0-9a-f]+\)$/);
});

test('#5483 MDB found where MPLAB X installs it, its newest version (v6.25 after v6.5), on macOS, Linux and Windows', () => {
  const tree = (files) => ({ exists: (f) => files.some((x) => x === f || x.startsWith(`${f}/`) || x.startsWith(`${f}\\`)), list: (d) => [...new Set(files.filter((x) => x.startsWith(d)).map((x) => x.slice(d.length + 1).split(/[\\/]/)[0]))] });
  const mac = ['/Applications/microchip/mplabx/v6.5/mplab_platform/bin/mdb.sh', '/Applications/microchip/mplabx/v6.25/mplab_platform/bin/mdb.sh', '/Applications/microchip/mplabx/docs/x'];
  assert.deepEqual(findMdb({ platform: 'darwin', ...tree(mac) }), { mdb: mac[1], version: 'v6.25' });
  const linux = ['/opt/microchip/mplabx/v6.20/mplab_platform/bin/mdb.sh', '/opt/microchip/mplabx/v6.30/mplab_platform/bin/x'];
  assert.deepEqual(findMdb({ platform: 'linux', ...tree(linux) }), { mdb: linux[0], version: 'v6.20' });
  const win = ['D:\\Apps\\Microchip\\MPLABX\\v6.25\\mplab_platform\\bin\\mdb.bat'];
  assert.deepEqual(findMdb({ platform: 'win32', env: { ProgramFiles: 'D:\\Apps' }, ...tree(win) }), { mdb: win[0], version: 'v6.25' });
  assert.equal(findMdb({ platform: 'darwin', ...tree([]) }), null);
});

test('#10878 MDB inside MPLAB X\'s application on macOS (mplab_ide.app), the newest version whichever its layout; the version read from a path given', () => {
  const app = (v) => `/Applications/microchip/mplabx/${v}/mplab_ide.app/Contents/Resources/mplab_platform/bin/mdb.sh`, plain = (v) => `/Applications/microchip/mplabx/${v}/mplab_platform/bin/mdb.sh`;
  const find = (files, platform = 'darwin') => findMdb({ platform, exists: (f) => files.some((x) => x === f || x.startsWith(`${f}/`)), list: (d) => [...new Set(files.map((x) => x.slice(d.length + 1).split('/')[0]))] });
  assert.deepEqual(find([app('v6.25')]), { mdb: app('v6.25'), version: 'v6.25' });
  assert.deepEqual(find([plain('v6.20'), app('v6.25')]), { mdb: app('v6.25'), version: 'v6.25' });
  assert.deepEqual(find([app('v6.20'), plain('v6.25')]), { mdb: plain('v6.25'), version: 'v6.25' });
  assert.deepEqual(find([app('v6.25'), plain('v6.25')]), { mdb: plain('v6.25'), version: 'v6.25' });
  assert.equal(find([app('v6.25').replace('mdb.sh', 'x')]), null);
  assert.deepEqual([app('v6.25'), plain('v6.20'), 'D:\\Microchip\\MPLABX\\v6.30\\mplab_platform\\bin\\mdb.bat', '/opt/mplab/mplab_platform/bin/mdb.sh', '/w/mdb.sh'].map(mdbVersion), ['v6.25', 'v6.20', 'v6.30', 'unknown', 'unknown']);
});
