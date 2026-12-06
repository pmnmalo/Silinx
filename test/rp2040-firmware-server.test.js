// The RP2040 node's firmware on the local server (#5494, server/rp2040-firmware.js), never the real download: a fake
// fetch and files of the test's own, pinned by their SHA-256. Downloaded once into the folder and served from it after; a
// bootrom's TypeScript words written as their bytes; a download whose SHA-256 is not the pinned one refused, nothing kept;
// an HTTP error and a network failure said; a download refused for a while (HTTP 429, 5xx) tried again (#7461); a file
// that is none refused; the page's route (/vendor/rp2040/<file>). #6922:
// a kept file checked again by another process's first use, one changed downloaded again.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let dir, rp2040Path;
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const UF2 = new TextEncoder().encode('a uf2 of the test');
const TS = '// words\nexport const bootromB1 = new Uint32Array([\n  0x20041f00, 0x000000ef,\n]);\n';
const FILES = [
  { file: 'mp.uf2', url: 'https://example.test/mp.uf2', sha256: sha(UF2), what: 'the test\'s uf2' },
  { file: 'boot.bin', url: 'https://example.test/bootrom.ts', sha256: sha(TS), what: 'the test\'s bootrom', words: true },
];
const fakeFetch = (served, calls) => async (url) => { calls.push(url); const b = served[url]; if (b === 'down') throw new Error('getaddrinfo ENOTFOUND'); return b == null ? { ok: false, status: 404 } : { ok: true, arrayBuffer: async () => (typeof b === 'string' ? new TextEncoder().encode(b) : b).buffer }; };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-rp2040-fw-'));
  process.env.SILINX_RP2040_CACHE = dir;
  ({ rp2040Path } = await import('../server/rp2040-firmware.js'));
});
after(() => { delete process.env.SILINX_RP2040_CACHE; fs.rmSync(dir, { recursive: true, force: true }); });

test('#5494 downloaded once, checked by its SHA-256, kept; the bootrom\'s words as bytes', async () => {
  const calls = [], fetch = fakeFetch({ 'https://example.test/mp.uf2': UF2, 'https://example.test/bootrom.ts': TS }, calls);
  const p = await rp2040Path('mp.uf2', { files: FILES, fetch });
  assert.equal(p, path.join(dir, 'mp.uf2'));
  assert.deepEqual([...fs.readFileSync(p)], [...UF2]);
  assert.equal(await rp2040Path('mp.uf2', { files: FILES, fetch }), p);
  assert.deepEqual(calls, ['https://example.test/mp.uf2'], 'downloaded once');
  const b = await rp2040Path('boot.bin', { files: FILES, fetch });
  assert.deepEqual([...fs.readFileSync(b)], [0x00, 0x1f, 0x04, 0x20, 0xef, 0, 0, 0]);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['boot.bin', 'boot.bin.src', 'mp.uf2']);
});

test('#5494 refused: another SHA-256 (nothing kept), an HTTP error, no network, a file that is none', async () => {
  const bad = [{ ...FILES[0], file: 'bad.uf2' }];
  await assert.rejects(rp2040Path('bad.uf2', { files: bad, fetch: fakeFetch({ 'https://example.test/mp.uf2': 'tampered' }, []) }),
    { message: `the test's uf2 downloaded from https://example.test/mp.uf2 is not the one Silinx expects (its SHA-256 ${sha(new TextEncoder().encode('tampered'))}, not ${sha(UF2)}): not used` });
  assert.ok(!fs.existsSync(path.join(dir, 'bad.uf2')));
  await assert.rejects(rp2040Path('bad.uf2', { files: bad, fetch: fakeFetch({}, []) }), { message: 'the test\'s uf2 could not be downloaded from https://example.test/mp.uf2 (HTTP 404): the RP2040 node needs it once' });
  await assert.rejects(rp2040Path('bad.uf2', { files: bad, fetch: fakeFetch({ 'https://example.test/mp.uf2': 'down' }, []) }), { message: 'the test\'s uf2 could not be downloaded from https://example.test/mp.uf2 (getaddrinfo ENOTFOUND): the RP2040 node needs it once' });
  await assert.rejects(rp2040Path('../etc/passwd'), { message: 'no RP2040 firmware file \'../etc/passwd\' (micropython-rpi-pico-v1.24.1.uf2, circuitpython-rpi-pico-v10.3.2.uf2, rp2040-bootrom-b1.bin)' });
});

test('#6922 a kept file checked again by another process: one changed (the bootrom\'s bytes, its words, the uf2) downloaded again', async () => {
  const calls = [], fetch = fakeFetch({ 'https://example.test/mp.uf2': UF2, 'https://example.test/bootrom.ts': TS }, calls);
  await rp2040Path('mp.uf2', { files: FILES, fetch }); await rp2040Path('boot.bin', { files: FILES, fetch });
  let k = 0;
  for (const [file, change] of [['mp.uf2', 'mp.uf2'], ['boot.bin', 'boot.bin'], ['boot.bin', 'boot.bin.src']]) {
    fs.writeFileSync(path.join(dir, change), 'changed');
    const { rp2040Path: fresh } = await import(`../server/rp2040-firmware.js?again=${++k}`);
    calls.length = 0;
    assert.equal(await fresh(file, { files: FILES, fetch }), path.join(dir, file));
    assert.equal(calls.length, 1, change);
    assert.notEqual(fs.readFileSync(path.join(dir, change), 'utf8'), 'changed', change);
    // (kept whole: the next process downloads nothing)
    const { rp2040Path: next } = await import(`../server/rp2040-firmware.js?whole=${k}`);
    await next(file, { files: FILES, fetch });
    assert.equal(calls.length, 1, change);
  }
});

test('#7461 a download refused for a while (HTTP 429, 503) tried again after its Retry-After or 2 s, then 4 s; three tries at most; a 404 at once', async () => {
  const answers = (...a) => { const calls = []; return { calls, fetch: async (url) => { calls.push(url); const x = a.shift(); return x === 'ok' ? { ok: true, arrayBuffer: async () => UF2.slice().buffer } : { ok: false, status: x.status, headers: new Map(x.after ? [['retry-after', x.after]] : []) }; } }; };
  const waits = [], wait = async ms => { waits.push(ms); };
  const one = name => [{ ...FILES[0], file: name }];
  let a = answers({ status: 429, after: '7' }, { status: 503 }, 'ok');
  assert.equal(await rp2040Path('r1.uf2', { files: one('r1.uf2'), fetch: a.fetch, wait }), path.join(dir, 'r1.uf2'));
  assert.equal(a.calls.length, 3);
  assert.deepEqual(waits, [7000, 4000]);
  assert.deepEqual([...fs.readFileSync(path.join(dir, 'r1.uf2'))], [...UF2]);
  // (three refusals: said with the last one's status, nothing kept; a Retry-After past 30 s waits 30 s)
  waits.length = 0;
  a = answers({ status: 429, after: '600' }, { status: 429 }, { status: 429 }, 'ok');
  await assert.rejects(rp2040Path('r2.uf2', { files: one('r2.uf2'), fetch: a.fetch, wait }), { message: 'the test\'s uf2 could not be downloaded from https://example.test/mp.uf2 (HTTP 429): the RP2040 node needs it once' });
  assert.equal(a.calls.length, 3);
  assert.deepEqual(waits, [30000, 4000]);
  assert.ok(!fs.existsSync(path.join(dir, 'r2.uf2')));
  // (a 404 is no refusal for a while: said at once)
  waits.length = 0;
  a = answers({ status: 404 }, 'ok');
  await assert.rejects(rp2040Path('r3.uf2', { files: one('r3.uf2'), fetch: a.fetch, wait }), { message: /\(HTTP 404\)/ });
  assert.equal(a.calls.length, 1);
  assert.deepEqual(waits, []);
});
