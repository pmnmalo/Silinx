// REST API: projects CRUD, files (read / write / rename / delete, folders), sources, templates,
// devices, toolchain config, .xise export / import / sync, zip export / import (ISE and Silinx kinds),
// the security guard (foreign Host, cross-origin writes), error statuses and path traversal attempts.
// In-process server on a random port; workspace and config in a scratch directory.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { scratchEnv, startApp, makeFakes, sleep, HERE, POSIX_ONLY } from './server-helpers.js';
import { createZip, readZip, textOf } from '../core/zip.js';
import { spawnSync } from 'node:child_process';
import { textTag } from '../core/text-tag.js';
import { workerCsp } from '../server/csp.js';
const hasOpenssl = () => spawnSync('openssl', ['version'], { stdio: 'ignore' }).status === 0;

const codec = { deflate: d => zlib.deflateRawSync(d), inflate: d => zlib.inflateRawSync(d) };
const zip = async files => Buffer.from(await createZip(files, codec));
const unzip = async buf => Object.fromEntries((await readZip(new Uint8Array(buf), codec)).map(e => [e.path, textOf(e)]));


let tmp, app, P;
before(async () => {
  tmp = await scratchEnv('silinx-api-test-');
  P = await import('../server/projects.js');
  app = await startApp();
});
after(async () => {
  await app.close();
  await fs.rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });   // (Windows: a folder still held for a moment, EBUSY)
});
const call = (...a) => app.call(...a);

// ------------------------------------------------------------------------------------------------
// projects
// ------------------------------------------------------------------------------------------------

// #8645, #7892: POST /projects takes start (circuit, single, multi); kind, its older name, no longer: a 400 naming start
test('#7892 POST /projects: start circuit; kind, alone or with start, a 400', async () => {
  let r = await call('POST', '/projects', { name: 'StartCircuit', start: 'circuit' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call('GET', '/projects/StartCircuit');
  assert.deepEqual([r.body.onBench, r.body.board], [[], null]);
  r = await call('POST', '/projects', { name: 'KindDesign', kind: 'design' });
  assert.deepEqual([r.status, r.body], [400, { error: 'kind: no longer taken: give start (circuit, single, multi)' }]);
  r = await call('POST', '/projects', { name: 'StartSingle', start: 'single', board: 'basys2' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call('GET', '/projects/StartSingle')).body.board, 'basys2');
  r = await call('POST', '/projects', { name: 'Both', start: 'circuit', kind: 'design' });
  assert.deepEqual([r.status, r.body], [400, { error: 'kind: no longer taken: give start (circuit, single, multi)' }]);
  r = await call('POST', '/projects', { name: 'NoStart', start: 'board' });
  assert.deepEqual([r.status, r.body], [400, { error: "no start 'board' (the starts: circuit, single, multi)" }]);
  r = await call('POST', '/projects', { name: 'StartBlinky', start: 'circuit', template: 'blinky-fpga' });
  assert.deepEqual([r.status, r.body.error], [400, 'a circuit starts empty or from a Circuit or simulation-only example (gates-circuit, breadboard-circuit, traffic-circuit, blinky-circuit, stopwatch-circuit, lock-circuit, rc-circuit, oscillator-circuit, debounce-circuit, pwm-circuit, ladder-circuit, nightlight-circuit, isqrt-sim, reaction-chip)']);
  assert.deepEqual((await call('GET', '/projects')).body.map((p) => p.name).filter((n) => ['KindDesign', 'Both', 'NoStart', 'StartBlinky'].includes(n)), [], 'nothing made');
  for (const n of ['StartCircuit', 'StartSingle']) await P.deleteProject(n);
});

test('workspace: the folder where the projects are kept (the Start page says it, #1297)', async () => {
  const r = await call('GET', '/workspace');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { folder: P.workspaceDir(), source: 'environment', changeable: false });   // (SILINX_WORKSPACE's, #8876)
  assert.equal(path.resolve(r.body.folder), path.resolve(process.env.SILINX_WORKSPACE));
});

test('projects: create (empty + template), list, read with file tree, write, delete to .trash', async () => {
  let r = await call('GET', '/projects');
  assert.deepEqual(r.body, []);   // the workspace is created on demand
  r = await call('POST', '/projects', { name: 'Alpha' });
  assert.equal(r.status, 200);
  assert.equal(r.body.name, 'Alpha');
  assert.deepEqual(r.body.device, { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' });
  assert.equal(r.body.board, null);
  assert.equal(r.body.constraints, 'xc3s250e/constraints/top.ucf');
  for (const d of ['src', 'sim', 'constraints']) assert.ok(fss.statSync(path.join(P.projectDir('Alpha'), 'xc3s250e', d)).isDirectory());

  const tpl = await call('GET', '/templates');
  assert.deepEqual(tpl.body, ['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'vga-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga', 'gates-circuit', 'breadboard-circuit', 'traffic-circuit', 'blinky-circuit', 'stopwatch-circuit', 'lock-circuit', 'rc-circuit', 'oscillator-circuit', 'debounce-circuit', 'pwm-circuit', 'ladder-circuit', 'nightlight-circuit', 'isqrt-sim', 'reaction-chip', 'blinky-arduino', 'traffic-arduino', 'stopwatch-arduino', 'clock-arduino', 'lock-arduino', 'uart-arduino', ...['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-nano33ble`), 'blinky-unor4', 'traffic-unor4', 'stopwatch-unor4', 'clock-unor4', 'lock-unor4', 'uart-unor4', 'blinky-unor4wifi', 'traffic-unor4wifi', 'stopwatch-unor4wifi', 'clock-unor4wifi', 'lock-unor4wifi', 'uart-unor4wifi', 'blinky-pic24', 'traffic-pic24', 'stopwatch-pic24', 'clock-pic24', 'lock-pic24', 'blinky-dspic33', 'traffic-dspic33', 'stopwatch-dspic33', 'clock-dspic33', 'lock-dspic33', 'blinky-pic32', 'traffic-pic32', 'stopwatch-pic32', 'clock-pic32', 'lock-pic32', 'blinky-picdem2plus', 'traffic-picdem2plus', 'stopwatch-picdem2plus', 'clock-picdem2plus', 'lock-picdem2plus', 'blinky-picdem4', 'traffic-picdem4', 'lock-picdem4', 'blinky-pico', 'traffic-pico', 'stopwatch-pico', 'clock-pico', 'lock-pico', 'uart-pico', 'blinky-esp32', 'traffic-esp32', 'stopwatch-esp32', 'clock-esp32', 'lock-esp32', 'uart-esp32', ...['s3', 'c3'].flatMap((c) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-esp32${c}`)), ...['devkitv1', 'xiaoc3', 'xiaos3', 'supermini', 'nanoesp32', 'd1mini', 'nodemcu'].flatMap((c) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-${c}`)), 'blinky-microbit', 'traffic-microbit', 'stopwatch-microbit', 'clock-microbit', 'lock-microbit', 'uart-microbit', ...['nucleo', 'nucleof446', 'bluepill', 'blackpill', 'g2et', 'fr2433'].flatMap((b) => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map((n) => `${n}-${b}`)), 'uart-avr', 'spi-avr', 'i2c-avr', 'regs-avr', 'uart-fpga-pic24', 'adc-pmod', 'adc-xadc', 'uart-fpga-pico', 'uart-fpga-esp32', 'uart-fpga-microbit', 'uart-zynq', 'gpio-zynq', 'regs-zynq', 'irq-zynq', 'crc-zynq', 'uart-two-fpga']);   // the order the interface lists them (the simulation-only one, #9116; the processor boards', #5874; the System examples last, #4702)
  // the test designs (#1746): not listed (New Project offers the examples only, #5108); a new project from one still
  // made (the tests open them so), a C design's top its function
  assert.equal((await call('GET', '/test-designs')).status, 404);
  r = await call('POST', '/projects', { name: 'Gcd', template: 'gcd' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.top, r.body.board, r.body.simTop], ['gcd', null, '']);
  // (#7331: a test design whose files list names none: its src/gcd.c moved into its device's folder with the rest)
  assert.ok(fss.existsSync(path.join(P.projectDir('Gcd'), 'xc3s250e', 'src', 'gcd.c')) && !fss.existsSync(path.join(P.projectDir('Gcd'), 'src')));
  assert.equal((await call('DELETE', '/projects/Gcd')).status, 200);
  r = await call('POST', '/projects', { name: 'Blink', template: 'blinky-fpga', device: { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' }, board: null });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.top, 'top');
  assert.equal(r.body.device.part, 'xc3s100e');
  assert.equal(r.body.board, null);
  r = await call('POST', '/projects', { name: 'Blink2', template: 'blinky-fpga' });
  assert.equal(r.body.board, 'basys2');   // the template's own settings are kept
  // the examples: pong and stopwatch too; on its own board an example keeps its UCF, on another board
  // the UCF is that board's pin table (#36)
  assert.deepEqual(['blinky-fpga', 'pong-fpga', 'stopwatch-fpga'].filter(t => tpl.body.includes(t)), ['blinky-fpga', 'pong-fpga', 'stopwatch-fpga']);
  const shipped = await fs.readFile(path.join(P.EXAMPLES_DIR, 'blinky-fpga', 'constraints', 'top.ucf'), 'utf8');
  assert.equal(await fs.readFile(path.join(P.projectDir('Blink2'), 'basys2', 'constraints', 'top.ucf'), 'utf8'), shipped);
  r = await call('POST', '/projects', { name: 'PongN2', template: 'pong-fpga', board: 'nexys2', device: { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-4' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const ucf = await fs.readFile(path.join(P.projectDir('PongN2'), 'nexys2', 'constraints', 'pong.ucf')   /* (named after its top, #8302) */, 'utf8');
  assert.match(ucf, /^# UCF for top 'pong' on Digilent Nexys2 \(xc3s500e-4-fg320\), generated by Silinx$/m);
  assert.match(ucf, /NET "btn<0>" +LOC = "B18" \| IOSTANDARD = LVCMOS33 ;/);
  assert.match(ucf, /NET "seg<0>" +LOC = "L18" \| IOSTANDARD = LVCMOS33 ;/);
  assert.doesNotMatch(ucf, /G12|unassigned/);
  assert.equal((await call('DELETE', '/projects/PongN2')).status, 200);

  r = await call('GET', '/projects/Blink');
  assert.equal(r.status, 200);
  assert.ok(r.body.fileTree.includes('xc3s100e/src/top.vhd'));
  assert.ok(!r.body.fileTree.includes('silinx.json'));

  // not projects: a dot folder, a folder without silinx.json, a broken silinx.json, a plain file
  const ws = P.workspaceDir();
  await fs.mkdir(path.join(ws, '.hidden'), { recursive: true });
  await fs.mkdir(path.join(ws, 'NotAProject'), { recursive: true });
  await fs.mkdir(path.join(ws, 'Broken'), { recursive: true });
  await fs.writeFile(path.join(ws, 'Broken', 'silinx.json'), '{oops');
  await fs.writeFile(path.join(ws, 'stray.txt'), 'x');
  r = await call('GET', '/projects');
  assert.deepEqual(r.body.map(p => p.name), ['Alpha', 'Blink', 'Blink2', 'Broken']);
  // (a silinx.json that is no JSON: listed, damaged, with why; its name taken, #4755)
  assert.match(r.body[3].damaged, /^its silinx\.json cannot be read: /);
  // (modified: when it last changed, its newest file's date, the build's outputs aside, #1156)
  const newest = (dir) => Math.max(0, ...fss.readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== 'build' && !e.name.startsWith('.'))
    .map((e) => (e.isDirectory() ? newest(path.join(dir, e.name)) : fss.statSync(path.join(dir, e.name)).mtimeMs)));
  assert.deepEqual(r.body[1], { name: 'Blink', device: { family: 'spartan3e', part: 'xc3s100e', package: 'cp132', speed: '-4' }, top: 'top', board: null, constraints: 'xc3s100e/constraints/top.ucf', onBench: [{ id: 'U1', kind: 'chip', board: null, type: 'chip:xc3s100e-cp132' }], modified: Math.round(newest(P.projectDir('Blink'))), stored: 'folder', github: null });   // (where it is kept, #4314; no profile, its bench's devices, #7925 A3; its constraints file, whether its lone FPGA's sources sit apart, #7925)
  const later = new Date(Date.now() + 60e3), latest = new Date(Date.now() + 120e3);
  await fs.writeFile(path.join(P.projectDir('Blink'), 'xc3s100e', 'src', 'later.vhd'), '-- x');
  await fs.utimes(path.join(P.projectDir('Blink'), 'xc3s100e', 'src', 'later.vhd'), later, later);
  await fs.mkdir(path.join(P.projectDir('Blink'), 'build'), { recursive: true });
  await fs.writeFile(path.join(P.projectDir('Blink'), 'build', 'top.bit'), 'x');
  await fs.utimes(path.join(P.projectDir('Blink'), 'build', 'top.bit'), latest, latest);
  assert.equal((await call('GET', '/projects')).body[1].modified, later.getTime(), 'a source written later; the build aside');
  await fs.rm(path.join(P.projectDir('Blink'), 'xc3s100e', 'src', 'later.vhd'));
  await fs.rm(path.join(P.projectDir('Blink'), 'build'), { recursive: true });
  const broken = await call('GET', '/projects/Broken');
  assert.equal(broken.status, 422);
  assert.match(broken.body.error, /^the project 'Broken' is damaged: its silinx\.json cannot be read: .* \(correct it in a text editor, or delete the project\)$/);

  // PUT replaces silinx.json (name forced, fileTree dropped)
  r = await call('PUT', '/projects/Alpha', { name: 'Other', top: 'x', files: [], fileTree: ['junk'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.name, 'Alpha');
  const saved = JSON.parse(await fs.readFile(path.join(P.projectDir('Alpha'), 'silinx.json'), 'utf8'));
  assert.equal((await P.readProject('Alpha')).top, 'x');   // (on its bench's part, #7191)
  assert.equal(saved.fileTree, undefined);
  for (const bad of [[1, 2], '"text"']) {
    r = await call('PUT', '/projects/Alpha', typeof bad === 'string' ? bad : bad, typeof bad === 'string' ? { 'content-type': 'text/plain' } : {});
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.match(r.body.error, /expected a JSON project object/);
  }

  // delete moves the folder to .trash
  r = await call('DELETE', '/projects/Blink2');
  assert.deepEqual(r.body, { ok: true });
  assert.equal((await call('GET', '/projects/Blink2')).status, 404);
  assert.ok((await fs.readdir(path.join(ws, '.trash'))).some(n => n.startsWith('Blink2-')));
  r = await call('DELETE', '/projects/Blink2');
  assert.equal(r.status, 404);
  // a folder of the workspace that is no project (no silinx.json): not one, left where it is
  await fs.mkdir(path.join(ws, 'Notes'), { recursive: true });
  await fs.writeFile(path.join(ws, 'Notes', 'a.txt'), 'mine');
  r = await call('DELETE', '/projects/Notes');
  assert.deepEqual([r.status, r.body], [404, { error: 'project \'Notes\' not found' }]);
  assert.equal(await fs.readFile(path.join(ws, 'Notes', 'a.txt'), 'utf8'), 'mine');
  await fs.rm(path.join(ws, 'Notes'), { recursive: true });
});

test('projects: invalid names, duplicates and unknown templates', async () => {
  for (const name of ['', '1abc', 'a b', '../x', 'x'.repeat(65), 'a.b']) {
    const r = await call('POST', '/projects', { name });
    assert.equal(r.status, 400, name);
    assert.match(r.body.error, /invalid project name/);
  }
  assert.equal((await call('POST', '/projects', {})).status, 400);
  await call('POST', '/projects', { name: 'Dup' });
  const d = await call('POST', '/projects', { name: 'Dup' });
  assert.equal(d.status, 409);
  assert.match(d.body.error, /already exists/);
  for (const template of ['nope', '../examples/blinky-fpga', 'a/b']) {
    const r = await call('POST', '/projects', { name: 'Tpl', template });
    assert.equal(r.status, 400, template);
    assert.match(r.body.error, /unknown template/);
  }
  assert.equal((await call('GET', '/projects/Nope')).status, 404);
  assert.equal((await call('GET', '/projects/no%20pe')).status, 400);
  assert.equal((await call('DELETE', '/projects/..')).status, 404);   // never reaches the router as a name
});

// ------------------------------------------------------------------------------------------------
// files
// ------------------------------------------------------------------------------------------------

test('files: bytes=1 writes the body\'s bytes as they are, read back the same; its name and its place checked as a text\'s (#9291)', async () => {
  await call('POST', '/projects', { name: 'RawBytes' });
  const octets = { 'content-type': 'application/octet-stream' }, latin = new Uint8Array(Buffer.from('-- sele\xe7\xe3o\0\n', 'latin1'));
  const r = await call('PUT', '/projects/RawBytes/file?path=src/a.vhd&bytes=1', latin, octets);
  assert.equal(r.status, 200);
  assert.deepEqual(new Uint8Array(await fs.readFile(path.join(P.projectDir('RawBytes'), 'src/a.vhd'))), latin);
  for (const [q, body, h] of [['silinx.json', latin, octets], ['.hidden/x', latin, octets], ['../x', latin, octets], ['src/a.vhd', {}, {}]]) {
    assert.equal((await call('PUT', `/projects/RawBytes/file?path=${q}&bytes=1`, body, h)).status, 400, q);
  }
  assert.deepEqual(new Uint8Array(await fs.readFile(path.join(P.projectDir('RawBytes'), 'src/a.vhd'))), latin);
});

test('files: a body that is neither text nor JSON with a string text is refused, the file kept (#4727)', async () => {
  await call('POST', '/projects', { name: 'Body' });
  await call('PUT', '/projects/Body/file?path=xc3s250e/src/top.v', 'module top; endmodule\n');
  const bad = [
    [{}, {}],                                                    // JSON without text
    [{ text: 42 }, {}],                                          // text not a string
    [{ text: null }, {}],
    ['module x; endmodule\n', { 'content-type': 'application/octet-stream' }],
    [new Uint8Array([109, 111]), { 'content-type': 'application/zip' }],
  ];
  for (const [body, headers] of bad) {
    const r = await call('PUT', '/projects/Body/file?path=xc3s250e/src/top.v', body, headers);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.error, 'text: the whole text of the file');
  }
  const r = await call('PUT', '/projects/Body/file?path=xc3s250e/src/top.v');   // no body at all
  assert.equal(r.status, 400);
  assert.equal((await call('GET', '/projects/Body/file?path=xc3s250e/src/top.v')).body, 'module top; endmodule\n');
  assert.equal(await fs.readFile(path.join(P.projectDir('Body'), 'xc3s250e/src/top.v'), 'utf8'), 'module top; endmodule\n');
  assert.equal(fss.existsSync(path.join(P.projectDir('Body'), 'xc3s250e/src/none.v')), false);
});

test('files: write (text and JSON bodies) registers HDL with a role, read back, sources', async () => {
  await call('POST', '/projects', { name: 'Files' });
  let r = await call('PUT', '/projects/Files/file?path=xc3s250e/src/top.v', 'module top; endmodule\n');
  assert.deepEqual(r.body, { ok: true, tag: textTag('module top; endmodule\n') });   // (its text's tag, #5915)
  r = await call('PUT', '/projects/Files/file?path=xc3s250e/src/pkg.vhd', { text: 'package p is end;\n' });
  assert.equal(r.status, 200);
  await call('PUT', '/projects/Files/file?path=xc3s250e/sim/check.v', 'module check; endmodule\n');
  await call('PUT', '/projects/Files/file?path=xc3s250e/src/tb_top.vhd', 'entity tb_top is end;\n');
  await call('PUT', '/projects/Files/file?path=xc3s250e/src/top_tb.v', 'module top_tb; endmodule\n');
  await call('PUT', '/projects/Files/file?path=notes/readme.txt', 'hello\n');
  await call('PUT', '/projects/Files/file?path=xc3s250e/src/empty.v', '');   // an empty text body: an empty file
  await call('PUT', '/projects/Files/file?path=xc3s250e/src/top.v', 'module top(); endmodule\n');   // rewrite: registered once
  const pj = await P.readProject('Files');
  assert.deepEqual(pj.files, [
    { path: 'xc3s250e/src/top.v', lang: 'verilog', role: 'design' },
    { path: 'xc3s250e/src/pkg.vhd', lang: 'vhdl', role: 'design' },
    { path: 'xc3s250e/sim/check.v', lang: 'verilog', role: 'sim' },
    { path: 'xc3s250e/src/tb_top.vhd', lang: 'vhdl', role: 'sim' },
    { path: 'xc3s250e/src/top_tb.v', lang: 'verilog', role: 'sim' },
    { path: 'xc3s250e/src/empty.v', lang: 'verilog', role: 'design' },
  ]);
  r = await call('GET', '/projects/Files/file?path=notes/readme.txt');
  assert.equal(r.status, 200);
  assert.equal(r.body, 'hello\n');
  assert.match(r.headers.get('content-type'), /text\/plain/);
  assert.equal((await call('GET', '/projects/Files/file?path=xc3s250e/src/empty.v')).body, '');

  await fs.rm(path.join(P.projectDir('Files'), 'xc3s250e/src/pkg.vhd'));
  r = await call('GET', '/projects/Files/sources');
  assert.equal(r.body.length, 6);
  assert.equal(r.body[0].text, 'module top(); endmodule\n');
  assert.deepEqual(r.body.find(f => f.path === 'xc3s250e/src/pkg.vhd'), { path: 'xc3s250e/src/pkg.vhd', lang: 'vhdl', role: 'design', text: '', missing: true });
  assert.equal((await call('GET', '/projects/Nope/sources')).status, 404);
});

test('files: a hidden file or folder is not written through the file route (#3036); build/ is (the open synthesis\'s netlists)', async () => {
  await call('POST', '/projects', { name: 'Hid' });
  const listed = () => fss.readdirSync(P.projectDir('Hid'), { recursive: true }).sort();
  const before = listed();
  for (const [p, seg] of [['.git/hooks/pre-commit', '.git'], ['.vscode/tasks.json', '.vscode'], ['xc3s250e/src/.env', '.env'], ['./.git/config', '.git']]) {
    const r = await call('PUT', `/projects/Hid/file?path=${encodeURIComponent(p)}`, '#!/bin/sh\n');
    assert.deepEqual([r.status, r.body.error], [400, `'${p}': not written: hidden file or folder ('${seg}')`], p);
  }
  assert.deepEqual(listed(), before);
  assert.deepEqual((await call('PUT', '/projects/Hid/file?path=build/open/top.json', '{}\n')).body, { ok: true, tag: textTag('{}\n') });
  assert.equal((await call('GET', '/projects/Hid/file?path=build/open/top.json')).body, '{}\n');
});

test('#5198 files: a file\'s bytes (bytes=1: a firmware\'s .elf), every byte intact; refused as its text is (hidden, out of the project, missing)', async () => {
  await call('POST', '/projects', { name: 'Bytes' });
  const elf = new Uint8Array(256).map((_, i) => i);   // every byte value, those UTF-8 would change too
  await fs.mkdir(path.join(P.projectDir('Bytes'), 'firmware'), { recursive: true });
  await fs.writeFile(path.join(P.projectDir('Bytes'), 'firmware', 'a.elf'), elf);
  let r = await call('GET', '/projects/Bytes/file?path=firmware/a.elf&bytes=1');
  assert.deepEqual([r.status, r.headers.get('content-type'), [...r.body]], [200, 'application/octet-stream', [...elf]]);
  assert.deepEqual([...await P.readFileBytes('Bytes', 'firmware/a.elf')], [...elf]);
  // (its text, as before: not its bytes)
  r = await call('GET', '/projects/Bytes/file?path=firmware/a.elf');
  assert.equal(r.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.notEqual(Buffer.from(r.body, 'utf8').length, elf.length);
  await fs.writeFile(path.join(P.projectDir('Bytes'), '.env'), 'x');
  for (const [p, status, error] of [['.env', 400, '\'.env\': not read: hidden file or folder (\'.env\')'], ['../Files/a.elf', 400, '\'../Files/a.elf\': invalid path: path leaves the project (\'..\')'], ['firmware/none.elf', 404, 'file \'firmware/none.elf\' not found']]) {
    r = await call('GET', `/projects/Bytes/file?path=${encodeURIComponent(p)}&bytes=1`);
    assert.deepEqual([r.status, r.body.error], [status, error], p);
    assert.deepEqual((await call('GET', `/projects/Bytes/file?path=${encodeURIComponent(p)}`)).body.error, error, `${p}: as its text`);
  }
});

test('files: missing / traversing / absolute paths are refused, missing files are 404, file system errors by the project\'s path (#3537)', async () => {
  await call('POST', '/projects', { name: 'Trav' });
  const bad = ['../Files/src/top.v', '../../etc/passwd', '/etc/passwd', 'src/../../x', '..'];
  for (const p of bad) {
    for (const [m, body] of [['GET'], ['PUT', 'x'], ['DELETE']]) {
      const r = await call(m, `/projects/Trav/file?path=${encodeURIComponent(p)}`, body);
      assert.equal(r.status, 400, `${m} ${p}`);
      assert.match(String(r.body.error), /^'.*': invalid path: (path leaves the project \('\.\.'\)|absolute path)$/, `${m} ${p} ${String(r.body)}`);   // (#3598)
    }
    const r = await call('POST', '/projects/Trav/rename', { from: p, to: 'x.v' });
    assert.equal(r.status, 400, `rename from ${p}`);
    const r2 = await call('POST', '/projects/Trav/rename', { from: 'xc3s250e/src', to: p });
    assert.equal(r2.status, 400, `rename to ${p}`);
  }
  let r = await call('GET', '/projects/Trav/file');
  assert.equal(r.status, 400);
  assert.match(r.body.error, /missing path/);
  assert.equal((await call('PUT', '/projects/Trav/file', 'x')).status, 400);
  assert.equal((await call('DELETE', '/projects/Trav/file')).status, 400);
  r = await call('GET', '/projects/Trav/file?path=xc3s250e/src/none.v');
  assert.equal(r.status, 404);
  assert.match(r.body.error, /file 'xc3s250e\/src\/none.v' not found/);
  assert.equal((await call('GET', '/projects/Trav/file?path=xc3s250e/src')).status, 404);   // a folder is not a file
  // #3537: a file system error answered with the project's path and a plain message, never Node's own with the
  // server's absolute path: onto a folder, through a file, a text that is no string; deleting nothing is a 404
  const plain = async (m, p, body, status, error) => {
    const r = await call(m, `/projects/Trav/file?path=${encodeURIComponent(p)}`, body);
    assert.deepEqual([r.status, r.body], [status, { error }], `${m} ${p}`);
  };
  assert.equal((await call('PUT', '/projects/Trav/file?path=xc3s250e/src/a.v', 'module a; endmodule\n')).status, 200);
  await plain('PUT', 'xc3s250e/src', 'x', 400, "'xc3s250e/src' is a folder, not a file");
  await plain('PUT', 'xc3s250e/src/a.v/b.v', 'x', 400, "'xc3s250e/src/a.v' is a file, not a folder");
  await plain('PUT', 'xc3s250e/src/a.v/c/d.v', 'x', 400, "'xc3s250e/src/a.v' is a file, not a folder");
  await plain('PUT', 'xc3s250e/src/b.v', { text: 12 }, 400, 'text: the whole text of the file');
  await plain('DELETE', 'nothing.txt', undefined, 404, "no file or folder 'nothing.txt' in the project 'Trav'");
  await plain('DELETE', 'xc3s250e/src/a.v/x', undefined, 404, "no file or folder 'xc3s250e/src/a.v/x' in the project 'Trav'");
  r = await call('POST', '/projects/Trav/rename', { from: 'xc3s250e/src/a.v', to: 'xc3s250e/src/a.v/b.v' });
  assert.deepEqual([r.status, r.body], [400, { error: "'xc3s250e/src/a.v' is a file, not a folder" }]);
  assert.equal(fss.readFileSync(path.join(P.workspaceDir(), 'Trav', 'xc3s250e/src', 'a.v'), 'utf8'), 'module a; endmodule\n');
  assert.equal(fss.existsSync(path.join(P.workspaceDir(), 'Trav', 'xc3s250e/src', 'b.v')), false);
  // any other error of the system with no status: "internal server error", as the final handler says (no path)
  if (process.platform !== 'win32' && process.getuid?.() !== 0) {
    const locked = path.join(P.workspaceDir(), 'Trav', 'locked');
    fss.mkdirSync(locked); fss.chmodSync(locked, 0);
    try {
      r = await call('GET', '/projects/Trav');
      assert.deepEqual([r.status, r.body], [500, { error: 'internal server error' }]);
    } finally { fss.chmodSync(locked, 0o755); fss.rmdirSync(locked); }
  }
  // nothing escaped the project
  assert.ok(!fss.existsSync(path.join(P.workspaceDir(), 'x')));
});

test('files: rename files and folders (registration, language, constraints, conflicts, case-only rename)', async () => {
  await call('POST', '/projects', { name: 'Mv' });
  await call('PUT', '/projects/Mv/file?path=xc3s250e/src/a.v', 'module a; endmodule\n');
  await call('PUT', '/projects/Mv/file?path=xc3s250e/src/b.v', 'module b; endmodule\n');
  await call('PUT', '/projects/Mv/file?path=xc3s250e/constraints/top.ucf', '\n');
  let r = await call('POST', '/projects/Mv/rename', { from: 'xc3s250e/src/a.v', to: 'xc3s250e/src/a.vhd' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.files[0], { path: 'xc3s250e/src/a.vhd', lang: 'vhdl', role: 'design' });
  r = await call('POST', '/projects/Mv/rename', { from: 'xc3s250e/src/a.vhd', to: 'docs/a.txt' });
  assert.deepEqual(r.body.files[0], { path: 'docs/a.txt', lang: 'vhdl', role: 'design' });   // non-HDL extension keeps the language
  r = await call('POST', '/projects/Mv/rename', { from: 'xc3s250e/constraints/top.ucf', to: 'pins.ucf' });
  assert.equal(r.body.constraints, 'pins.ucf');
  r = await call('POST', '/projects/Mv/rename', { from: 'xc3s250e/src/b.v', to: 'xc3s250e/src/B.v' });   // case only
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(r.body.files.some(f => f.path === 'xc3s250e/src/B.v'));
  r = await call('POST', '/projects/Mv/rename', { from: 'xc3s250e/src/B.v', to: 'xc3s250e/src/B.v' });   // no-op
  assert.equal(r.status, 200);

  await call('PUT', '/projects/Mv/file?path=xc3s250e/src/c.v', 'module c; endmodule\n');
  r = await call('POST', '/projects/Mv/rename', { from: 'xc3s250e/src/c.v', to: 'xc3s250e/src/B.v' });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /already exists/);
  r = await call('POST', '/projects/Mv/rename', { from: 'xc3s250e/src/zzz.v', to: 'xc3s250e/src/y.v' });
  assert.equal(r.status, 404);
  for (const body of [{}, { from: 'xc3s250e/src/c.v' }, { to: 'x' }]) assert.equal((await call('POST', '/projects/Mv/rename', body)).status, 400);
  for (const [from, to] of [['silinx.json', 'x.json'], ['xc3s250e/src/c.v', 'silinx.json'], ['.', 'x'], ['xc3s250e/src', '.'], ['xc3s250e/src', 'xc3s250e/src/sub']]) {
    r = await call('POST', '/projects/Mv/rename', { from, to });
    assert.equal(r.status, 400, `${from} -> ${to}`);
  }
  // a folder with the project's constraints inside
  await call('PUT', '/projects/Mv/file?path=pins/board.ucf', '\n');
  await P.updateProject('Mv', pj => { pj.constraints = 'pins/board.ucf'; });
  r = await call('POST', '/projects/Mv/rename', { from: 'pins', to: 'ucf' });
  assert.equal(r.body.constraints, 'ucf/board.ucf');
  r = await call('POST', '/projects/Mv/rename', { from: 'xc3s250e/src', to: 'rtl' });
  assert.deepEqual(r.body.files.map(f => f.path).sort(), ['docs/a.txt', 'rtl/B.v', 'rtl/c.v']);
  assert.equal(r.body.constraints, 'ucf/board.ucf');
  assert.equal((await call('POST', '/projects/Nope/rename', { from: 'a', to: 'b' })).status, 404);
});

test('files: delete a file and a folder; silinx.json and the root are protected', async () => {
  await call('POST', '/projects', { name: 'Rm' });
  await call('PUT', '/projects/Rm/file?path=xc3s250e/src/a.v', 'module a; endmodule\n');
  await call('PUT', '/projects/Rm/file?path=xc3s250e/src/deep/b.v', 'module b; endmodule\n');
  await call('PUT', '/projects/Rm/file?path=docs/x.txt', 'x');
  let r = await call('DELETE', '/projects/Rm/file?path=xc3s250e/src/a.v');
  assert.deepEqual(r.body, { ok: true });
  assert.deepEqual((await P.readProject('Rm')).files.map(f => f.path), ['xc3s250e/src/deep/b.v']);
  r = await call('DELETE', '/projects/Rm/file?path=docs');   // no registered file inside: silinx.json untouched
  assert.equal(r.status, 200);
  r = await call('DELETE', '/projects/Rm/file?path=xc3s250e/src');
  assert.deepEqual((await P.readProject('Rm')).files, []);
  assert.deepEqual(await P.fileTree('Rm'), ['bench.circ.json']);
  for (const p of ['silinx.json', '.', 'src/..', './']) {
    r = await call('DELETE', `/projects/Rm/file?path=${encodeURIComponent(p)}`);
    assert.equal(r.status, 400, p);
  }
  assert.ok(fss.existsSync(path.join(P.projectDir('Rm'), 'silinx.json')));
});

// ------------------------------------------------------------------------------------------------
// devices / toolchain config
// ------------------------------------------------------------------------------------------------

test('devices DB and toolchain configuration', async () => {
  const d = await call('GET', '/devices');
  assert.equal(d.status, 200);
  assert.ok(d.body.parts.length > 5 && d.body.boards.some(b => b.id === 'basys2'));
  assert.ok(d.body.families.some(f => f.id === 'spartan6'));

  let r = await call('GET', '/toolchain');
  assert.equal(r.status, 200);
  // a new installation: the Silinx toolchain (#27) the projects' with none of their own, ISE run in Docker (#6800)
  assert.deepEqual([r.body.config.mode, r.body.config.legacy.toolchain], ['docker', 'silinx']);
  assert.equal(r.body.configPath, path.join(process.env.SILINX_CONFIG_DIR, 'config.json'));
  assert.equal(r.body.platform, process.platform);
  assert.ok('openFPGALoader' in r.body.programmers && 'adepttool' in r.body.programmers);
  // (the names of this computer a shared project's followers never get: the workspace's first, the home folder's)
  assert.ok(r.body.redact.some(([d, l]) => d === path.resolve(process.env.SILINX_WORKSPACE) && l === '<workspace>'));
  assert.ok(r.body.redact.some(([d, l]) => d === os.homedir() && l === '~'));
  r = await call('PUT', '/toolchain', { mode: 'ssh', ssh: { host: 'box.lan', user: 'me' } });
  assert.deepEqual(r.body.redact.filter(([, l]) => l === '<ISE host>'), [[['me', 'box.lan'].join('@'), '<ISE host>'], ['box.lan', '<ISE host>']]);   // (its login, as the PUT sent it)
  assert.equal(r.status, 200);
  assert.equal(r.body.config.mode, 'ssh');
  assert.equal(r.body.config.legacy.toolchain, 'ise');   // (an ISE mode in the old form: the ISE toolchain too, #6800)
  assert.equal(r.body.config.ssh.port, 22);   // merged over the defaults
  assert.equal(JSON.parse(await fs.readFile(path.join(process.env.SILINX_CONFIG_DIR, 'config.json'), 'utf8')).ssh.host, 'box.lan');
  for (const [body, re] of [
    [{ mode: 'cloud' }, /invalid mode 'cloud'/],
    [{ ssh: { host: 'a b' } }, /ssh.host contains invalid characters/],
    [{ ssh: { user: 'me;rm' } }, /ssh.user contains invalid characters/],
    [{ local: { settings: '/tmp/evil.sh' } }, /local.settings must be ISE's settings64.sh/],
    [{ docker: { settings: '/opt/x/run' } }, /docker.settings must be ISE's settings64.sh/],
    // (#1433) the values that go into docker's and the programmers' command lines
    [{ docker: { platform: '--privileged' } }, /^docker.platform must be os\/arch \(linux\/amd64\) or empty$/],
    [{ programmer: { tool: 'sh' } }, /^programmer.tool must be one of openFPGALoader, xc3sprog, djtgcfg, impact, adepttool or empty$/],
    [{ programmer: { cable: '-c evil' } }, /^programmer.cable contains invalid characters$/],
    [{ programmer: { device: 'a;b' } }, /^programmer.device contains invalid characters$/],
  ]) {
    r = await call('PUT', '/toolchain', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match(r.body.error, re);
  }
  // the settings that run a program (or give it arguments) are set in config.json only, never
  // through the API; sent unchanged (Toolchain Settings sends the whole config) they are accepted
  const cfgFile = path.join(process.env.SILINX_CONFIG_DIR, 'config.json');
  for (const body of [{ docker: { command: '/bin/sh' } }, { docker: { extraArgs: ['-c', 'id'] } }, { ssh: { sshArgs: ['-oProxyCommand=id'] } },
    { ssh: { identity: '/tmp/k' } }, { paths: { djtgcfg: '/tmp/x' } }, { ssh: { sshArgs: '-v' } }]) {
    r = await call('PUT', '/toolchain', body);
    assert.equal(r.status, 403, JSON.stringify(body));
    assert.match(r.body.error, new RegExp(`^${Object.keys(body)[0]}\\.?\\w* can only be set in .*config\\.json$`));
  }
  // a settings script the API itself can write (a file of a project), or a docker image given as an option
  await call('POST', '/projects', { name: 'TcScript' });
  assert.equal((await call('PUT', '/projects/TcScript/file?path=settings64.sh', 'echo hi\n')).status, 200);
  for (const [body, re] of [
    [{ mode: 'local', local: { settings: path.join(process.env.SILINX_WORKSPACE, 'TcScript', 'settings64.sh') } }, /^local.settings cannot be a file of the workspace$/],
    [{ mode: 'ssh', ssh: { settings: '/home/me/silinx-build/TcScript/settings64.sh' } }, /^ssh.settings must be an absolute path outside ssh.remoteDir/],
    [{ mode: 'docker', docker: { image: '--privileged' } }, /^docker.image contains invalid characters$/],
  ]) {
    r = await call('PUT', '/toolchain', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match(r.body.error, re);
  }
  // ssh.remoteDir: every run removes <remoteDir>/<project> on the host; through the API a folder of the remote home only (#2958)
  for (const [dir, status, re] of [['/home/me', 403, /^ssh.remoteDir: an absolute folder can only be set in .*config\.json$/],
    ['../me', 400, /^ssh.remoteDir must be a folder inside the remote home \(no leading \/ or -, no ~ or \.\.\)$/], ['-rf', 400, /^ssh.remoteDir must be a folder inside the remote home/]]) {
    r = await call('PUT', '/toolchain', { ssh: { remoteDir: dir } });
    assert.equal(r.status, status, dir);
    assert.match(r.body.error, re);
  }
  assert.equal(JSON.parse(await fs.readFile(cfgFile, 'utf8')).ssh.remoteDir, 'silinx-build', 'nothing written');
  assert.equal((await call('PUT', '/toolchain', { ssh: { remoteDir: '~/builds' } })).status, 200);
  // an absolute folder written in config.json is kept when the whole config is sent back unchanged
  await fs.writeFile(cfgFile, JSON.stringify({ ...JSON.parse(await fs.readFile(cfgFile, 'utf8')), ssh: { host: 'box.lan', user: 'me', remoteDir: '/Users/Shared/silinx-build' } }));
  r = await call('PUT', '/toolchain', (await call('GET', '/toolchain')).body.config);
  assert.equal(r.status, 200);
  assert.equal(r.body.config.ssh.remoteDir, '/Users/Shared/silinx-build');
  await call('PUT', '/toolchain', { ssh: { remoteDir: 'silinx-build' } });
  r = await call('PUT', '/toolchain', { ...(await call('GET', '/toolchain')).body.config, ssh: { host: 'box.lan', user: 'me', sshArgs: [] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.config.docker.command, 'docker');
  assert.equal(r.body.config.local.settings, '');
  if (process.platform !== 'win32') assert.equal((await fs.stat(cfgFile)).mode & 0o777, 0o600);
  r = await call('PUT', '/toolchain');   // no body: nothing changes
  assert.equal(r.status, 200);
  assert.equal(r.body.config.mode, 'ssh');
  await call('PUT', '/toolchain', { mode: 'local' });
});

// ------------------------------------------------------------------------------------------------
// security guard
// ------------------------------------------------------------------------------------------------

test('security: a project\'s top (and simTop) is an identifier: refused where the project is written, and by the routes that name build/<top> (#1431)', async () => {
  assert.equal((await call('POST', '/projects', { name: 'TopId' })).status, 200);
  const dir = P.projectDir('TopId');
  const base = JSON.parse(await fs.readFile(path.join(dir, 'silinx.json'), 'utf8'));
  // written: PUT /projects/:p, the .xise sync and the zip import (updateProject) refuse a name that is not an identifier
  for (const [key, v] of [['top', '../../x'], ['top', 'a/b'], ['top', 'a b'], ['top', '9top'], ['top', 'top.bit'], ['simTop', '../tb'], ['top', 42], ['top', ['x']]]) {
    const r = await call('PUT', '/projects/TopId', { ...base, [key]: v });
    assert.equal(r.status, 400, `${key}=${JSON.stringify(v)}`);
    assert.match(r.body.error, key === 'top' ? /^invalid top module name '.*' \(a letter or _, then letters, digits and _\)$/ : /^invalid simulation top module name '\.\.\/tb'/);
  }
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'silinx.json'), 'utf8')).top, base.top, 'nothing written');
  await assert.rejects(P.updateProject('TopId', pj => { pj.top = '../../x'; }), { status: 400, message: /invalid top module name/ });
  // identifiers, an empty name (no top yet) and a missing one are fine
  for (const body of [{ ...base, top: 'Top_1', simTop: '_tb' }, { ...base, top: '', simTop: '' }, { ...base, top: null, simTop: undefined }]) {
    const r = await call('PUT', '/projects/TopId', body);
    assert.equal(r.status, 200, JSON.stringify(body));
  }
  // the check bypassed (silinx.json written by hand): the routes that build a path from the top answer 400,
  // and tell nothing about a path outside the project
  const outside = path.join(tmp, 'outside');
  await fs.mkdir(outside, { recursive: true });
  await fs.writeFile(path.join(outside, 'leak.bit'), 'not a bitstream');
  const top = path.relative(path.join(dir, 'build'), path.join(outside, 'leak')).split(path.sep).join('/');
  assert.ok(top.startsWith('../'), top);
  await fs.writeFile(path.join(dir, 'silinx.json'), JSON.stringify({ ...base, top }));
  await fs.mkdir(path.join(dir, 'build'), { recursive: true });
  for (const [method, url, body] of [['GET', '/projects/TopId/bitinfo'], ['GET', '/projects/TopId/fpga-view'], ['GET', '/projects/TopId/reports'],
    ['POST', '/program', { project: 'TopId' }], ['POST', '/prom', { project: 'TopId', op: 'program' }], ['POST', '/projects/TopId/implement', {}]]) {
    const r = await call(method, url, body);
    assert.equal(r.status, 400, `${method} ${url}`);
    assert.deepEqual(r.body, { error: `invalid top module name '${top}'` }, `${method} ${url}`);
  }
  // the imports (a .xise, a zip's silinx.json) go through the same check
  await fs.writeFile(path.join(dir, 'silinx.json'), JSON.stringify(base));
  const evilXise = XISE.replace('xil_pn:value="Architecture|top|rtl"', 'xil_pn:value="Module|../../x"');
  await fs.writeFile(path.join(dir, 'TopId.xise'), evilXise);
  let r = await call('POST', '/projects/TopId/sync-xise', { direction: 'import' });
  assert.deepEqual([r.status, r.body.error], [400, "invalid top module name '../../x' (a letter or _, then letters, digits and _)"]);
  r = await call('POST', '/projects/import-xise', { name: 'TopId2', xise: evilXise, files: {} });
  assert.deepEqual([r.status, r.body.error], [400, "invalid top module name '../../x' (a letter or _, then letters, digits and _)"]);
  r = await call('POST', '/projects/import-zip?name=TopId3', new Uint8Array(await zip([{ path: 'silinx.json', data: JSON.stringify({ ...base, top: '../../x' }) }])));
  assert.deepEqual([r.status, r.body.error], [400, "invalid top module name '../../x' (a letter or _, then letters, digits and _)"]);
  assert.equal((await call('DELETE', '/projects/TopId')).status, 200);
});

test('security: every API response says Cache-Control: no-store (#1434)', async () => {
  assert.equal((await call('POST', '/projects', { name: 'NoStore' })).status, 200);
  await call('PUT', '/projects/NoStore/file?path=xc3s250e/src/a.vhd', 'entity a is end;\n');
  for (const [method, url, body, status] of [
    ['GET', '/projects', undefined, 200], ['GET', '/projects/NoStore', undefined, 200], ['GET', '/devices', undefined, 200],
    ['GET', '/projects/NoStore/file?path=xc3s250e/src/a.vhd', undefined, 200],   // a project's text (text/plain)
    ['GET', '/projects/NoStore/export.xise', undefined, 200], ['GET', '/projects/NoStore/export.zip', undefined, 200],
    ['GET', '/projects/Nope', undefined, 404], ['PUT', '/projects/NoStore', [], 400], ['GET', '/projects/NoStore/bitinfo', undefined, 200],
  ]) {
    const r = await call(method, url, body);
    assert.equal(r.status, status, `${method} ${url}`);
    assert.equal(r.headers.get('cache-control'), 'no-store', `${method} ${url}`);
  }
  const r = await app.raw('GET', '/api/projects', { headers: { host: 'evil.example' } });
  assert.deepEqual([r.status, r.headers['cache-control']], [403, 'no-store'], 'a refused request too');
  // the static files are not the API: cached as express.static says
  assert.equal((await app.raw('GET', '/', { headers: { host: 'localhost' } })).headers['cache-control'], 'public, max-age=0');
  assert.equal((await call('DELETE', '/projects/NoStore')).status, 200);
});

test('security: the client sends the token in a header only, never in an address (#479)', async () => {
  // a token in a URL stays in the browser's history and in proxies' logs: the downloads fetch with the header too
  const js = await fs.readFile(path.join(HERE, '..', 'web', 'js', 'api.js'), 'utf8');
  assert.doesNotMatch(js, /[?&]token=/, 'a token in a query string');
  assert.doesNotMatch(js, /exportXiseUrl/);
  assert.match(js, /'X-Silinx-Token': TOKEN/);
});

test('client: a file is renamed by the server\'s rename operation only, no copy-and-delete fallback (#489)', async () => {
  // client and server ship together: the fallback for an older server without /rename was dead code
  const js = await fs.readFile(path.join(HERE, '..', 'web', 'js', 'api.js'), 'utf8');
  assert.match(js, /^  renameFile: \(name, from, to\) => req\('POST', `\/api\/projects\/\$\{enc\(name\)\}\/rename`, \{ from, to \}\),$/m);
  assert.doesNotMatch(js, /unsupported|older server/);
});

test('security: foreign Host headers and cross-origin writes are refused', async () => {
  const port = app.port;
  let r = await app.raw('GET', '/api/projects', { headers: { host: `evil.example:${port}` } });
  assert.equal(r.status, 403);
  assert.deepEqual(r.body, { error: 'forbidden host' });
  for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`, 'LOCALHOST']) {
    r = await app.raw('GET', '/api/projects', { headers: { host } });
    assert.equal(r.status, 200, host);
  }
  // no Host header at all (HTTP/1.0 style) is accepted
  r = await app.raw('GET', '/api/templates', { headers: { host: '' } });
  assert.equal(r.status, 200);
  // the page's files and the downloads on first use are guarded too (#8717: a page rebinding its name to 127.0.0.1)
  for (const url of ['/', '/core/version.js', '/vendor/micropython-jspi/micropython.mjs', '/vendor/rp2040/x.uf2', '/vendor/nextpnr-ice40/x.js']) {
    r = await app.raw('GET', url, { headers: { host: 'evil.example' } });
    assert.equal(r.status, 403, url);
    assert.deepEqual(r.body, { error: 'forbidden host' }, url);
  }
  r = await app.raw('GET', '/', { headers: { host: `localhost:${port}` } });
  assert.equal(r.status, 200);

  const body = JSON.stringify({ name: 'Evil' });
  const json = { 'content-type': 'application/json' };
  r = await app.raw('POST', '/api/projects', { headers: { ...json, origin: 'http://evil.example' }, body });
  assert.equal(r.status, 403);
  assert.deepEqual(r.body, { error: 'cross-origin request refused' });
  r = await app.raw('POST', '/api/projects', { headers: { ...json, origin: 'not a url' }, body });
  assert.equal(r.status, 403);
  r = await app.raw('DELETE', '/api/projects/Alpha', { headers: { origin: `http://localhost:${port + 1}` } });
  assert.equal(r.status, 403);
  r = await app.raw('PUT', '/api/toolchain', { headers: { ...json, origin: 'null' }, body: '{"mode":"docker"}' });
  assert.equal(r.status, 403);
  assert.ok(!fss.existsSync(path.join(P.workspaceDir(), 'Evil')));
  // GET with a foreign Origin is a read: allowed (same-origin policy protects the response)
  r = await app.raw('GET', '/api/projects', { headers: { origin: 'http://evil.example' } });
  assert.equal(r.status, 200);
  // a request the browser marks as made by another site's page: refused, a GET too (export.xise
  // writes a file, GET /toolchain starts docker); the app's own requests are same-origin
  r = await app.raw('GET', '/api/projects/Alpha/export.xise', { headers: { 'sec-fetch-site': 'cross-site' } });
  assert.deepEqual([r.status, r.body], [403, { error: 'cross-site request refused' }]);
  // (#4739: a page of the same site, another port of this computer, is another origin: refused as cross-site)
  r = await app.raw('GET', '/api/templates', { headers: { 'sec-fetch-site': 'same-site' } });
  assert.deepEqual([r.status, r.body], [403, { error: 'cross-site request refused' }]);
  for (const site of ['same-origin', 'none'])
    assert.equal((await app.raw('GET', '/api/templates', { headers: { 'sec-fetch-site': site } })).status, 200, site);
  // same origin write: allowed
  r = await app.raw('POST', '/api/projects', { headers: { ...json, origin: app.origin }, body: JSON.stringify({ name: 'SameOrigin' }) });
  assert.equal(r.status, 200);
});

test('security: bound to another address than loopback, the API needs the token (a local client too, #2564)', async () => {
  const { createApp } = await import('../server/server.js');
  await assert.rejects(createApp({ host: '0.0.0.0' }), /needs a token/);
  const token = 'k'.repeat(24);
  const any = await startApp({ host: '0.0.0.0', token });
  try {
    const refused = { error: 'this Silinx server needs its token: open the URL it printed at start-up' };
    // another name for this machine (another computer, or a page rebinding its name): the token is needed
    let r = await any.raw('GET', '/api/templates', { headers: { host: 'fpga-lab.local:8642' } });
    assert.equal(r.status, 403);
    assert.deepEqual(r.body, refused);
    assert.equal((await any.raw('GET', '/api/templates', { headers: { host: 'fpga-lab.local:8642', 'x-silinx-token': token } })).status, 200);
    assert.equal((await any.raw('GET', '/api/templates', { headers: { host: 'fpga-lab.local:8642', 'x-silinx-token': 'j'.repeat(24) } })).status, 403);
    assert.equal((await any.raw('GET', '/api/templates', { headers: { host: 'fpga-lab.local:8642', 'x-silinx-token': 'short' } })).status, 403);
    // never ?token= (#3045: an address stays in the browser's history and in proxies' logs), the download links
    // (export.xise, export.zip) too: the page sends the header
    assert.equal((await call('POST', '/projects', { name: 'Tok' })).status, 200);
    for (const url of [`/api/projects/Tok/export.xise?token=${token}`, `/api/projects/Tok/export.zip?token=${token}`, `/api/projects/Tok/export.zip?kind=silinx&token=${token}`]) {
      r = await any.raw('GET', url, { headers: { host: 'fpga-lab.local' } });
      assert.deepEqual([r.status, r.body], [403, refused], url);
      assert.equal(r.headers['cache-control'], 'no-store');
    }
    for (const url of [`/api/projects/Tok/export.xise`, `/api/projects/Tok/export.zip`, `/api/projects/Tok/export.zip?kind=silinx`]) {
      r = await any.raw('GET', url, { headers: { host: 'fpga-lab.local', 'x-silinx-token': token } });
      assert.equal(r.status, 200, url);
      assert.match(r.headers['content-disposition'], /^attachment; filename=Tok/);
      assert.equal(r.headers['cache-control'], 'no-store');
    }
    for (const url of [`/api/templates?token=${token}`, `/api/projects/Tok?token=${token}`, `/api/projects/Tok/file?path=silinx.json&token=${token}`, `/api/projects/Tok/exports.zip?token=${token}`, `/api/projects/Tok/export.zip/x?token=${token}`]) {
      r = await any.raw('GET', url, { headers: { host: 'fpga-lab.local' } });
      assert.deepEqual([r.status, r.body], [403, refused], url);
      assert.equal(r.headers['cache-control'], 'no-store');
    }
    r = await any.raw('PUT', `/api/toolchain?token=${token}`, { headers: { host: 'fpga-lab.local', 'content-type': 'application/json' }, body: '{"mode":"silinx"}' });
    assert.deepEqual([r.status, r.body], [403, refused]);
    r = await any.raw('DELETE', `/api/projects/Tok?token=${token}`, { headers: { host: 'fpga-lab.local' } });
    assert.deepEqual([r.status, r.body], [403, refused]);
    assert.equal((await any.raw('GET', `/api/projects/Tok/export.zip`, { headers: { host: 'fpga-lab.local', 'x-silinx-token': token } })).status, 200, 'the header everywhere');
    // this machine's own requests too (a loopback client, a local Host: another user of this computer, #2564)
    assert.deepEqual([(r = await any.raw('GET', '/api/templates', { headers: { host: 'localhost:8642' } })).status, r.body], [403, refused]);
    assert.equal((await any.raw('GET', '/api/templates', { headers: { host: 'localhost:8642', 'x-silinx-token': token } })).status, 200);
    // cross-origin writes are still refused, token or not
    assert.equal((await any.raw('POST', '/api/projects', { headers: { host: 'fpga-lab.local', 'x-silinx-token': token, origin: 'http://evil.example', 'content-type': 'application/json' }, body: '{}' })).status, 403);
    // the static UI is not guarded (it holds no data): the token comes in the address
    assert.equal((await any.raw('GET', '/', { headers: { host: 'fpga-lab.local' } })).status, 200);
  } finally { await any.close(); await call('DELETE', '/projects/Tok'); }
  const named = await startApp({ host: 'FPGA-Box', token });
  try {
    assert.equal((await named.raw('GET', '/api/templates', { headers: { host: 'fpga-box:8642' } })).status, 403);
    assert.equal((await named.raw('GET', '/api/templates', { headers: { host: 'fpga-box:8642', 'x-silinx-token': token } })).status, 200);
    assert.equal((await named.raw('GET', '/api/templates', { headers: { host: 'localhost' } })).status, 403);
  } finally { await named.close(); }
});

test('#4739 serve on another address than loopback over plain HTTP: refused, nothing listening; accepted with insecureHttp or TLS', async () => {
  const { startServer, exposedRefusal } = await import('../server/server.js');
  for (const host of ['0.0.0.0', '::', '192.0.2.7'])
    await assert.rejects(startServer({ port: 0, host }), { code: 'SILINX_EXPOSED_HTTP', message: exposedRefusal(host) });
  assert.equal(exposedRefusal('0.0.0.0'), 'serve --host 0.0.0.0: other computers would reach this server over plain HTTP, and its token, which gives '
    + 'the whole server, would cross the network unencrypted. Give a certificate (--tls-cert <file.pem> --tls-key <file.pem>), or add '
    + '--insecure-http to accept it (a network you trust)');
  for (const host of ['127.0.0.1', 'localhost', '::1', '[::1]', '127.1.2.3', '::ffff:127.0.0.1', 'LOCALHOST']) assert.equal(exposedRefusal(host), null, host);
  // a name that only starts with 127. is no loopback address: it resolves wherever its owner says (#8720)
  for (const host of ['127.evil.example', '127.0.0.1.nip.io', '127.0.0.1.', '127.0.0.256', '::ffff:192.0.2.7'])
    assert.equal(exposedRefusal(host), exposedRefusal('0.0.0.0').replace('0.0.0.0', host), host);
  assert.equal(exposedRefusal('0.0.0.0', { insecureHttp: true }), null);
  assert.equal(exposedRefusal('0.0.0.0', { tls: { cert: 'c', key: 'k' } }), null);
});

test('#4739 serve over HTTPS (tls: a certificate and its key): the addresses printed are https, the API answers with its token', { skip: !hasOpenssl() }, async () => {
  const { startServer } = await import('../server/server.js');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silinx-tls-'));
  const { execFileSync } = await import('node:child_process');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem')], { stdio: 'ignore' });
  const tls = { cert: fss.readFileSync(path.join(dir, 'cert.pem')), key: fss.readFileSync(path.join(dir, 'key.pem')) };
  const out = [], log = console.log;
  console.log = (...a) => out.push(a.join(' '));
  let srv;
  try { srv = await startServer({ port: 0, host: '0.0.0.0', tls }); } finally { console.log = log; }
  try {
    const port = srv.address().port;
    assert.equal(srv.silinxUrl, `https://127.0.0.1:${port}/#token=${srv.silinxToken}`);
    assert.match(out.join('\n'), new RegExp(`Silinx running at https://0\\.0\\.0\\.0:0`));
    assert.ok(out.some(l => l.trim() === `https://<this computer>:${port}/#token=${srv.silinxToken}`));
    assert.ok(!out.some(l => /plain HTTP/.test(l)));
    const https = await import('node:https');
    const get = headers => new Promise((resolve, reject) => https.get({ host: '127.0.0.1', port, path: '/api/templates', ca: tls.cert, servername: 'localhost', headers },
      r => { r.resume(); resolve(r.statusCode); }).on('error', reject));
    assert.equal(await get({}), 403);
    assert.equal(await get({ 'X-Silinx-Token': srv.silinxToken }), 200);
    assert.ok(srv.listeners('upgrade').length > 0, 'the relay of shared projects on the HTTPS server too');
  } finally { await new Promise(r => srv.close(r)); await fs.rm(dir, { recursive: true, force: true }); }
});

test('security: serve on 0.0.0.0 makes a token at every start and prints the address with it', async () => {
  const { startServer } = await import('../server/server.js');
  const out = [], log = console.log;
  console.log = (...a) => out.push(a.join(' '));
  let srv;
  try { srv = await startServer({ port: 0, host: '0.0.0.0', insecureHttp: true }); } finally { console.log = log; }
  try {
    assert.match(srv.silinxToken, /^[\w-]{24}$/);
    assert.match(out.join('\n'), /WARNING: listening on 0\.0\.0\.0, not only on this machine/);
    assert.ok(out.some(l => l.endsWith(`/#token=${srv.silinxToken}`)));
  } finally { await new Promise(r => srv.close(r)); }
  // on loopback too (#2564): a token at every start, no warning; the address to open says it, and the
  // API refuses a request without it (another user of this computer reaches 127.0.0.1 as well)
  const { tokenFile } = await import('../server/server.js');
  const seen = [];
  for (let i = 0; i < 2; i++) {
    out.length = 0;
    console.log = (...a) => out.push(a.join(' '));
    try { srv = await startServer({ port: 0, host: '127.0.0.1' }); } finally { console.log = log; }
    const port = srv.address().port, file = tokenFile(port);
    try {
      assert.match(srv.silinxToken, /^[\w-]{24}$/);
      seen.push(srv.silinxToken);
      assert.equal(srv.silinxUrl, `http://127.0.0.1:${port}/#token=${srv.silinxToken}`);
      assert.deepEqual(out.slice(1), [`Open it at ${srv.silinxUrl}`]);
      assert.ok(!out.some(l => /WARNING/.test(l)));
      const r = await fetch(`http://127.0.0.1:${port}/api/projects`);
      assert.deepEqual([r.status, await r.json()], [403, { error: 'this Silinx server needs its token: open the URL it printed at start-up' }]);
      assert.equal((await fetch(`http://127.0.0.1:${port}/api/projects`, { headers: { 'X-Silinx-Token': srv.silinxToken } })).status, 200);
      // the file a second launch reads: the token, for its owner only, gone when the server stops
      assert.equal(await fs.readFile(file, 'utf8'), srv.silinxToken);
      if (process.platform !== 'win32') assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
    } finally { await new Promise(r => srv.close(r)); }
    assert.ok(!fss.existsSync(file));
  }
  assert.notEqual(seen[0], seen[1], 'a new token at every start');
});

test('pages carry a Content-Security-Policy: scripts only from the server and the page\'s own inline ones', async () => {
  const crypto = await import('node:crypto');
  const r = await fetch(app.origin + '/');
  const csp = r.headers.get('content-security-policy');
  assert.ok(csp, 'GET / has a CSP');
  const dir = Object.fromEntries(csp.split(/;\s*/).map(d => { const [k, ...v] = d.split(' '); return [k, v]; }));
  assert.deepEqual(dir['object-src'], ["'none'"]);
  assert.deepEqual(dir['frame-ancestors'], ["'none'"]);
  assert.deepEqual(dir['base-uri'], ["'none'"]);
  // no inline script but the page's own (by hash); no 'unsafe-eval' (#4741: the compiled simulator runs in Try it's
  // worker, started from its file, which the server sends with a policy of its own, #7168; the Board Emulator's before, #8051)
  assert.ok(!dir['script-src'].includes("'unsafe-inline'"));
  assert.deepEqual(dir['script-src'].filter(x => !x.startsWith("'sha256-")), ["'self'", "'wasm-unsafe-eval'"]);
  const worker = await fetch(`${app.origin}/js/bench-worker.js`);
  assert.deepEqual([worker.status, worker.headers.get('content-security-policy')], [200, workerCsp()]);
  // every inline script of index.html is allowed by its hash, nothing else inline
  const html = await r.text();
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  assert.ok(inline.length >= 2);
  assert.deepEqual(dir['script-src'].filter(x => x.startsWith("'sha256-")).sort(), inline.sort());
  assert.ok(fss.readdirSync(path.join(HERE, '..', 'web')).filter(f => f.endsWith('.html')).length > 1);
  for (const page of ['/index.html', '/asm-demo.html']) assert.match((await fetch(app.origin + page)).headers.get('content-security-policy') || '', /script-src 'self'/, page);
  // #6926: style sheets of the server and the page's own inline ones (by hash), no 'unsafe-inline' but for style="…"
  // attributes; Trusted Types enforced (the policy silinx alone, #7168)
  assert.deepEqual([dir['style-src'], dir['style-src-attr']], [["'self'"], ["'unsafe-inline'"]], 'index.html has no inline <style>');
  const demo = await fetch(app.origin + '/asm-demo.html'), demoHtml = await demo.text();
  const styles = [...new Set([...demoHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`))];
  assert.ok(styles.length >= 1);
  // (its directive compared as text, not through a RegExp built of the hashes, #7295)
  assert.deepEqual(demo.headers.get('content-security-policy').split(/;\s*/).filter(d => d.startsWith('style-src ')), [`style-src 'self' ${styles.join(' ')}`]);
  assert.deepEqual([dir['require-trusted-types-for'], dir['trusted-types']], [["'script'"], ['silinx']]);
  assert.equal(r.headers.get('content-security-policy-report-only'), null, 'no longer reported only');
  for (const page of ['/asm-demo.html', '/schematic-demo.html']) assert.match((await fetch(app.origin + page)).headers.get('content-security-policy'), /; require-trusted-types-for 'script'; trusted-types silinx$/, page);
  // #1236: every response (a page, a script, the API, an error) typed as it says, no referrer, no X-Powered-By
  for (const u of ['/', '/js/app.js', '/api/templates', '/api/projects/Nope']) {
    const h = (await fetch(app.origin + u)).headers;
    assert.equal(h.get('x-content-type-options'), 'nosniff', u);
    assert.equal(h.get('referrer-policy'), 'no-referrer', u);
    assert.equal(h.get('x-powered-by'), null, u);
    // (#5648: the page cross-origin isolated, its workers given SharedArrayBuffer)
    assert.deepEqual([h.get('cross-origin-opener-policy'), h.get('cross-origin-embedder-policy')], ['same-origin', 'require-corp'], u);
  }
  // not on the API nor a path outside web/; web/'s scripts their Workers' (#7168)
  assert.equal((await fetch(app.origin + '/api/templates')).headers.get('content-security-policy'), null);
  assert.equal((await fetch(app.origin + '/js/app.js')).headers.get('content-security-policy'), workerCsp());
  const { pageCsp } = await import('../server/server.js');
  assert.equal(pageCsp(path.join(HERE, '..', 'README.md')), null);
  assert.equal(pageCsp(path.join(HERE, '..', 'web', '..', 'docs', 'x.html')), null);
});

test('static files: the web UI and the shared core modules are served', async () => {
  let r = await fetch(app.origin + '/');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<html/i);
  r = await fetch(app.origin + '/core/zip.js');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /export async function createZip/);
  // the HDL front end's package (silinx-hdl, #1710): core/'s old path re-exports it, the browser fetches both
  r = await fetch(app.origin + '/core/vhdl/parser.js');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /^export \* from '\.\.\/\.\.\/packages\/silinx-hdl\/src\/vhdl\/parser\.js';$/m);
  r = await fetch(app.origin + '/packages/silinx-hdl/src/vhdl/parser.js');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /javascript/);
  assert.match(await r.text(), /export function parse\(/);
  assert.equal((await fetch(app.origin + '/packages/silinx-hdl/package.json')).status, 404);
  assert.equal((await fetch(app.origin + '/api/no-such-route')).status, 404);
});

test('static files outside web/: the app\'s assets only, with a CSP that runs nothing; no package\'s document nor a folder\'s index (#4172)', async () => {
  const { ASSET_CSP } = await import('../server/server.js');
  assert.equal(ASSET_CSP, "default-src 'none'; sandbox");
  // a package's test page (lib0's ships one): not served, however its name is spelt
  assert.ok(fss.existsSync(path.join(HERE, '..', 'node_modules/lib0/test.html')));
  for (const u of ['/vendor/npm/lib0/test.html', '/vendor/npm/lib0/test%2Ehtml', '/vendor/npm/lib0/TEST.HTML', '/vendor/npm/lib0/', '/vendor/npm/lib0',
    '/core/', '/vendor/yowasp-yosys/', '/packages/silinx-fpga/src/']) {
    const r = await fetch(app.origin + u, { redirect: 'manual' });
    assert.equal(r.status, 404, u);
    assert.doesNotMatch(await r.text(), /<script/i, u);
  }
  // the app's scripts and data: served as before; the data with the CSP, the scripts without (ELK's worker runs under its
  // script's response's CSP), never sniffed into a page
  for (const [u, type, csp] of [['/vendor/npm/lib0/array.js', /javascript/, null], ['/core/zip.js', /javascript/, null],
    ['/packages/silinx-hdl/src/vhdl/parser.js', /javascript/, null], ['/vendor/elk/elk-worker.min.js', /javascript/, null],
    ['/vendor/yowasp-yosys/package.json', /json/, ASSET_CSP], ['/vendor/npm/lib0/README.md', /markdown/, ASSET_CSP], ['/vendor/npm/lib0/array.d.ts', /./, ASSET_CSP]]) {
    const r = await fetch(app.origin + u);
    assert.equal(r.status, 200, u);
    assert.match(r.headers.get('content-type'), type, u);
    assert.equal(r.headers.get('content-security-policy'), csp, u);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', u);
  }
  // web/'s pages keep theirs, its scripts their Workers' (#7168: a module's own CSP does not apply to the page)
  assert.match((await fetch(app.origin + '/')).headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(app.origin + '/js/app.js')).headers.get('content-security-policy'), workerCsp());
});

test('#5484 the PIC24 emulator\'s code (packages/silinx-pic24/src): its .js files, as the other packages\'; nothing else, no traversal out of it', async () => {
  const http = await import('node:http');
  // (a raw path: fetch would resolve the dots itself)
  const raw = (p) => new Promise((ok, no) => { const u = new URL(app.origin); http.get({ host: u.hostname, port: u.port, path: p }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no); });
  const r = await fetch(app.origin + '/packages/silinx-pic24/src/index.js');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /javascript/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('content-security-policy'), null);
  assert.match(await r.text(), /export \{ Pic24Node \}/);
  for (const p of ['/packages/silinx-pic24/src/../package.json', '/packages/silinx-pic24/src/%2e%2e/package.json', '/packages/silinx-pic24/src/%2E%2E%2Fpackage.json',
    '/packages/silinx-pic24/src/..%2f..%2fpackage.json', '/packages/silinx-pic24/src/../../../server/server.js', '/packages/silinx-pic24/src/%2e%2e/%2e%2e/%2e%2e/core/zip.js',
    '/packages/silinx-pic24/src/', '/packages/silinx-pic24/src', '/packages/silinx-pic24/README.md', '/packages/silinx-pic24/package.json', '/packages/silinx-pic24/src/index.js.map',
    '/packages/silinx-pic24/src/.hidden.js']) {
    const code = await raw(p);
    assert.ok(code === 404 || code === 403, `${p}: ${code}`);
  }
  // (the mid-range PIC's folder, #5506: its files served, no climb out of it)
  assert.equal(await raw('/packages/silinx-pic24/src/pic16/index.js'), 200);
  for (const p of ['/packages/silinx-pic24/src/pic16/../../package.json', '/packages/silinx-pic24/src/pic16/%2e%2e/%2e%2e/package.json', '/packages/silinx-pic24/src/pic16/..%2f..%2f..%2f..%2fcore/zip.js', '/packages/silinx-pic24/src/pic16/', '/packages/silinx-pic24/src/pic16']) {
    const code = await raw(p);
    assert.ok(code === 404 || code === 403, `${p}: ${code}`);
  }
  // (no link out of the folder, at any depth: every entry a folder or a plain .js file, a link neither)
  const plain = (dir) => {
    for (const f of fss.readdirSync(dir, { withFileTypes: true })) {
      if (f.isDirectory()) plain(path.join(dir, f.name));
      else assert.ok(f.isFile() && f.name.endsWith('.js'), path.join(dir, f.name));
    }
  };
  plain(path.join(HERE, '..', 'packages/silinx-pic24/src'));
});

// ------------------------------------------------------------------------------------------------
// .xise
// ------------------------------------------------------------------------------------------------

const XISE = `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<project xmlns="http://www.xilinx.com/XMLSchema" xmlns:xil_pn="http://www.xilinx.com/XMLSchema">
  <files>
    <file xil_pn:name="rtl/top.vhd" xil_pn:type="FILE_VHDL">
      <association xil_pn:name="BehavioralSimulation" xil_pn:seqID="1"/>
      <association xil_pn:name="Implementation" xil_pn:seqID="1"/>
    </file>
    <file xil_pn:name="..\\shared\\util.v" xil_pn:type="FILE_VERILOG">
      <association xil_pn:name="Implementation" xil_pn:seqID="2"/>
    </file>
    <file xil_pn:name="C:\\work\\tb.vhd" xil_pn:type="FILE_VHDL">
      <association xil_pn:name="BehavioralSimulation" xil_pn:seqID="3"/>
    </file>
    <file xil_pn:name="ipcore_dir/fifo.xco" xil_pn:type="FILE_COREGEN"/>
    <file xil_pn:name="board.ucf" xil_pn:type="FILE_UCF">
      <association xil_pn:name="Implementation" xil_pn:seqID="0"/>
    </file>
  </files>
  <properties>
    <property xil_pn:name="Device" xil_pn:value="xc3s500e" xil_pn:valueState="non-default"/>
    <property xil_pn:name="Device Family" xil_pn:value="Spartan3E" xil_pn:valueState="non-default"/>
    <property xil_pn:name="Package" xil_pn:value="fg320" xil_pn:valueState="non-default"/>
    <property xil_pn:name="Speed Grade" xil_pn:value="5" xil_pn:valueState="non-default"/>
    <property xil_pn:name="Implementation Top" xil_pn:value="Architecture|top|rtl" xil_pn:valueState="non-default"/>
    <property xil_pn:name="PROP_BehavioralSimTop" xil_pn:value="Architecture|tb|beh" xil_pn:valueState="non-default"/>
    <property xil_pn:name="Optimization Goal" xil_pn:value="Area" xil_pn:valueState="non-default"/>
    <property xil_pn:name="Optimization Effort" xil_pn:value="High" xil_pn:valueState="non-default"/>
    <property xil_pn:name="FPGA Start-Up Clock" xil_pn:value="User Clock" xil_pn:valueState="non-default"/>
  </properties>
</project>
`;
const TOP_VHD = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port(a : in std_logic; y : out std_logic); end top;\narchitecture rtl of top is begin y <= a; end rtl;\n';

// the .xise's CORE Generator IP: every ISE import of XISE warns it, a test alone too (#8859)
const WARN_XCO = 'ipcore_dir/fifo.xco: CORE Generator IP (.xco) is not converted by Silinx and was left out of the project (the file itself is kept in the project folder when importing a .zip)';
test('xise: import with provided / missing files (unsafe paths mapped into the project), export, sync', async () => {
  let r = await call('POST', '/projects/import-xise', { name: 'X1', xise: XISE, files: { 'rtl/top.vhd': TOP_VHD, 'util.v': 'module util; endmodule\n', 'board.ucf': 'NET "a" LOC = "P1";\n' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const pj = r.body.project;
  assert.deepEqual(pj.files, [
    { path: 'rtl/top.vhd', lang: 'vhdl', role: 'design' },
    { path: 'src/util.v', lang: 'verilog', role: 'impl' },   // only Implementation in the .xise: implementation only
    { path: 'sim/tb.vhd', lang: 'vhdl', role: 'sim' },
  ]);
  assert.deepEqual(r.body.missing, ['C:/work/tb.vhd']);
  assert.deepEqual(r.body.warnings, [WARN_XCO]);
  assert.deepEqual(pj.device, { family: 'spartan3e', part: 'xc3s500e', package: 'fg320', speed: '-5' });
  assert.deepEqual(pj.impl, { optMode: 'Area', optLevel: 2, startupClk: 'UserClk' });
  assert.equal(pj.top, 'top');
  assert.equal(pj.simTop, 'tb');
  assert.equal(pj.constraints, 'board.ucf');
  assert.equal(await P.readFile('X1', 'src/util.v'), 'module util; endmodule\n');
  assert.equal(await P.readFile('X1', 'board.ucf'), 'NET "a" LOC = "P1";\n');

  // errors
  for (const [body, status, re] of [
    [{ xise: XISE }, 400, /missing project name/],
    [{ name: 'X2' }, 400, /missing xise text/],
    [{ name: 'X2', xise: '   ' }, 400, /missing xise text/],
    [{ name: 'X2', xise: '<nothing/>' }, 400, /not an ISE .xise project file/],
    [{ name: 'X1', xise: XISE }, 409, /already exists/],
    [{ name: '9bad', xise: XISE }, 400, /invalid project name/],
  ]) {
    r = await call('POST', '/projects/import-xise', body);
    assert.equal(r.status, status, JSON.stringify(body));
    assert.match(r.body.error, re);
  }
  // the import gate (#2830): an XXE .xise refused, a file of a name that leaves the project or holds a script left out
  r = await call('POST', '/projects/import-xise', { name: 'Xg1', xise: `<?xml version="1.0"?><!DOCTYPE p [<!ENTITY x SYSTEM "file:///etc/passwd">]>${XISE.replace(/^<\?xml[^>]*\?>/, '')}`, files: {} });
  assert.deepEqual([r.status, r.body.error], [400, 'the .xise: XML with a DTD (<!DOCTYPE>): external entities and entity expansion are not accepted']);
  assert.equal((await call('GET', '/projects/Xg1')).status, 404);
  r = await call('POST', '/projects/import-xise', { name: 'Xg2', xise: XISE, files: { 'rtl/top.vhd': TOP_VHD, '../../util.v': 'module util; endmodule\n', 'board<script>.ucf': 'x' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.warnings, ["../../util.v: not imported: path leaves the project ('..')", 'board<script>.ucf: not imported: character not allowed in a name (< > : " | ? *): \'board<script>.ucf\'', WARN_XCO]);
  assert.deepEqual(r.body.missing, ['../shared/util.v', 'C:/work/tb.vhd', 'board.ucf']);
  // no files object at all: everything is missing, constraints default stays when the .xise has none
  r = await call('POST', '/projects/import-xise', { name: 'X3', xise: XISE.replace(/<file xil_pn:name="board.ucf"[\s\S]*?<\/file>/, ''), files: 'nope' });
  assert.equal(r.status, 200);
  assert.equal(r.body.missing.length, 3);
  assert.equal(r.body.project.constraints, 'constraints/top.ucf');

  // export.xise: sent as an attachment, and nothing written into the project (#1432: a GET changes no
  // file; sync-xise writes the .xise on request)
  const treeBefore = (await call('GET', '/projects/X1')).body.fileTree;
  r = await call('GET', '/projects/X1/export.xise');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/xml/);
  // Express 5 (content-disposition 2): a token filename is not quoted (#350)
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename=X1.xise');
  assert.match(r.body, /xil_pn:name="Implementation Top" xil_pn:value="Architecture\|top\|rtl"/);
  assert.match(r.body, /xil_pn:name="FPGA Start-Up Clock" xil_pn:value="User Clock"/);
  assert.equal(fss.existsSync(path.join(P.projectDir('X1'), 'X1.xise')), false, 'the GET wrote no .xise');
  assert.deepEqual((await call('GET', '/projects/X1')).body.fileTree, treeBefore, 'the project\'s files unchanged');
  // the same XML the sync writes on request
  r = await call('POST', '/projects/X1/sync-xise', { direction: 'export' });
  assert.equal(r.status, 200);
  assert.equal(await fs.readFile(path.join(P.projectDir('X1'), 'X1.xise'), 'utf8'), (await call('GET', '/projects/X1/export.xise')).body);
  // (#4276) X3's constraints file, not there: not listed, by the GET and by the sync; X1's board.ucf, there: listed
  assert.match((await call('GET', '/projects/X1/export.xise')).body, /<file xil_pn:name="board\.ucf" xil_pn:type="FILE_UCF">/);
  assert.doesNotMatch((await call('GET', '/projects/X3/export.xise')).body, /FILE_UCF/);
  assert.equal((await call('POST', '/projects/X3/sync-xise', { direction: 'export' })).status, 200);
  assert.doesNotMatch(await fs.readFile(path.join(P.projectDir('X3'), 'X3.xise'), 'utf8'), /FILE_UCF/);
  assert.equal((await call('GET', '/projects/Nope/export.xise')).status, 404);
});

test('xise sync: auto picks the newer side, explicit import/export, unsafe paths skipped, errors', async () => {
  await call('POST', '/projects', { name: 'Sy' });
  await call('PUT', '/projects/Sy/file?path=src/top.vhd', TOP_VHD);
  await P.updateProject('Sy', pj => { pj.top = 'top'; });
  const dir = P.projectDir('Sy');
  const xfile = path.join(dir, 'Sy.xise');
  let r = await call('POST', '/projects/Sy/sync-xise', { direction: 'import' });
  assert.equal(r.status, 404);
  assert.match(r.body.error, /Sy.xise not found/);
  r = await call('POST', '/projects/Sy/sync-xise', {});   // auto, no .xise yet -> export
  assert.equal(r.body.direction, 'export');
  assert.equal(r.body.file, xfile);
  assert.ok(fss.existsSync(xfile));
  // older .xise -> export again
  const past = new Date(Date.now() - 60_000);
  await fs.utimes(xfile, past, past);
  r = await call('POST', '/projects/Sy/sync-xise');
  assert.equal(r.body.direction, 'export');
  // the .xise edited in ISE (newer) -> import
  await fs.writeFile(xfile, XISE);
  const future = new Date(Date.now() + 60_000);
  await fs.utimes(xfile, future, future);
  r = await call('POST', '/projects/Sy/sync-xise', { direction: 'auto' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.direction, 'import');
  assert.deepEqual(r.body.skipped, ['../shared/util.v', 'C:/work/tb.vhd']);
  assert.deepEqual(r.body.project.files.map(f => f.path), ['rtl/top.vhd']);
  assert.equal(r.body.project.device.part, 'xc3s500e');
  assert.equal(r.body.project.constraints, 'board.ucf');
  assert.ok(r.body.warnings.some(w => /fifo.xco/.test(w)));
  // constraints outside the project and an .xise without device / top keep the current values
  await fs.writeFile(xfile, '<project><files><file xil_pn:name="../x.ucf" xil_pn:type="FILE_UCF"/></files></project>');
  r = await call('POST', '/projects/Sy/sync-xise', { direction: 'import' });
  assert.equal(r.body.project.constraints, 'board.ucf');
  // #1236: an absolute constraints path (POSIX or a Windows drive) is outside the project too
  for (const ucf of ['/etc/x.ucf', 'C:/work/x.ucf', 'C:\\work\\x.ucf']) {
    await fs.writeFile(xfile, `<project><files><file xil_pn:name="${ucf}" xil_pn:type="FILE_UCF"/></files></project>`);
    r = await call('POST', '/projects/Sy/sync-xise', { direction: 'import' });
    assert.equal(r.body.project.constraints, 'board.ucf', ucf);
  }
  assert.equal(r.body.project.device.part, 'xc3s500e');
  assert.equal(r.body.project.top, 'top');
  // #3036, #3411: a hidden file, or the project's description by any spelling, is no file of the project's either
  await fs.writeFile(xfile, '<project><files><file xil_pn:name=".git/config" xil_pn:type="FILE_VHDL"/><file xil_pn:name="src/.env" xil_pn:type="FILE_VERILOG"/><file xil_pn:name="SILINX.JSON" xil_pn:type="FILE_VHDL"/><file xil_pn:name="rtl/top.vhd" xil_pn:type="FILE_VHDL"/><file xil_pn:name=".x.ucf" xil_pn:type="FILE_UCF"/></files></project>');
  r = await call('POST', '/projects/Sy/sync-xise', { direction: 'import' });
  assert.deepEqual([r.body.skipped, r.body.project.files.map(f => f.path), r.body.project.constraints], [['.git/config', 'src/.env', 'SILINX.JSON'], ['rtl/top.vhd'], 'board.ucf']);
  // broken .xise / bad direction
  await fs.writeFile(xfile, 'garbage');
  r = await call('POST', '/projects/Sy/sync-xise', { direction: 'import' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /not an ISE/);
  r = await call('POST', '/projects/Sy/sync-xise', { direction: 'sideways' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /direction must be auto, import or export/);
  assert.equal((await call('POST', '/projects/Nope/sync-xise', {})).status, 404);
});

// ------------------------------------------------------------------------------------------------
// zip export / import
// ------------------------------------------------------------------------------------------------

test('zip: Xilinx export (.xise + sources, no Silinx-only files) and re-import', async () => {
  await call('POST', '/projects', { name: 'Zx', board: 'basys2' });
  await call('PUT', '/projects/Zx/file?path=basys2/src/top.vhd', TOP_VHD);
  await call('PUT', '/projects/Zx/file?path=basys2/sim/tb_top.v', 'module tb_top; endmodule\n');
  await call('PUT', '/projects/Zx/file?path=basys2/constraints/top.ucf', 'NET "a" LOC = "P11";\n');
  await call('PUT', '/projects/Zx/file?path=basys2/src/fsm.asm.json', '{"states":[]}');
  await call('PUT', '/projects/Zx/file?path=mem/rom.hex', '00\nff\n');
  await call('PUT', '/projects/Zx/file?path=Zx.xise', '<stale/>');
  await P.updateProject('Zx', pj => { pj.top = 'top'; pj.simTop = 'tb_top'; });
  const r = await call('GET', '/projects/Zx/export.zip');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/zip/);
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename=Zx.zip');
  const files = await unzip(r.body);
  assert.deepEqual(Object.keys(files).sort(), ['Zx.xise', 'basys2/constraints/top.ucf', 'basys2/sim/tb_top.v', 'basys2/src/top.vhd', 'mem/rom.hex']);
  assert.match(files['Zx.xise'], /xil_pn:name="PROP_BehavioralSimTop" xil_pn:value="Module\|tb_top"/);
  assert.equal(r.headers.get('x-silinx-warnings'), null);

  const imp = await call('POST', '/projects/import-zip?name=Zx2', new Uint8Array(r.body));
  assert.equal(imp.status, 200, JSON.stringify(imp.body));
  assert.deepEqual(imp.body.missing, []);
  assert.deepEqual(imp.body.extra, ['mem/rom.hex']);
  assert.equal(imp.body.project.top, 'top');
  assert.equal(imp.body.project.board, null);   // ISE does not know about boards
  assert.deepEqual(await P.fileTree('Zx2'), ['basys2/constraints/top.ucf', 'basys2/sim/tb_top.v', 'basys2/src/top.vhd', 'mem/rom.hex']);
});

test('a symbolic link in a project is not a project file: not listed, not exported', { skip: process.platform === 'win32' }, async () => {
  await call('POST', '/projects', { name: 'Links', template: 'empty' });
  const dir = P.projectDir('Links');
  const outside = path.join(path.dirname(P.workspaceDir()), 'secret.txt');
  await fs.writeFile(outside, 'private');
  await fs.symlink(outside, path.join(dir, 'link.txt'));
  await fs.writeFile(path.join(dir, 'real.txt'), 'mine');
  const tree = (await call('GET', '/projects/Links')).body.fileTree;
  assert.ok(tree.includes('real.txt') && !tree.includes('link.txt'), JSON.stringify(tree));
  const z = await call('GET', '/projects/Links/export.zip?kind=silinx');
  assert.equal(z.status, 200);
  const names = (await readZip(new Uint8Array(z.body), { inflate: d => zlib.inflateRawSync(d) })).map(e => e.path);
  assert.ok(names.includes('real.txt') && !names.includes('link.txt'), JSON.stringify(names));
});

test('zip: Silinx export keeps silinx.json and every file; import restores board, stimuli and settings', async () => {
  await call('POST', '/projects', { name: 'Zs', board: 'nexys2' });
  await call('PUT', '/projects/Zs/file?path=src/top.v', 'module top(input a, output y); assign y = a; endmodule\n');
  await call('PUT', '/projects/Zs/file?path=src/fsm.asm.json', '{"states":[]}');
  await call('PUT', '/projects/Zs/file?path=Zs.xise', '<stale/>');
  await fs.mkdir(path.join(P.projectDir('Zs'), 'build'), { recursive: true });
  await fs.writeFile(path.join(P.projectDir('Zs'), 'build', 'top.bit'), 'x');
  await P.updateProject('Zs', pj => { pj.top = 'top'; pj.stimuli = { a: [1, 0] }; pj.preferredLanguage = 'verilog'; });
  const r = await call('GET', '/projects/Zs/export.zip?kind=silinx');
  assert.equal(r.headers.get('content-disposition'), 'attachment; filename=Zs-silinx.zip');
  const files = await unzip(r.body);
  assert.deepEqual(Object.keys(files).sort(), ['bench.circ.json', 'silinx.json', 'src/fsm.asm.json', 'src/top.v']);
  const imp = await call('POST', '/projects/import-zip?name=Zs2', new Uint8Array(r.body));
  assert.equal(imp.status, 200, JSON.stringify(imp.body));
  assert.equal(imp.body.project.name, 'Zs2');
  assert.equal(imp.body.project.board, 'nexys2');
  assert.deepEqual(imp.body.project.stimuli, { a: [1, 0] });
  assert.equal(imp.body.project.preferredLanguage, 'verilog');
  assert.deepEqual(imp.body.missing, []);   // the default UCF was never written: not missing (#4288)
  // (the other files: src/top.v a source, not counted among them too, #5253)
  assert.deepEqual([imp.body.project.files.map(f => f.path), imp.body.extra], [['src/top.v'], ['bench.circ.json', 'src/fsm.asm.json']]);
  assert.equal((await call('GET', '/projects/Nope/export.zip')).status, 404);
});

test('zip: Xilinx export of a C source: its HDL in the zip and the .xise, not the C; re-imported as that HDL (#2320)', async () => {
  await call('POST', '/projects', { name: 'Zc', board: 'basys2' });
  await call('PUT', '/projects/Zc/file?path=basys2/src/twice.c', 'int twice(int a) {\n  return a + a;\n}\n');
  await call('PUT', '/projects/Zc/file?path=basys2/constraints/top.ucf', '# none\n');
  await P.updateProject('Zc', pj => { pj.top = 'twice'; pj.preferredLanguage = 'vhdl'; });
  const r = await call('GET', '/projects/Zc/export.zip');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-silinx-warnings'), null);
  const files = await unzip(r.body);
  assert.ok(!('basys2/src/twice.c' in files));
  assert.match(files['basys2/src/twice.c.vhd'], /entity twice is/i);
  assert.match(files['Zc.xise'], /xil_pn:name="basys2\/src\/twice\.c\.vhd" xil_pn:type="FILE_VHDL"/);
  assert.match(files['Zc.xise'], /xil_pn:name="Implementation Top" xil_pn:value="Architecture\|twice\|/);
  const back = await call('POST', '/projects/import-zip?name=Zc2', new Uint8Array(r.body));
  assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.deepEqual(back.body.warnings, []);
  assert.deepEqual(back.body.missing, []);
  assert.deepEqual(back.body.project.files, [{ path: 'basys2/src/twice.c.vhd', lang: 'vhdl', role: 'design' }]);
});

test('zip import: nested root folder, ISE outputs and traversal entries skipped, silinx.json merged into an ISE import', async () => {
  const pjSaved = { name: 'Orig', board: 'basys2', stimuli: { clk: 'clock' }, preferredLanguage: 'vhdl', impl: { optLevel: 2 }, top: 'ignored' };
  const z = await zip([
    { path: 'MyProj/MyProj.xise', data: XISE },
    { path: 'MyProj/rtl/top.vhd', data: TOP_VHD },
    { path: 'MyProj/board.ucf', data: 'NET "a" LOC = "P1";\n' },
    { path: 'MyProj/silinx.json', data: JSON.stringify(pjSaved) },
    { path: 'MyProj/docs/notes.md', data: '# notes\n' },
    { path: 'MyProj/top.ngc', data: 'netlist' },
    { path: 'MyProj/_xmsgs/xst.xmsgs', data: 'x' },
    { path: 'MyProj/build/top.bit', data: 'x' },
    { path: 'MyProj/.hidden', data: 'x' },
    { path: 'MyProj/old/other.xise', data: XISE },
    { path: 'Elsewhere/readme.txt', data: 'outside the project root' },
    { path: 'MyProj/../../evil.txt', data: 'pwned' },
    { path: 'MyProj/shared/util.v', data: 'module util; endmodule\n' },
  ]);
  const r = await call('POST', '/projects/import-zip?name=Zn', new Uint8Array(z));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.extra.sort(), ['docs/notes.md', 'shared/util.v']);
  assert.deepEqual(r.body.missing, ['C:/work/tb.vhd']);   // util.v was found by its file name
  // the import gate's refusals first (#2830), not those of an ISE project's own outputs (.hidden), then the .xise's
  assert.deepEqual(r.body.warnings, ["MyProj/../../evil.txt: not imported: path leaves the project ('..')", WARN_XCO]);
  const pj = r.body.project;
  assert.equal(pj.board, 'basys2');
  assert.deepEqual(pj.stimuli, { clk: 'clock' });
  assert.equal(pj.top, 'top');   // from the .xise, not from silinx.json
  assert.deepEqual(pj.impl, { optMode: 'Area', optLevel: 2, startupClk: 'UserClk' });
  assert.deepEqual(await P.fileTree('Zn'), ['board.ucf', 'docs/notes.md', 'rtl/top.vhd', 'shared/util.v', 'src/util.v']);
  assert.ok(!fss.existsSync(path.join(P.workspaceDir(), 'evil.txt')));
  assert.ok(!fss.existsSync(path.join(path.dirname(P.workspaceDir()), 'evil.txt')));
});

test('zip import: a broken silinx.json is ignored; a Silinx zip with a traversal entry stays inside', async () => {
  const z = await zip([{ path: 'silinx.json', data: '{broken' }, { path: 'src/a.v', data: 'module a; endmodule\n' }, { path: '../x.v', data: 'no' }]);
  const r = await call('POST', '/projects/import-zip?name=Zb', new Uint8Array(z));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.extra, ['src/a.v']);
  assert.deepEqual(r.body.missing, []);
  assert.equal(r.body.project.top, '');
  // silinx.json that is an array / with a file list naming files the zip lacks
  const z2 = await zip([{ path: 'silinx.json', data: '[1,2]' }]);
  assert.equal((await call('POST', '/projects/import-zip?name=Zb2', new Uint8Array(z2))).status, 200);
  const z3 = await zip([{ path: 'silinx.json', data: JSON.stringify({ files: [{ path: 'src/gone.v' }, null, { path: '../../out.v' }], constraints: '' }) }]);
  const r3 = await call('POST', '/projects/import-zip?name=Zb3', new Uint8Array(z3));
  // a file path that leaves the project is dropped from silinx.json, never read by a flow later
  assert.deepEqual(r3.body.missing, ['src/gone.v']);
  assert.deepEqual(r3.body.warnings, ['silinx.json: file path outside the project dropped (undefined)', 'silinx.json: file path outside the project dropped (../../out.v)']);
  assert.deepEqual(r3.body.project.files.map(f => f.path), ['src/gone.v']);
  const z4 = await zip([{ path: 'silinx.json', data: JSON.stringify({ files: [], constraints: '/etc/x.ucf' }) }]);
  const r4 = await call('POST', '/projects/import-zip?name=Zb4', new Uint8Array(z4));
  assert.deepEqual(r4.body.warnings, ['silinx.json: constraints path outside the project dropped (/etc/x.ucf)']);
  assert.notEqual(r4.body.project.constraints, '/etc/x.ucf');
});

test('zip import: an upload larger than one entry may inflate to (64 MB) is refused with 413, as JSON, before it is read (#1434)', async () => {
  const { ZIP_LIMITS } = await import('../core/zip.js');
  assert.equal(ZIP_LIMITS.maxEntry, 64 << 20);
  const r = await call('POST', '/projects/import-zip?name=Huge', new Uint8Array(ZIP_LIMITS.maxEntry + 1));
  assert.equal(r.status, 413);
  assert.deepEqual(r.body, { error: 'the zip is larger than 64 MB, the most an import takes' });
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal((await call('GET', '/projects/Huge')).status, 404, 'nothing created');
  // exactly the limit: read (and refused as a zip, not for its size)
  const at = await call('POST', '/projects/import-zip?name=Huge', new Uint8Array(ZIP_LIMITS.maxEntry));
  assert.deepEqual([at.status, at.body.error], [400, 'cannot read zip: not a zip file']);
  // the server keeps answering
  assert.equal((await call('GET', '/projects')).status, 200);
});

test('zip import: a zip bomb (an entry larger than it declares) is refused, the server keeps running', async () => {
  const z = new Uint8Array(await zip([{ path: 'silinx.json', data: '{}' }, { path: 'big.txt', data: 'a'.repeat(1 << 20) }]));
  // the central directory says big.txt is 100 bytes: inflating stops there
  const dv = new DataView(z.buffer);
  let eocd = z.length - 22;
  while (dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
  let p = dv.getUint32(eocd + 16, true);
  p += 46 + dv.getUint16(p + 28, true) + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  dv.setUint32(p + 24, 100, true);
  const r = await call('POST', '/projects/import-zip?name=Bomb', z);
  assert.equal(r.status, 400);
  assert.match(r.body.error, /^cannot read zip: zip entry larger than it declares or corrupt \(big\.txt\)/);
  assert.ok(!fss.existsSync(path.join(P.workspaceDir(), 'Bomb')));
  assert.equal((await call('GET', '/templates')).status, 200);
});

test('trust for outside projects (#2830): an imported project programs nothing until the user trusts it', async () => {
  const pj = { name: 'T', top: 'top', files: [{ path: 'src/top.vhd', lang: 'vhdl', role: 'design' }], device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, trusted: true };
  const top = 'entity top is end;\narchitecture a of top is begin end;\n';
  // a zip's silinx.json saying trusted: still from outside
  let r = await call('POST', '/projects/import-zip?name=Tr1', new Uint8Array(await zip([{ path: 'silinx.json', data: JSON.stringify(pj) }, { path: 'src/top.vhd', data: top }])));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.project.trusted, false);
  const refused = what => `project 'Tr1' came from outside (imported): ${what} runs only once you trust it (Trust Project, in the console when the project opens)`;
  // (Xilinx ISE, which waited for the user's trust too, is no toolchain since #6940)
  r = await call('POST', '/projects/Tr1/implement', { toolchain: 'ise' });
  assert.deepEqual([r.status, r.body.error], [400, 'toolchain: one of silinx, open, vivado, quartus']);
  r = await call('POST', '/program', { project: 'Tr1' });
  assert.deepEqual([r.status, r.body.error], [403, refused('programming the board')]);
  r = await call('POST', '/prom', { project: 'Tr1', op: 'program' });
  assert.deepEqual([r.status, r.body.error], [403, refused('programming the PROM')]);
  // the Silinx toolchain runs (in the open flow, nothing outside)
  r = await call('POST', '/projects/Tr1/implement', { toolchain: 'silinx' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // the description written whole (the interface's save) does not make it trusted
  const cur = (await call('GET', '/projects/Tr1')).body;
  delete cur.trusted;
  r = await call('PUT', '/projects/Tr1', { ...cur, board: 'basys2' });
  assert.equal(r.body.trusted, false);
  assert.equal((await call('GET', '/projects/Tr1')).body.trusted, false);
  // the user trusts it: programming may run (here: no bitstream yet)
  r = await call('POST', '/projects/Tr1/trust');
  assert.equal(r.status, 200);
  assert.equal('trusted' in r.body, false);
  assert.equal('trusted' in (await call('GET', '/projects/Tr1')).body, false);
  r = await call('POST', '/program', { project: 'Tr1' });
  assert.equal(r.status, 404);
  assert.match(r.body.error, /^bitstream not found/);
  // an ISE project (.xise) imported, a project made here
  r = await call('POST', '/projects/import-xise', { name: 'Tr2', xise: XISE, files: { 'rtl/top.vhd': TOP_VHD } });
  assert.equal(r.body.project.trusted, false);
  await call('POST', '/projects', { name: 'Tr3', template: 'blinky-fpga' });
  assert.equal('trusted' in (await call('GET', '/projects/Tr3')).body, false);
  assert.equal((await call('POST', '/program', { project: 'Tr3' })).status, 404, 'a project made here: trusted');
  assert.equal((await call('POST', '/projects/Nope/trust')).status, 404);
});

test('zip import: error paths', async () => {
  let r = await call('POST', '/projects/import-zip', new Uint8Array(await zip([{ path: 'silinx.json', data: '{}' }])));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /missing project name/);
  r = await call('POST', '/projects/import-zip?name=E1', new Uint8Array(0));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /empty upload/);
  r = await call('POST', '/projects/import-zip?name=E1', new Uint8Array(Buffer.from('this is not a zip file at all, really not')));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /cannot read zip: not a zip file/);
  r = await call('POST', '/projects/import-zip?name=E1', new Uint8Array(await zip([{ path: 'readme.txt', data: 'x' }])));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /no .xise \(ISE project\) and no silinx.json/);
  r = await call('POST', '/projects/import-zip?name=Zs', new Uint8Array(await zip([{ path: 'silinx.json', data: '{}' }])));
  assert.equal(r.status, 409);
  r = await call('POST', '/projects/import-zip?name=a%20b', new Uint8Array(await zip([{ path: 'silinx.json', data: '{}' }])));
  assert.equal(r.status, 400);
  r = await call('POST', '/projects/import-zip?name=E2', new Uint8Array(await zip([{ path: 'p.xise', data: '<notxise/>' }])));
  assert.equal(r.status, 400);
  assert.match(r.body.error, /not an ISE/);
});

test('zip: ISE schematics are converted on import and exported back as .sch (with warnings header)', async () => {
  const F = path.join(HERE, 'fixtures', 'ise-sch');
  const xise = `<project xmlns:xil_pn="x"><files>
<file xil_pn:name="MyAND2b4.sch" xil_pn:type="FILE_SCHEMATIC"><association xil_pn:name="Implementation" xil_pn:seqID="1"/></file>
<file xil_pn:name="Mux4to1b4.sch" xil_pn:type="FILE_SCHEMATIC"><association xil_pn:name="Implementation" xil_pn:seqID="2"/></file>
<file xil_pn:name="gone.sch" xil_pn:type="FILE_SCHEMATIC"><association xil_pn:name="Implementation" xil_pn:seqID="3"/></file>
</files><properties><property xil_pn:name="Device" xil_pn:value="xc3s250e"/><property xil_pn:name="Package" xil_pn:value="cp132"/><property xil_pn:name="Speed Grade" xil_pn:value="-4"/>
<property xil_pn:name="Implementation Top" xil_pn:value="Module|Mux4to1b4"/><property xil_pn:name="Preferred Language" xil_pn:value="VHDL"/></properties></project>`;
  const z = await zip([
    { path: 'S.xise', data: xise },
    { path: 'MyAND2b4.sch', data: await fs.readFile(path.join(F, 'MyAND2b4.sch')) },
    { path: 'Mux4to1b4.sch', data: await fs.readFile(path.join(F, 'Mux4to1b4.sch')) },
  ]);
  const r = await call('POST', '/projects/import-zip?name=Sch', new Uint8Array(z));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.missing, ['gone.sch']);
  const tree = await P.fileTree('Sch');
  assert.ok(tree.includes('MyAND2b4.sch.json') && tree.includes('Mux4to1b4.sch.json'), tree.join(','));
  const hdl = r.body.project.files.map(f => f.path);
  assert.ok(hdl.some(p => /Mux4to1b4\.vhd$/.test(p)), hdl.join(','));

  // export: the schematics go out as ISE .sch files listed in the .xise instead of their HDL
  const ex = await call('GET', '/projects/Sch/export.zip');
  assert.equal(ex.status, 200);
  const files = await unzip(ex.body);
  assert.ok(files['Mux4to1b4.sch'], Object.keys(files).join(','));
  assert.ok(!Object.keys(files).some(p => p.endsWith('.sch.json') || p === 'silinx.json'));
  assert.match(files['Sch.xise'], /"Mux4to1b4\.sch" xil_pn:type="FILE_SCHEMATIC"/);
  assert.doesNotMatch(files['Sch.xise'], /Mux4to1b4\.vhd"/);

  // export warnings (here: a symbol of the ISE project imported as an HDL block) go out in X-Silinx-Warnings;
  // an unreadable .sch.json is skipped
  const { importIseSch } = await import('../core/isesch.js');
  const custom = importIseSch((await fs.readFile(path.join(F, 'MyAND2b4.sch'), 'utf8')).replace(/symbolname="and2"/g, 'symbolname="myand"'), { name: 'm' }).doc;
  await P.writeFile('Sch', 'blk/m.vhd', 'entity m is end;\narchitecture a of m is begin end;\n');
  await P.writeFile('Sch', 'blk/m.sch.json', JSON.stringify({ ...custom, generatedFile: 'blk/m.vhd' }));
  await P.writeFile('Sch', 'blk/junk.sch.json', '{not json');
  const ex2 = await call('GET', '/projects/Sch/export.zip');
  assert.equal(ex2.status, 200);
  const warnings = JSON.parse(decodeURIComponent(ex2.headers.get('x-silinx-warnings')));
  assert.ok(warnings.some(w => /^blk\/m\.sch: .*myand/.test(w)), warnings.join('\n'));
  const files2 = await unzip(ex2.body);
  assert.ok(files2['blk/m.sch'] && files2['blk/myand.sym']);
  assert.ok(!('blk/junk.sch.json' in files2));
});

// ------------------------------------------------------------------------------------------------
// server start / browser
// ------------------------------------------------------------------------------------------------

test('startServer listens (and rejects a used port); openBrowser runs the platform opener', { skip: POSIX_ONLY }, async () => {
  const { startServer, openBrowser } = await import('../server/server.js');
  const log = console.log;
  const out = [];
  console.log = (...a) => out.push(a.join(' '));
  let srv;
  try { srv = await startServer({ port: 0, host: '127.0.0.1' }); } finally { console.log = log; }
  assert.match(out.join('\n'), /Silinx running at http:\/\/127.0.0.1:0 {2}\(workspace: /);
  const port = srv.address().port;
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/templates`, { headers: { 'X-Silinx-Token': srv.silinxToken } })).status, 200);
  // a used port: rejected, and "running" never printed (Express 5 passes the error to the listen callback, #350)
  out.length = 0;
  console.log = (...a) => out.push(a.join(' '));
  try { await assert.rejects(startServer({ port, host: '127.0.0.1' }), /EADDRINUSE/); } finally { console.log = log; }
  assert.deepEqual(out, []);
  srv.closeAllConnections?.();
  await new Promise(r => srv.close(r));

  const fakes = await makeFakes(tmp);
  const oldPath = process.env.PATH;
  process.env.FAKE_OPEN_LOG = path.join(tmp, 'open.log');
  process.env.PATH = `${fakes.open}${path.delimiter}${oldPath}`;
  try {
    await openBrowser('http://127.0.0.1:8642');
    for (let i = 0; i < 300 && !fss.existsSync(process.env.FAKE_OPEN_LOG); i++) await sleep(10);
    assert.match(await fs.readFile(process.env.FAKE_OPEN_LOG, 'utf8'), /(open|xdg-open) http:\/\/127.0.0.1:8642/);
  } finally {
    process.env.PATH = oldPath;
    delete process.env.FAKE_OPEN_LOG;
  }
  // no opener at all: no exception (the URL is printed instead)
  process.env.PATH = path.join(tmp, 'empty-dir');
  try { await openBrowser('http://127.0.0.1:1'); } finally { process.env.PATH = oldPath; }
  await sleep(50);
});

test('fpga-view: the implemented design inside the FPGA from build/<top>.xdl + device.xdlrc (states, model, cache)', async () => {
  const FIX = path.join(HERE, '..', 'packages', 'silinx-fpga', 'test', 'fixtures', 'fpga');
  let r = await call('POST', '/projects', { name: 'Fv' });
  assert.equal(r.status, 200);
  const pj = JSON.parse(await fs.readFile(path.join(P.projectDir('Fv'), 'silinx.json'), 'utf8'));
  const get = async () => (await call('GET', '/projects/Fv/fpga-view')).body;
  if (pj.top) { pj.top = null; await fs.writeFile(path.join(P.projectDir('Fv'), 'silinx.json'), JSON.stringify(pj)); }
  assert.deepEqual(await get(), { available: false, reason: 'no-top' });
  pj.top = 'top';
  await fs.writeFile(path.join(P.projectDir('Fv'), 'silinx.json'), JSON.stringify(pj));
  const build = path.join(P.projectDir('Fv'), 'build');
  await fs.mkdir(build, { recursive: true });
  assert.deepEqual(await get(), { available: false, reason: 'no-ncd' }, 'not placed and routed');
  const at = async (f, t) => fs.utimes(path.join(build, f), t, t);
  await fs.writeFile(path.join(build, 'top.ncd'), 'NCD');
  assert.deepEqual(await get(), { available: false, reason: 'no-xdl' });
  await fs.copyFile(path.join(FIX, 'top.xdl'), path.join(build, 'top.xdl'));
  await fs.copyFile(path.join(FIX, 'device.xdlrc'), path.join(build, 'device.xdlrc'));
  await at('top.ncd', new Date(2026, 0, 2)); await at('top.xdl', new Date(2026, 0, 1));
  assert.deepEqual(await get(), { available: false, reason: 'stale' }, 'routed again after the XDL export');
  await at('top.xdl', new Date(2026, 0, 3));
  const m = await get();
  assert.equal(m.available, true);
  assert.equal(m.design.name, 'top');
  assert.equal(m.device.part, 'xc3s50etq144-4');
  assert.equal(m.insts.length, 8);
  assert.equal(m.nets.find(n => n.name === 'clk_BUFGP').kind, 'clock');
  // cached until one of the files changes
  const cache = JSON.parse(await fs.readFile(path.join(build, 'fpga-view.json'), 'utf8'));
  assert.equal(cache.model.design.name, 'top');
  cache.model.design.name = 'cached';
  await fs.writeFile(path.join(build, 'fpga-view.json'), JSON.stringify(cache));
  assert.equal((await get()).design.name, 'cached');
  await at('device.xdlrc', new Date(2026, 0, 4));
  assert.equal((await get()).design.name, 'top', 'rebuilt after a change');
});
