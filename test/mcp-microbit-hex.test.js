// The MCP's micro:bit Build and Program (#6646's phase 4, server/avr-compile.js, server/bench-program.js,
// server/microbit-drive.js), as the interface's: run_process firmware makes its .hex (its program main.py and its folder's
// files in MicroPython's file system; its memory report; its plan up to date, then out of date once its program changes);
// program_board copies it to its MICROBIT drive (a folder of the test's, SILINX_MICROBIT, its DETAILS.TXT DAPLink's); none
// mounted: how to copy it; not built: refused; Build All makes its .hex as its own Build does (#9397); a file in a folder refused. The firmware downloaded once (SILINX_MICROBIT_CACHE).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { readMicrobitFiles } from '../core/microbit-hex.js';

process.env.SILINX_MICROBIT_CACHE ??= path.join(os.tmpdir(), 'silinx-microbit');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-microbit-hex-'); });
after(() => { delete process.env.SILINX_MICROBIT; fs.rmSync(tmp, { recursive: true, force: true }); });

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l));
const read = (name, f) => fs.readFileSync(path.join(P.projectDir(name), f), 'utf8');
const files = hex => readMicrobitFiles(hex).map(f => [f.name, new TextDecoder().decode(f.data)]);

test('#6646 run_process firmware: the micro:bit\'s .hex (its program main.py, its folder\'s files), its memory, its plan\'s state', async () => {
  await ok('new_project', { name: 'mbh', board: 'microbit-v2' });
  await P.trustProject('mbh');
  await P.writeFile('mbh', 'microbit/notes.txt', 'hello\n');
  const r = await ok('run_process', { project: 'mbh', process: 'firmware', node: 'microbit' });
  assert.deepEqual([r.data.errors, r.data.warnings, r.data.toolchain], [[], [], 'micropython']);
  assert.ok(lines(r.text).some(l => l.endsWith('microbit/build/microbit.hex: MicroPython v2.1.2 for the micro:bit v2 (MicroPython v1.18 on CODAL) and main.py, notes.txt in its file system (512 of 20480 bytes).')), r.text);
  assert.deepEqual(files(read('mbh', 'microbit/build/microbit.hex')), [['main.py', read('mbh', 'microbit/main.py')], ['notes.txt', 'hello\n']]);
  const mem = await ok('get_report', { project: 'mbh', report: 'memory' });
  assert.match(lines(mem.text)[3], /^File system: \d+ of 20480 bytes \(\d+%\), 2 file\(s\) on MicroPython's file system$/);
  // (its plan: up to date, then out of date once its program changes)
  const state = async () => (await ok('check_drawing', { project: 'mbh', file: 'bench.circ.json' })).data.plan.nodes.find(e => e.id === 'microbit');
  const s1 = await state();
  assert.deepEqual([s1.state, s1.image, s1.programmer], ['up to date', 'microbit/build/microbit.hex', 'microbit']);
  await P.writeFile('mbh', 'microbit/main.py', 'from microbit import *\ndisplay.show(Image.YES)\n');
  const s2 = await state();
  assert.equal(s2.state, 'out of date');
  // (a file in a folder: refused, said)
  await P.writeFile('mbh', 'microbit/lib/x.py', 'X = 1\n');
  const bad = await call('run_process', { project: 'mbh', process: 'firmware', node: 'microbit' });
  assert.equal(bad.isError, true);
  assert.ok(bad.data.errors.includes('ERROR: microbit/lib/x.py: in a folder: the micro:bit\'s file system has none (put it in microbit/ itself)'), bad.text);
  fs.rmSync(path.join(P.projectDir('mbh'), 'microbit/lib'), { recursive: true });
});

test('#6646 program_board: the .hex onto the MICROBIT drive; none mounted: how to copy it; not built: refused', async () => {
  await ok('new_project', { name: 'mbp', board: 'microbit-v2' });
  await P.trustProject('mbp');
  const drive = path.join(tmp, 'MICROBIT');
  fs.mkdirSync(drive, { recursive: true });
  process.env.SILINX_MICROBIT = drive;
  // (not built yet)
  const nb = await call('program_board', { project: 'mbp', device: 'microbit' });
  assert.equal(nb.isError, true);
  assert.ok(lines(nb.text).includes('ERROR: microbit: not programmed: not built yet (no microbit/build/microbit.hex yet): Build All first'), nb.text);
  await ok('run_process', { project: 'mbp', process: 'firmware', node: 'microbit' });
  // (no DAPLink drive there: its DETAILS.TXT missing)
  const none = await call('program_board', { project: 'mbp', device: 'microbit' });
  assert.equal(none.isError, true);
  assert.ok(lines(none.text).includes('ERROR: microbit: no MICROBIT drive mounted: copy microbit/build/microbit.hex to the micro:bit\'s MICROBIT drive (the micro:bit connected by its USB cable), or drag it there'), none.text);
  fs.writeFileSync(path.join(drive, 'DETAILS.TXT'), '# DAPLink Firmware - see https://daplink.io\r\nUnique ID: 9904\r\n');
  const r = await ok('program_board', { project: 'mbp', device: 'microbit' });
  assert.deepEqual([r.data.programmed, r.data.warnings, r.data.errors], [['microbit'], [], []]);
  assert.ok(lines(r.text).some(l => l === `microbit: microbit/build/microbit.hex written on ${drive} (microbit.hex): the micro:bit writes it into its flash and starts its program again.`), r.text);
  assert.equal(fs.readFileSync(path.join(drive, 'microbit.hex'), 'utf8'), read('mbp', 'microbit/build/microbit.hex'));
});

test('#9397 Build All: the micro:bit\'s .hex, as its own Build\'s, then nothing left to build; a program with an error fails it, said', async () => {
  await ok('new_project', { name: 'mba', board: 'microbit-v2' });
  const r = await ok('run_process', { project: 'mba', process: 'build' });
  assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
  const said = lines(r.text);
  assert.ok(said.includes('microbit: built, microbit/build/microbit.hex.'), r.text);
  assert.ok(said.includes('Build: 1 device(s) built (microbit), 0 failed, 0 left as they were.'), r.text);
  assert.deepEqual(files(read('mba', 'microbit/build/microbit.hex')), [['main.py', read('mba', 'microbit/main.py')]]);
  const all = read('mba', 'microbit/build/microbit.hex');
  await ok('run_process', { project: 'mba', process: 'firmware', node: 'microbit' });
  assert.equal(read('mba', 'microbit/build/microbit.hex'), all, 'the same file as its own Build\'s');
  // (up to date: not built again)
  const again = await ok('run_process', { project: 'mba', process: 'build' });
  assert.ok(lines(again.text).includes('Build: 0 device(s) built, 0 failed, 1 left as they were (microbit).'), again.text);
  await P.writeFile('mba', 'microbit/main.py', 'def f(:\n');
  const bad = await call('run_process', { project: 'mba', process: 'build' });
  assert.equal(bad.isError, true);
  assert.ok(lines(bad.text).includes('Build: 0 device(s) built, 1 failed (microbit), 0 left as they were.'), bad.text);
  assert.ok(bad.data.errors.length && !/sketch|\.ino/.test(bad.text), bad.text);
});
