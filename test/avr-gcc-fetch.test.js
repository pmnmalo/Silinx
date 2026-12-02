// Arduino's avr-gcc downloaded on first use (#5934, server/avr-gcc.js), with a package of the test's own in place of
// @silinx/avr-gcc (its dist/ a few files and their SHA256SUMS): downloaded once, its SHA-512 checked, kept and used again;
// a kept file changed, downloaded again (#6922: its sums changed with it, or the tarball kept beside them, too); a wrong SHA-512, an offline first run, a package without its sums: the errors; the
// pins declared for the monthly Pins workflow. And a node's sketch built (core/avr-sketch-build.js) with a stand-in for the
// package's buildSketch: its messages at the project's files and lines, its warnings and errors counted, its lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AVR_GCC, PINNED, AVR_GCC_NAME } from '../core/avr-gcc-pin.js';
import { avrGccDir, avrGccPresent, avrGccFolder } from '../server/avr-gcc.js';
import { buildNodeSketch } from '../core/avr-sketch-build.js';
import { pinError } from '../scripts/check-pins.mjs';
import { fakeTgz } from './helpers-fake-tgz.mjs';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
let n = 0;
function setup({ sums = true } = {}) {
  delete process.env.SILINX_AVR_GCC_DIR;
  process.env.SILINX_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-avr-gcc-'));
  const dist = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`tools/t${i}.js`, `tool ${i}`]));
  const files = Object.fromEntries(Object.entries(dist).map(([f, t]) => [`dist/${f}`, t]));
  if (sums) files['dist/SHA256SUMS'] = Object.entries(dist).map(([f, t]) => `${sha256(t)}  ${f}`).join('\n') + '\n';
  const { bytes } = fakeTgz(files);
  const pin = { ...AVR_GCC, version: `0.0.${++n}`, url: 'https://registry.test/a.tgz', integrity: `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}` };
  const calls = [];
  const fetchFn = async (url) => { calls.push(url); return new Response(bytes); };
  return { pin, fetchFn, calls };
}

test('#5934 downloaded once, its SHA-512 checked, kept; the next process checks the files kept; a kept file changed: downloaded again', async () => {
  const { pin, fetchFn, calls } = setup(), log = [];
  assert.equal(avrGccPresent(pin), false);
  const dist = await avrGccFolder({ pin, fetchFn, log: (l) => log.push(l) });
  assert.equal(dist, path.join(avrGccDir(pin), 'dist'));
  assert.equal(fs.readFileSync(path.join(dist, 'tools/t3.js'), 'utf8'), 'tool 3');
  assert.deepEqual(log, [`avr-gcc: downloading @silinx/avr-gcc ${pin.version} (about 10 MB, once: Arduino's compiler for the sketches) from npm's registry…`,
    `avr-gcc: @silinx/avr-gcc ${pin.version} kept in ${avrGccDir(pin)}.`]);
  assert.equal(avrGccPresent(pin), true);
  await avrGccFolder({ pin, fetchFn });
  assert.equal(calls.length, 1, 'kept: not downloaded again');
  // (another process: the files checked against their sums; one changed, downloaded again)
  fs.writeFileSync(path.join(dist, 'tools/t5.js'), 'changed');
  const { avrGccFolder: fresh } = await import(`../server/avr-gcc.js?again=${n}`);
  const again = [];
  await fresh({ pin, fetchFn, log: (l) => again.push(l) });
  assert.equal(again[0], `avr-gcc: the files kept in ${avrGccDir(pin)} are not those of @silinx/avr-gcc ${pin.version}: downloaded again`);
  assert.equal(calls.length, 2);
  assert.equal(fs.readFileSync(path.join(dist, 'tools/t5.js'), 'utf8'), 'tool 5');
});

test('#6922 a kept file changed with its sums line, or the tarball kept changed: downloaded again by the next process', async () => {
  const { pin, fetchFn, calls } = setup();
  const dist = await avrGccFolder({ pin, fetchFn });
  assert.ok(fs.existsSync(path.join(avrGccDir(pin), 'package.tgz')));
  const sums = path.join(dist, 'SHA256SUMS');
  let k = 0;
  for (const change of [() => {
    fs.writeFileSync(path.join(dist, 'tools/t5.js'), 'changed');
    fs.writeFileSync(sums, fs.readFileSync(sums, 'utf8').replace(sha256('tool 5'), sha256('changed')));
  }, () => fs.writeFileSync(path.join(avrGccDir(pin), 'package.tgz'), 'changed')]) {
    change();
    const { avrGccFolder: fresh } = await import(`../server/avr-gcc.js?sums=${n}-${++k}`);
    const log = [];
    await fresh({ pin, fetchFn, log: (l) => log.push(l) });
    assert.equal(log[0], `avr-gcc: the files kept in ${avrGccDir(pin)} are not those of @silinx/avr-gcc ${pin.version}: downloaded again`);
    assert.equal(calls.length, 1 + k);
    assert.equal(fs.readFileSync(path.join(dist, 'tools/t5.js'), 'utf8'), 'tool 5');
  }
});

test('#6287 two processes on a cold cache: the second to download uses the folder the first kept, never deletes it', async () => {
  const { pin, fetchFn, calls } = setup();
  // (the first process's download held until the second has kept the folder and compiles from it)
  let release;
  const held = new Promise((r) => { release = r; });
  const slow = async (url) => { await held; return fetchFn(url); };
  const { avrGccFolder: first } = await import(`../server/avr-gcc.js?first=${n}`);
  const { avrGccFolder: second } = await import(`../server/avr-gcc.js?second=${n}`);
  const log = [];
  const waiting = first({ pin, fetchFn: slow, log: (l) => log.push(l) });
  const dist = await second({ pin, fetchFn });
  const inUse = path.join(dist, 'in-use');   // (a file of the second process's, as its compiler's open files)
  fs.writeFileSync(inUse, 'compiling');
  release();
  assert.equal(await waiting, dist);
  assert.equal(fs.readFileSync(inUse, 'utf8'), 'compiling', 'the folder kept by the other process not deleted');
  assert.equal(calls.length, 2);
  assert.deepEqual(log, [`avr-gcc: downloading @silinx/avr-gcc ${pin.version} (about 10 MB, once: Arduino's compiler for the sketches) from npm's registry…`,
    `avr-gcc: @silinx/avr-gcc ${pin.version} kept in ${avrGccDir(pin)}.`]);
  assert.deepEqual(fs.readdirSync(path.dirname(avrGccDir(pin))), [path.basename(avrGccDir(pin))], 'no temporary folder left');
});

test('#5934 the refusals: a wrong SHA-512, an offline first run, a package without its sums', async () => {
  const { pin, fetchFn } = setup();
  await assert.rejects(avrGccFolder({ pin: { ...pin, integrity: `sha512-${'A'.repeat(86)}==` }, fetchFn }), { message: '@silinx/avr-gcc downloaded from https://registry.test/a.tgz: its SHA-512 is not the one pinned: not used' });
  assert.equal(avrGccPresent(pin), false);
  await assert.rejects(avrGccFolder({ pin, fetchFn: async () => { throw new Error('offline'); } }),
    { message: 'Arduino\'s compiler (@silinx/avr-gcc) is not in this installation and could not be downloaded from https://registry.test/a.tgz (offline): connect to the Internet once' });
  await assert.rejects(avrGccFolder({ pin, fetchFn: async () => new Response('', { status: 404 }) }), /could not be downloaded from https:\/\/registry\.test\/a\.tgz \(HTTP 404\)/);
  const bare = setup({ sums: false });
  await assert.rejects(avrGccFolder({ pin: bare.pin, fetchFn: bare.fetchFn }), { message: '@silinx/avr-gcc downloaded from https://registry.test/a.tgz: no dist/SHA256SUMS' });
});

test('#5934 the package pinned: its version, its tarball\'s URL, SHA-512 and SHA-256, declared for the Pins workflow', () => {
  assert.deepEqual([AVR_GCC.package, AVR_GCC.version, AVR_GCC.url], ['@silinx/avr-gcc', '0.1.0', 'https://registry.npmjs.org/@silinx/avr-gcc/-/avr-gcc-0.1.0.tgz']);
  assert.match(AVR_GCC.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  assert.match(AVR_GCC.sha256, /^[0-9a-f]{64}$/);
  assert.equal(AVR_GCC_NAME, 'Silinx\'s avr-gcc 7.3.0 (Arduino\'s toolchain in WebAssembly, @silinx/avr-gcc 0.1.0)');
  assert.deepEqual(PINNED.map((p) => p.kind), ['npm', 'sha256']);
  for (const p of PINNED) assert.equal(pinError(p), '', p.name);
});

test('#5934 a node\'s sketch built: the messages at the project\'s files and lines, counted; the firmware said; a failure', async () => {
  const node = { id: 'uno', board: 'arduino-uno' }, sketch = { main: 'uno/blink.ino', sources: ['uno/blink.ino', 'uno/util.h'], hex: 'uno/blink.hex' };
  const seen = [];
  const gcc = (r) => ({ buildSketch: async (o) => { seen.push(o); return r; } });
  const read = async (f) => `// ${f}`;
  const ok = await buildNodeSketch(gcc({ ok: true, hex: ':00000001FF\n', size: 1154, data: 9, log: 'blink.ino:3:2: warning: #warning check [-Wcpp]\n #warning check\n  ^~~~~~~\nSketch uses 1154 bytes (4%) of program storage space. Maximum is 32256 bytes.\n' }), node, sketch, read);
  assert.deepEqual(seen[0], { files: { 'blink.ino': '// uno/blink.ino', 'util.h': '// uno/util.h' }, main: 'blink.ino', board: 'arduino-uno' });
  const { memory, ...rest } = ok;
  assert.deepEqual(rest, { ok: true, hex: ':00000001FF\n', elf: null, size: 1154, errors: 0, warnings: 1, lines: [
    `System node uno: its sketch uno/blink.ino (2 file(s) of uno/) for arduino-uno, by ${AVR_GCC_NAME}.`,
    'WARNING: uno/blink.ino:3:2: #warning check [-Wcpp]',
    'System node uno: its firmware uno/blink.hex, 1154 bytes of the flash.',
    // (its memory report, #6542: the flash and the static data the package's link says)
    'Memory of System node uno (ATmega328P, Arduino Uno):', '  Flash: 1154 of 32256 bytes (4%)', '  RAM: 9 of 2048 bytes (0%), its static data (its global variables)'] });
  assert.deepEqual(memory.rows.map(r => [r.name, r.used]), [['Flash', 1154], ['RAM', 9]]);
  const bad = await buildNodeSketch(gcc({ ok: false, hex: null, size: 0, log: 'In file included from blink.ino.cpp:1:0:\nblink.ino:2:3: error: \'digitalWrit\' was not declared in this scope\n/arduino/core/Arduino.h:9:1: warning: odd\n' }), node, sketch, read);
  assert.deepEqual([bad.ok, bad.errors, bad.warnings, bad.error], [false, 1, 1, 'uno: its sketch did not compile (1 error(s), 1 warning(s))']);
  assert.deepEqual(bad.lines.slice(1), ['ERROR: uno/blink.ino:2:3: \'digitalWrit\' was not declared in this scope', 'WARNING: Arduino.h:9:1: odd']);
  const big = await buildNodeSketch(gcc({ ok: false, hex: null, size: 40000, log: 'Sketch too big: 40000 bytes, the most arduino-uno takes is 32256\n' }), node, sketch, read);
  assert.deepEqual(big.lines.slice(1), ['ERROR: Sketch too big: 40000 bytes, the most arduino-uno takes is 32256']);
});
