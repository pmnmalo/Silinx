// The pinned firmwares CI keeps between runs (#10693): the folder they are fetched into, what the job is told, one that
// cannot be had; the download they share, tried again when it is refused for a while. No network and no real wait: the
// answers are the test's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fetchBytes } from '../server/fetch-tries.js';
import { fetchFirmwares, firmwares, FOLDERS } from '../scripts/fetch-firmwares.mjs';
import { RP2040_FILES, RP2350_FILES } from '../core/rp2040-firmware.js';
import { MICROBIT_FIRMWARE } from '../core/microbit-firmware.js';
import { UVM_TARBALL } from '../core/uvm-lib.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-firmwares-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const BYTES = Buffer.from('a firmware'), sha256 = crypto.createHash('sha256').update(BYTES).digest('hex');
// (a fetch that gives `a` in turn: a status, an error's message; the waits asked for)
function answers(...a) {
  const calls = [], waits = [];
  return { calls, waits, wait: async ms => { waits.push(ms); }, fetch: async url => {
    calls.push(url);
    const x = a.shift();
    if (typeof x === 'string') throw new Error(x);
    return new Response(x === 200 ? BYTES : 'no', { status: x });
  } };
}

test('#10693 a download refused for a while tried three times, after 2 s and 4 s; a 404 and a network error at once', async () => {
  let a = answers(503, 429, 200);
  assert.deepEqual(Buffer.from(await fetchBytes('https://example.test/f', a)), BYTES);
  assert.deepEqual([a.calls.length, a.waits], [3, [2000, 4000]]);
  a = answers(503, 503, 503, 200);
  await assert.rejects(fetchBytes('https://example.test/f', a), { message: 'HTTP 503' });
  assert.deepEqual([a.calls.length, a.waits], [3, [2000, 4000]]);
  for (const [x, message] of [[404, 'HTTP 404'], ['getaddrinfo ENOTFOUND', 'getaddrinfo ENOTFOUND']]) {
    a = answers(x, 200);
    await assert.rejects(fetchBytes('https://example.test/f', a), { message });
    assert.deepEqual([a.calls.length, a.waits], [1, []]);
  }
});

test('#10693 the micro:bit\'s firmware and the ESP32\'s MicroPython build tried again as the Pico\'s', async (t) => {
  const kept = Object.fromEntries(['SILINX_MICROBIT_CACHE', 'SILINX_MICROPYTHON_JSPI_CACHE'].map(k => [k, process.env[k]]));
  t.after(() => { for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  for (const k of Object.keys(kept)) process.env[k] = path.join(tmp, k);
  const { microbitFirmwarePath } = await import('../server/microbit-firmware.js');
  const { micropythonJspiPath } = await import('../server/micropython-jspi.js');
  const f = { file: 'f.bin', url: 'https://example.test/f.bin', what: 'the test\'s file', sha256 };
  for (const get of [a => microbitFirmwarePath('f.bin', { f, ...a }), a => micropythonJspiPath('f.bin', { files: [f], ...a })]) {
    const a = answers(503, 200);
    assert.deepEqual(fs.readFileSync(await get(a)), BYTES);
    assert.deepEqual([a.calls.length, a.waits], [2, [2000]]);
  }
});

test('#10693 every pinned firmware is fetched, each once', async () => {
  assert.deepEqual((await firmwares()).map(f => f.file), [...RP2040_FILES, ...RP2350_FILES, MICROBIT_FIRMWARE, UVM_TARBALL].map(f => f.file));
});

test('#10693 the job told the folders and whether every file is there; one that cannot be had is a warning, the others fetched', async () => {
  const run = async (name, files) => {
    const dir = path.join(tmp, name), env = { GITHUB_ENV: `${dir}.env`, GITHUB_OUTPUT: `${dir}.out` }, lines = [];
    const failed = await fetchFirmwares(dir, { files: files(dir), env, log: l => lines.push(l) });
    const told = fs.readFileSync(env.GITHUB_ENV, 'utf8');
    assert.equal(told, Object.entries(FOLDERS).map(([k, d]) => `${k}=${path.join(dir, d)}\n`).join(''));
    for (const [k, d] of Object.entries(FOLDERS)) assert.equal(env[k], path.join(dir, d));
    return [failed, lines, fs.readFileSync(env.GITHUB_OUTPUT, 'utf8')];
  };
  const good = file => dir => ({ file, get: async () => path.join(dir, file) }), bad = () => ({ file: 'b', get: async () => { throw new Error('b could not be downloaded (HTTP 503)'); } });
  assert.deepEqual(await run('whole', d => [good('a')(d), good('c')(d)]), [[], ['a: a', 'c: c'], 'complete=true\n']);
  assert.deepEqual(await run('part', d => [good('a')(d), bad(), good('c')(d)]),
    [['b could not be downloaded (HTTP 503)'], ['a: a', '::warning::b could not be downloaded (HTTP 503)', 'c: c'], 'complete=false\n']);
});
