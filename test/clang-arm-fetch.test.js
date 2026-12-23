// clang and lld in WebAssembly downloaded on first use by the local server (#7817, server/clang-arm.js): its pin
// package-lock.json's; a package of the test's own in place of @silinx/clang-arm (its gen/ a bundle that re-exports the
// installed package's, and a file): downloaded once, its SHA-512 checked, its sums made and kept, used again; a kept file
// changed, downloaded again by the next process; a wrong SHA-512, an offline first run: the errors. And an example's C
// built by the package downloaded: the .hex the example shipped, byte for byte.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT } from './server-helpers.js';
import { fakeTgz } from './helpers-fake-tgz.mjs';
import { clangArmPin, clangArmDir, clangArmFolder, clangArmPackage, clangArm } from '../server/clang-arm.js';
import { clangRunner } from '../server/stm32-device-build.js';
import { exampleHex } from '../scripts/stm32-examples.mjs';

const require = createRequire(import.meta.url);
const INSTALLED = path.join(ROOT, 'node_modules/@silinx/clang-arm');
let n = 0;
function setup() {
  delete process.env.SILINX_CLANG_ARM_DIR;
  process.env.SILINX_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-clang-arm-'));
  // (its bundle the installed package's, re-exported: the tools themselves, from a folder of the download's)
  const bundle = `export * from ${JSON.stringify(pathToFileURL(path.join(INSTALLED, 'gen/bundle.js')).href)};\n`;
  const { bytes, integrity } = fakeTgz({ 'gen/bundle.js': bundle, 'gen/llvm.core.wasm': 'not wasm', 'LICENSE': 'licence', 'package.json': '{}' });
  const pin = { package: '@silinx/clang-arm', version: `0.0.${++n}`, url: 'https://registry.test/clang-arm.tgz', integrity, mb: 30 };
  const calls = [];
  const fetchFn = async (url) => { calls.push(url); return new Response(bytes); };
  return { pin, fetchFn, calls };
}

test('#7817 the pin: package-lock.json\'s @silinx/clang-arm, the version installed, npm\'s tarball and its SHA-512', () => {
  const pin = clangArmPin();
  const pkg = JSON.parse(fs.readFileSync(path.join(INSTALLED, 'package.json'), 'utf8'));
  assert.deepEqual([pin.package, pin.version, pin.url], ['@silinx/clang-arm', pkg.version, `https://registry.npmjs.org/@silinx/clang-arm/-/clang-arm-${pkg.version}.tgz`]);
  assert.match(pin.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  const lock = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-lock-')), 'package-lock.json');
  fs.writeFileSync(lock, JSON.stringify({ packages: {} }));
  assert.throws(() => clangArmPin(lock), { message: '@silinx/clang-arm is not in package-lock.json' });
});

test('#9603 the folder the local server serves: the package installed, nothing downloaded; none installed, the copy kept', async () => {
  const { pin, fetchFn, calls } = setup();
  assert.deepEqual([await clangArmPackage({ pin, fetchFn }), calls.length], [INSTALLED, 0]);
  const dir = await clangArmPackage({ installed: path.join(clangArmDir(pin), 'none'), pin, fetchFn });
  assert.deepEqual([dir, calls.length, fs.existsSync(path.join(dir, 'gen/bundle.js'))], [clangArmDir(pin), 1, true]);
});

test('#7817 downloaded once, its SHA-512 checked, its gen/ kept with its sums; the next process checks them; a kept file changed: downloaded again', async () => {
  const { pin, fetchFn, calls } = setup(), log = [];
  const gen = await clangArmFolder({ pin, fetchFn, log: (l) => log.push(l) });
  assert.equal(gen, path.join(clangArmDir(pin), 'gen'));
  assert.deepEqual(log, [`clang-arm: downloading @silinx/clang-arm ${pin.version} (about 30 MB, once: clang and lld for the STM32s' C programs) from npm's registry…`,
    `clang-arm: @silinx/clang-arm ${pin.version} kept in ${clangArmDir(pin)}.`]);
  assert.deepEqual(fs.readdirSync(gen).sort(), ['SHA256SUMS', 'bundle.js', 'llvm.core.wasm'], 'its gen/ alone, and its sums');
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(gen, f))).digest('hex');
  assert.equal(fs.readFileSync(path.join(gen, 'SHA256SUMS'), 'utf8'), `${sha('bundle.js')}  bundle.js\n${sha('llvm.core.wasm')}  llvm.core.wasm\n`);
  await clangArmFolder({ pin, fetchFn });
  assert.equal(calls.length, 1, 'kept: not downloaded again');
  // (another process: the files checked against their sums, made of the tarball kept; one changed, downloaded again)
  fs.writeFileSync(path.join(gen, 'llvm.core.wasm'), 'changed');
  const { clangArmFolder: fresh } = await import(`../server/clang-arm.js?again=${n}`);
  const again = [];
  await fresh({ pin, fetchFn, log: (l) => again.push(l) });
  assert.equal(again[0], `clang-arm: the files kept in ${clangArmDir(pin)} are not those of @silinx/clang-arm ${pin.version}: downloaded again`);
  assert.equal(calls.length, 2);
  assert.equal(fs.readFileSync(path.join(gen, 'llvm.core.wasm'), 'utf8'), 'not wasm');
});

test('#7817 a tarball whose SHA-512 is not the pinned one, an offline first run: refused, said, nothing kept', async () => {
  const { pin, fetchFn } = setup();
  await assert.rejects(clangArmFolder({ pin: { ...pin, integrity: `sha512-${Buffer.alloc(64).toString('base64')}` }, fetchFn }),
    { message: `@silinx/clang-arm downloaded from ${pin.url}: its SHA-512 is not the one pinned: not used` });
  await assert.rejects(clangArmFolder({ pin, fetchFn: async () => { throw new Error('getaddrinfo ENOTFOUND registry.test'); } }),
    { message: `clang and lld in WebAssembly (@silinx/clang-arm) is not in this installation and could not be downloaded from ${pin.url} (getaddrinfo ENOTFOUND registry.test): connect to the Internet once` });
  assert.equal(fs.existsSync(clangArmDir(pin)), false);
});

test('#7817 blinky-nucleo\'s C built by the package downloaded (none installed): the download said, the example\'s recorded .hex', async () => {
  const { pin, fetchFn, calls } = setup(), log = [];
  const mod = await clangArm({ installed: false, pin, fetchFn });
  assert.equal(typeof mod.commands.clang, 'function');
  const built = await exampleHex('blinky', 'nucleo', clangRunner((l) => log.push(l), { installed: false, pin, fetchFn }));
  // (the example's .hex, by its SHA-256, as test/processor-examples-stm32.test.js records it)
  assert.equal(crypto.createHash('sha256').update(built.hex).digest('hex'), '6b15e718b61014e1e1f675f970d29acac3a24e29953414298deaaf150c5c7c0c');
  assert.deepEqual(built.lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(log, [], 'kept by the first: no download said again');
  assert.equal(calls.length, 1);
  assert.ok(require.resolve('@silinx/clang-arm'), 'the installed package, re-exported by the test\'s');
});
