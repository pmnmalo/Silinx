// TI's msp430-elf-gcc downloaded on first use (#6648, server/msp430-gcc.js over server/pinned-package.js, as
// @silinx/avr-gcc's, #5934), with a package of the test's own in place of @silinx/msp430-gcc (its dist/ a few files and their
// SHA256SUMS): downloaded once, its SHA-512 checked, kept and used again; a kept file changed, downloaded again; a wrong
// SHA-512, an offline first run, a package without its sums: the errors; the pins declared for the monthly Pins workflow.
// And the package pinned itself, downloaded from npm's registry (a folder the tests share): a LaunchPad's program built for
// both devices; a failed build leaves process.exitCode as it was (#7372).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MSP430_GCC, PINNED, MSP430_GCC_NAME } from '../core/msp430-gcc-pin.js';
import { msp430GccDir, msp430GccPresent, msp430GccFolder } from '../server/msp430-gcc.js';
import { pinError } from '../scripts/check-pins.mjs';
import { fakeTgz } from './helpers-fake-tgz.mjs';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SHARED = process.env.SILINX_MSP430_GCC_DIR;
let n = 0;
function setup({ sums = true } = {}) {
  delete process.env.SILINX_MSP430_GCC_DIR;
  process.env.SILINX_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-msp430-gcc-'));
  const dist = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`tools/t${i}.js`, `tool ${i}`]));
  const files = Object.fromEntries(Object.entries(dist).map(([f, t]) => [`dist/${f}`, t]));
  if (sums) files['dist/SHA256SUMS'] = Object.entries(dist).map(([f, t]) => `${sha256(t)}  ${f}`).join('\n') + '\n';
  const { bytes } = fakeTgz(files);
  const pin = { ...MSP430_GCC, version: `0.0.${++n}`, url: 'https://registry.test/m.tgz', integrity: `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}` };
  const calls = [];
  const fetchFn = async (url) => { calls.push(url); return new Response(bytes); };
  return { pin, fetchFn, calls };
}

test('#6648 downloaded once, its SHA-512 checked, kept in its own folder; the next process checks it; a kept file changed: downloaded again', async () => {
  const { pin, fetchFn, calls } = setup(), log = [];
  assert.equal(msp430GccDir(pin), path.join(process.env.SILINX_CONFIG_DIR, 'msp430-gcc', `msp430-gcc-${pin.version}`));
  assert.equal(msp430GccPresent(pin), false);
  const dist = await msp430GccFolder({ pin, fetchFn, log: (l) => log.push(l) });
  assert.equal(dist, path.join(msp430GccDir(pin), 'dist'));
  assert.equal(fs.readFileSync(path.join(dist, 'tools/t3.js'), 'utf8'), 'tool 3');
  assert.deepEqual(log, [`msp430-gcc: downloading @silinx/msp430-gcc ${pin.version} (about 7 MB, once: TI's compiler for the LaunchPads' C programs) from npm's registry…`,
    `msp430-gcc: @silinx/msp430-gcc ${pin.version} kept in ${msp430GccDir(pin)}.`]);
  assert.equal(msp430GccPresent(pin), true);
  await msp430GccFolder({ pin, fetchFn });
  assert.equal(calls.length, 1, 'kept: not downloaded again');
  fs.writeFileSync(path.join(dist, 'tools/t5.js'), 'changed');
  const { msp430GccFolder: fresh } = await import(`../server/msp430-gcc.js?again=${n}`);
  const again = [];
  await fresh({ pin, fetchFn, log: (l) => again.push(l) });
  assert.equal(again[0], `msp430-gcc: the files kept in ${msp430GccDir(pin)} are not those of @silinx/msp430-gcc ${pin.version}: downloaded again`);
  assert.equal(calls.length, 2);
  assert.equal(fs.readFileSync(path.join(dist, 'tools/t5.js'), 'utf8'), 'tool 5');
});

test('#6648 the refusals: a wrong SHA-512, an offline first run, a package without its sums', async () => {
  const { pin, fetchFn } = setup();
  await assert.rejects(msp430GccFolder({ pin: { ...pin, integrity: `sha512-${'A'.repeat(86)}==` }, fetchFn }),
    { message: '@silinx/msp430-gcc downloaded from https://registry.test/m.tgz: its SHA-512 is not the one pinned: not used' });
  assert.equal(msp430GccPresent(pin), false);
  await assert.rejects(msp430GccFolder({ pin, fetchFn: async () => { throw new Error('offline'); } }),
    { message: 'TI\'s MSP430 compiler (@silinx/msp430-gcc) is not in this installation and could not be downloaded from https://registry.test/m.tgz (offline): connect to the Internet once' });
  await assert.rejects(msp430GccFolder({ pin, fetchFn: async () => new Response('', { status: 404 }) }), /could not be downloaded from https:\/\/registry\.test\/m\.tgz \(HTTP 404\)/);
  const bare = setup({ sums: false });
  await assert.rejects(msp430GccFolder({ pin: bare.pin, fetchFn: bare.fetchFn }), { message: '@silinx/msp430-gcc downloaded from https://registry.test/m.tgz: no dist/SHA256SUMS' });
});

test('#6648 the package pinned: its version, its tarball\'s URL, SHA-512 and SHA-256, declared for the Pins workflow', () => {
  assert.deepEqual([MSP430_GCC.package, MSP430_GCC.version, MSP430_GCC.url], ['@silinx/msp430-gcc', '0.1.0', 'https://registry.npmjs.org/@silinx/msp430-gcc/-/msp430-gcc-0.1.0.tgz']);
  assert.match(MSP430_GCC.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  assert.match(MSP430_GCC.sha256, /^[0-9a-f]{64}$/);
  assert.equal(MSP430_GCC_NAME, 'Silinx\'s msp430-elf-gcc 9.3.1 (TI\'s MSP430 toolchain in WebAssembly, @silinx/msp430-gcc 0.1.0)');
  assert.deepEqual(PINNED.map((p) => p.kind), ['npm', 'sha256']);
  for (const p of PINNED) assert.equal(pinError(p), '', p.name);
});

test('#6648 the package pinned, downloaded from npm\'s registry: a LaunchPad\'s program built for both devices, no warning', async () => {
  delete process.env.SILINX_CONFIG_DIR;
  process.env.SILINX_MSP430_GCC_DIR = SHARED ?? path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
  const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');
  const gcc = await serverMsp430Gcc();
  const blink = '#include <msp430.h>\nint main(void)\n{\n    WDTCTL = WDTPW | WDTHOLD;\n    P1DIR |= BIT0;\n    for (;;) {\n        P1OUT ^= BIT0;\n        __delay_cycles(100000);\n    }\n}\n';
  for (const [device, flash, ram] of [['msp430g2553', 16384, 512], ['msp430fr2433', 15360, 4096]]) {
    const r = await gcc.build({ files: { 'main.c': blink }, device });
    assert.equal(r.ok, true, r.log);
    assert.deepEqual(r.log.trim().split('\n'), [`Program: ${r.size} bytes of ${device}'s ${flash} (${Math.round((100 * r.size) / flash)}%), static data ${r.data} bytes of its ${ram} of RAM (${Math.round((100 * r.data) / ram)}%)`]);
    assert.match(r.hex, /:00000001FF\r?\n$/);
  }
  assert.equal(await serverMsp430Gcc(), gcc, 'one toolchain a process');
});

test('#7372 a failed build leaves process.exitCode as it was (Emscripten\'s runtime sets it to a tool\'s exit)', async () => {
  delete process.env.SILINX_CONFIG_DIR;
  process.env.SILINX_MSP430_GCC_DIR = SHARED ?? path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
  const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');
  const gcc = await serverMsp430Gcc();
  const was = process.exitCode;
  try {
    for (const before of [undefined, 3]) {
      process.exitCode = before;
      const r = await gcc.build({ files: { 'main.c': 'int main(void)\n{\n    return x;\n}\n' }, device: 'msp430g2553' });
      assert.equal(r.ok, false);
      assert.deepEqual(r.log.trim().split('\n'), [
        'main.c: In function \'main\':',
        'main.c:3:12: error: \'x\' undeclared (first use in this function)',
        '    3 |     return x;',
        '      |            ^',
        'main.c:3:12: note: each undeclared identifier is reported only once for each function it appears in',
      ]);
      assert.equal(process.exitCode, before, `process.exitCode ${before} before the build`);
    }
  } finally { process.exitCode = was; }
});
