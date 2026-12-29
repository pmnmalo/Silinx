// GNU GCC for the PIC32 downloaded on first use (#11103, server/mips-gcc.js over server/pinned-package.js, as
// @silinx/avr-gcc's, #5934), with a package of the test's own in place of @silinx/mips-gcc (its dist/ a few files and their
// SHA256SUMS): downloaded once, its SHA-512 checked, kept and used again; a kept file changed, downloaded again; a wrong
// SHA-512, an offline first run, a package without its sums: the errors; the pins declared for the monthly Pins workflow.
// The package pinned itself builds programs in test/pic32-c-build.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MIPS_GCC, PINNED, MIPS_GCC_NAME } from '../core/mips-gcc-pin.js';
import { mipsGccDir, mipsGccPresent, mipsGccFolder } from '../server/mips-gcc.js';
import { pinError } from '../scripts/check-pins.mjs';
import { fakeTgz } from './helpers-fake-tgz.mjs';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
let n = 0;
function setup({ sums = true } = {}) {
  delete process.env.SILINX_MIPS_GCC_DIR;
  process.env.SILINX_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mips-gcc-'));
  const dist = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`tools/t${i}.js`, `tool ${i}`]));
  const files = Object.fromEntries(Object.entries(dist).map(([f, t]) => [`dist/${f}`, t]));
  if (sums) files['dist/SHA256SUMS'] = Object.entries(dist).map(([f, t]) => `${sha256(t)}  ${f}`).join('\n') + '\n';
  const { bytes } = fakeTgz(files);
  const pin = { ...MIPS_GCC, version: `0.0.${++n}`, url: 'https://registry.test/m.tgz', integrity: `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}` };
  const calls = [];
  const fetchFn = async (url) => { calls.push(url); return new Response(bytes); };
  return { pin, fetchFn, calls };
}

test('#11103 downloaded once, its SHA-512 checked, kept in its own folder; the next process checks it; a kept file changed: downloaded again', async () => {
  const { pin, fetchFn, calls } = setup(), log = [];
  assert.equal(mipsGccDir(pin), path.join(process.env.SILINX_CONFIG_DIR, 'mips-gcc', `mips-gcc-${pin.version}`));
  assert.equal(mipsGccPresent(pin), false);
  const dist = await mipsGccFolder({ pin, fetchFn, log: (l) => log.push(l) });
  assert.equal(dist, path.join(mipsGccDir(pin), 'dist'));
  assert.equal(fs.readFileSync(path.join(dist, 'tools/t3.js'), 'utf8'), 'tool 3');
  assert.deepEqual(log, [`mips-gcc: downloading @silinx/mips-gcc ${pin.version} (about 10 MB, once: GNU GCC for the PIC32s' C programs) from npm's registry…`,
    `mips-gcc: @silinx/mips-gcc ${pin.version} kept in ${mipsGccDir(pin)}.`]);
  assert.equal(mipsGccPresent(pin), true);
  await mipsGccFolder({ pin, fetchFn });
  assert.equal(calls.length, 1, 'kept: not downloaded again');
  fs.writeFileSync(path.join(dist, 'tools/t5.js'), 'changed');
  const { mipsGccFolder: fresh } = await import(`../server/mips-gcc.js?again=${n}`);
  const again = [];
  await fresh({ pin, fetchFn, log: (l) => again.push(l) });
  assert.equal(again[0], `mips-gcc: the files kept in ${mipsGccDir(pin)} are not those of @silinx/mips-gcc ${pin.version}: downloaded again`);
  assert.equal(calls.length, 2);
  assert.equal(fs.readFileSync(path.join(dist, 'tools/t5.js'), 'utf8'), 'tool 5');
});

test('#11103 the refusals: a wrong SHA-512, an offline first run, a package without its sums', async () => {
  const { pin, fetchFn } = setup();
  await assert.rejects(mipsGccFolder({ pin: { ...pin, integrity: `sha512-${'A'.repeat(86)}==` }, fetchFn }),
    { message: '@silinx/mips-gcc downloaded from https://registry.test/m.tgz: its SHA-512 is not the one pinned: not used' });
  assert.equal(mipsGccPresent(pin), false);
  await assert.rejects(mipsGccFolder({ pin, fetchFn: async () => { throw new Error('offline'); } }),
    { message: 'the PIC32 compiler (@silinx/mips-gcc) is not in this installation and could not be downloaded from https://registry.test/m.tgz (offline): connect to the Internet once' });
  await assert.rejects(mipsGccFolder({ pin, fetchFn: async () => new Response('', { status: 404 }) }), /could not be downloaded from https:\/\/registry\.test\/m\.tgz \(HTTP 404\)/);
  const bare = setup({ sums: false });
  await assert.rejects(mipsGccFolder({ pin: bare.pin, fetchFn: bare.fetchFn }), { message: '@silinx/mips-gcc downloaded from https://registry.test/m.tgz: no dist/SHA256SUMS' });
});

test('#11103 the package pinned: its version, its tarball\'s URL, SHA-512 and SHA-256, declared for the Pins workflow', () => {
  assert.deepEqual([MIPS_GCC.package, MIPS_GCC.version, MIPS_GCC.url], ['@silinx/mips-gcc', '0.1.0', 'https://registry.npmjs.org/@silinx/mips-gcc/-/mips-gcc-0.1.0.tgz']);
  assert.match(MIPS_GCC.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  assert.match(MIPS_GCC.sha256, /^[0-9a-f]{64}$/);
  assert.equal(MIPS_GCC_NAME, 'Silinx\'s mipsel-elf-gcc 16.2.0 (GNU GCC in WebAssembly, @silinx/mips-gcc 0.1.0)');
  assert.deepEqual(PINNED.map((p) => p.kind), ['npm', 'sha256']);
  for (const p of PINNED) assert.equal(pinError(p), '', p.name);
});
