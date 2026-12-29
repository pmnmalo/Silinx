// The release zip's device descriptions in Brotli (#11182): scripts/zip-devices.mjs writes them, the same JSON, and the
// toolchain's Node side (packages/silinx-fpga/src/fpga/device-node.js) finds and loads them as it does the gzipped ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliDevices } from '../scripts/zip-devices.mjs';
import { loadDeviceCache, shippedDevicePath } from '../packages/silinx-fpga/src/fpga/device-node.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG = path.join(ROOT, 'packages/silinx-fpga');
const PART = 'xc3s100ecp132-4';

// an app's folder with the toolchain's sources and the devices given: { file: bytes }
function appWith(t, devices) {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-zip-devices-'));
  t.after(() => fs.rmSync(app, { recursive: true, force: true }));
  const pkg = path.join(app, 'packages/silinx-fpga'), dir = path.join(pkg, 'devices');
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, b] of Object.entries(devices)) fs.writeFileSync(path.join(dir, f), b);
  return { app, pkg, dir };
}

test('brotliDevices: each description in Brotli, the same JSON, its gzip gone; the folder\'s other files kept', (t) => {
  const json = JSON.stringify({ part: 'a', wires: Array.from({ length: 5000 }, (_, i) => `W${i % 700}`) });
  const { app, dir } = appWith(t, { 'a-4.json.gz': zlib.gzipSync(json), 'b-3.json.gz': zlib.gzipSync('{}'), 'README.md': 'x' });
  const before = ['a-4', 'b-3'].reduce((n, f) => n + fs.statSync(path.join(dir, `${f}.json.gz`)).size, 0);
  const r = brotliDevices(app);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['README.md', 'a-4.json.br', 'b-3.json.br', 'brotli.json']);
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'brotli.json'), 'utf8')), { 'a-4.json.br': sha('a-4.json.br'), 'b-3.json.br': sha('b-3.json.br') });
  assert.equal(zlib.brotliDecompressSync(fs.readFileSync(path.join(dir, 'a-4.json.br'))).toString(), json);
  assert.equal(zlib.brotliDecompressSync(fs.readFileSync(path.join(dir, 'b-3.json.br'))).toString(), '{}');
  assert.deepEqual(r, { files: 2, before, after: ['a-4', 'b-3'].reduce((n, f) => n + fs.statSync(path.join(dir, `${f}.json.br`)).size, 0) });
  // a second run finds nothing left to write, and keeps the checksums
  assert.deepEqual(brotliDevices(app), { files: 0, before: 0, after: 0 });
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'brotli.json'), 'utf8'))).length, 2);
});

test('brotliDevices: a damaged description is an error, its file kept', (t) => {
  const { app, dir } = appWith(t, { 'a-4.json.gz': Buffer.from('not gzip') });
  assert.throws(() => brotliDevices(app), /incorrect header check/);
  assert.deepEqual(fs.readdirSync(dir), ['a-4.json.gz']);
});

test('a real description: under half its gzip, found at any speed grade and loaded as the gzipped one', async (t) => {
  const { app, pkg, dir } = appWith(t, { [`${PART}.json.gz`]: fs.readFileSync(shippedDevicePath(PART)) });
  const { files, before, after } = brotliDevices(app);
  assert.equal(files, 1);
  assert.ok(after < before / 2, `${after} of ${before} bytes`);
  // the toolchain's module in that app, its devices folder beside it, with no description of the user's own
  fs.cpSync(path.join(PKG, 'src'), path.join(pkg, 'src'), { recursive: true });
  fs.copyFileSync(path.join(PKG, 'package.json'), path.join(pkg, 'package.json'));
  const config = process.env.SILINX_CONFIG_DIR;
  process.env.SILINX_CONFIG_DIR = path.join(app, 'config');
  t.after(() => { if (config === undefined) delete process.env.SILINX_CONFIG_DIR; else process.env.SILINX_CONFIG_DIR = config; });
  const node = await import(pathToFileURL(path.join(pkg, 'src/fpga/device-node.js')).href);
  const br = path.join(node.SHIPPED_DEVICES_DIR, `${PART}.json.br`);
  assert.equal(fs.realpathSync(node.SHIPPED_DEVICES_DIR), fs.realpathSync(dir));
  assert.equal(node.shippedDevicePath(PART), br);
  assert.equal(node.findDeviceGraph(PART), br);
  assert.equal(node.findDeviceGraph(PART.replace(/4$/, '5')), br);
  const a = node.loadDeviceCache(PART), b = loadDeviceCache(shippedDevicePath(PART));
  assert.deepEqual([a.part, a.nodeCount], [b.part, b.nodeCount]);
  assert.deepEqual(node.loadDeviceCache(br).part, b.part);
  // a new release unpacked over an older one, whose .json.gz stays beside: the new one is read, at any speed grade
  const old = path.join(dir, `${PART}.json.gz`);
  fs.writeFileSync(old, zlib.gzipSync('{}'));
  assert.equal(node.shippedDevicePath(PART), br);
  for (const part of [PART, PART.replace(/4$/, '5')]) {
    assert.equal(node.findDeviceGraph(part), br);
    assert.equal(node.loadDeviceCache(part).nodeCount, b.nodeCount);
  }
  fs.rmSync(old);
  // the user's own description, in gzip, still comes first
  const own = node.deviceCachePath(PART);
  fs.mkdirSync(path.dirname(own), { recursive: true });
  fs.writeFileSync(own, zlib.gzipSync('{}'));
  assert.equal(node.findDeviceGraph(PART), own);
  fs.rmSync(own);
  // damaged: cut short, or one bit changed, which Brotli alone may not see; its file named, and what to do
  const good = fs.readFileSync(br), damaged = (why) => ({ message: `the device description ${br} is damaged (${why}): install Silinx again` });
  const flipped = Buffer.from(good);
  flipped[good.length >> 1] ^= 1;
  for (const bad of [good.subarray(0, 1000), flipped]) {
    fs.writeFileSync(br, bad);
    assert.throws(() => node.loadDeviceCache(PART), damaged('its SHA-256 is not the one it was released with'));
  }
  // with no checksums, what Brotli says
  fs.rmSync(path.join(dir, 'brotli.json'));
  fs.writeFileSync(br, good.subarray(0, 1000));
  assert.throws(() => node.loadDeviceCache(PART), /^Error: the device description .+\.json\.br is damaged \(.+\): install Silinx again$/);
  // missing: none found, and the error says how to build one
  fs.rmSync(br);
  assert.equal(node.findDeviceGraph(PART), null);
  assert.throws(() => node.loadDeviceCache(PART), /^Error: no routing graph of xc3s100ecp132-4: build it from your ISE's device report/);
});

// the app's folders given copied from the repository, its description in Brotli; run(...): node there, with no description of the user's own
function zipApp(t, folders) {
  const { app, dir } = appWith(t, { [`${PART}.json.gz`]: fs.readFileSync(shippedDevicePath(PART)) });
  brotliDevices(app);
  // (the packages' own descriptions and installed modules left out)
  const filter = (f) => !/^packages\/[^/]+\/(devices|node_modules)$/.test(path.relative(ROOT, f).replaceAll(path.sep, '/'));
  for (const f of folders) fs.cpSync(path.join(ROOT, f), path.join(app, f), { recursive: true, filter });
  const run = (...args) => {
    const r = spawnSync(process.execPath, args, { cwd: app, encoding: 'utf8', env: { ...process.env, SILINX_CONFIG_DIR: path.join(app, 'config') } });
    return { status: r.status, out: r.stdout, err: r.stderr };
  };
  return { app, dir, run };
}

test('gen-package-io in the release zip: the pins of its Brotli descriptions; with none, a message and nothing written (#11248)', async (t) => {
  const { app, dir, run } = zipApp(t, ['packages/silinx-fpga/src', 'packages/silinx-fpga/package.json', 'package.json', 'scripts/gen-package-io.mjs']);
  const file = path.join(app, 'core/package-io.js'), { PACKAGE_IO } = await import('../core/package-io.js');
  fs.mkdirSync(path.dirname(file));
  const read = async (n) => (await import(`${pathToFileURL(file).href}?${n}`)).PACKAGE_IO;
  const done = { status: 0, out: 'xc3s100e-cp132: 72 I/O, 11 input-only\n', err: '' };
  assert.deepEqual(run('scripts/gen-package-io.mjs'), done);
  assert.deepEqual(await read(1), { 'xc3s100e-cp132': PACKAGE_IO['xc3s100e-cp132'] });
  // an older release's .json.gz beside it: the part once, the new one's
  fs.writeFileSync(path.join(dir, `${PART}.json.gz`), zlib.gzipSync('{}'));
  assert.deepEqual(run('scripts/gen-package-io.mjs'), done);
  assert.deepEqual(await read(2), { 'xc3s100e-cp132': PACKAGE_IO['xc3s100e-cp132'] });
  // no description, then no folder
  fs.writeFileSync(file, 'kept');
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
  for (const last of [false, true]) {
    if (last) fs.rmdirSync(dir);
    const r = run('scripts/gen-package-io.mjs');
    assert.deepEqual([r.status, r.out], [1, '']);
    assert.match(r.err, /^no device description \(\.json\.gz, \.json\.br\) in .+devices: core\/package-io\.js not written\n$/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'kept');
  }
});

test('measure-power\'s estimate in the release zip, its description in Brotli: the repository\'s (#11248)', { timeout: 300000 }, (t) => {
  const { app, run } = zipApp(t, ['core', 'server', 'examples', 'scripts', 'packages', 'package.json']);
  fs.symlinkSync(fs.realpathSync(path.join(ROOT, 'node_modules')), path.join(app, 'node_modules'), 'junction');
  const code = "const { silinxEstimate } = await import('./scripts/measure-power.mjs'); const r = await silinxEstimate('gates-fpga', { board: 'basys2', variant: '100' }, { placements: 1 }); console.log(JSON.stringify(r.estimate));";
  const zip = run('--input-type=module', '-e', code);
  assert.deepEqual([zip.status, zip.err], [0, '']);
  const here = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: ROOT, encoding: 'utf8' });
  assert.deepEqual([here.status, here.stderr], [0, '']);
  assert.ok(JSON.parse(zip.out).totalMw > 0);
  assert.equal(zip.out, here.stdout);
});
