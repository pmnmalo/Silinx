// The release zip's device descriptions in Brotli (#11182): scripts/zip-devices.mjs writes them, the same JSON, and the
// toolchain's Node side (packages/silinx-fpga/src/fpga/device-node.js) finds and loads them as it does the gzipped ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliDevices } from '../scripts/zip-devices.mjs';
import { loadDeviceCache, shippedDevicePath } from '../packages/silinx-fpga/src/fpga/device-node.js';

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'packages/silinx-fpga');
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
