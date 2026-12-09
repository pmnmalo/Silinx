// A microcontroller's build that fails keeps the record of its last good build (#7947, server/system-plan.js
// emptyBuildFolder): its image, the last good build's, out of date once a source changed since, so the next run builds it
// again and says why it fails, rather than running the old image as one written by hand (an image with no record is never
// rebuilt). clock-pic24's Try it on the bench: built and run; its C broken: built first, its error by file and line, no
// run; tried again: the same, its old .hex not run; its C mended: the last good build's .hex run; edited: built, run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import './xc16-example-build.mjs';   // (Silinx's XC16 kept in the tests' shared folder)
import { XC16_OPEN_NAME } from '../core/xc16-pin.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-firmware-failed-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { emptyBuildFolder } = await import('../server/system-plan.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);

test('#7947 emptyBuildFolder: everything taken away but the record of the last build; none: an empty folder; no folder: made', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-empty-build-'));
  try {
    const dir = path.join(root, 'firmware');
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src/main.c'), 'int main(void) { return 0; }\n');
    fs.writeFileSync(path.join(dir, 'built-from.json'), '{"sources":{"pic/main.c":"abc"}}\n');
    await emptyBuildFolder(dir);
    assert.deepEqual(fs.readdirSync(dir), ['built-from.json']);
    assert.equal(fs.readFileSync(path.join(dir, 'built-from.json'), 'utf8'), '{"sources":{"pic/main.c":"abc"}}\n');
    fs.rmSync(path.join(dir, 'built-from.json'));
    fs.writeFileSync(path.join(dir, 'a.o'), '');
    await emptyBuildFolder(dir);
    assert.deepEqual(fs.readdirSync(dir), []);
    await emptyBuildFolder(path.join(root, 'new'));
    assert.deepEqual(fs.readdirSync(path.join(root, 'new')), []);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('#7947 clock-pic24\'s Try it on the bench after a build that failed: built again and the failure said, its old .hex never run', async () => {
  const name = 'clock_failed';
  assert.equal((await call('new_project_from_example', { example: 'clock-pic24', name })).isError, false);
  const tryIt = () => call('try_it', { project: name, bench: true, time_ns: 10e6, controls: [] });
  const PROGRAM = `System node pic: its program (2 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2), in build/nodes/pic/firmware/.`;
  const first = await tryIt();
  assert.equal(first.isError, false, first.text);
  assert.deepEqual(lines(first.text).slice(0, 3), ['Building pic\'s firmware first (no pic/build/clock.hex yet)', PROGRAM, 'System node pic: its firmware pic/build/clock.hex, 463 program word(s).']);
  assert.ok(lines(first.text).includes('Try it: bench: 10 ms simulated.'), first.text);
  const good = await P.readFile(name, 'pic/build/clock.hex');
  // (its C broken: built first, its error by file and line, the run not started; twice)
  const src = await P.readFile(name, 'pic/clock.c');
  await P.writeFile(name, 'pic/clock.c', src.replace('if (++hours == 24) hours = 0;', 'if (++hours == 24) hours = 0'));
  for (const k of [1, 2]) {
    const r = await tryIt();
    assert.equal(r.isError, true, `${k}: ${r.text}`);
    assert.deepEqual(lines(r.text), [
      'try_it: Building pic\'s firmware first (pic/clock.c changed since its last build)',
      PROGRAM,
      'ERROR: pic/clock.c:25:1: expected \';\' before \'}\' token',
      'ERROR: System node pic: pic: its program did not compile (1 error(s), 0 warning(s))',
      'Try it: bench: pic: its firmware pic/build/clock.hex did not build: its program did not compile (1 error(s), 0 warning(s))',
    ], `${k}`);
    // (the last good build's image left, its record kept)
    assert.equal(await P.readFile(name, 'pic/build/clock.hex'), good);
    assert.ok(fs.existsSync(path.join(P.projectDir(name), 'build/nodes/pic/firmware/built-from.json')), `${k}`);
  }
  // (its C mended, as it was at its last good build: its image that build's, up to date, run as it is)
  await P.writeFile(name, 'pic/clock.c', src);
  const mended = await tryIt();
  assert.equal(mended.isError, false, mended.text);
  assert.equal(lines(mended.text)[0], 'Try it: bench: 10 ms simulated.');
  assert.deepEqual([mended.data.warnings, mended.data.errors], [[], []]);
  // (edited again, a good change: built again, run)
  await P.writeFile(name, 'pic/clock.c', `${src}\n/* edited */\n`);
  const edited = await tryIt();
  assert.equal(edited.isError, false, edited.text);
  assert.deepEqual(lines(edited.text).slice(0, 3), ['Building pic\'s firmware first (pic/clock.c changed since its last build)', PROGRAM, 'System node pic: its firmware pic/build/clock.hex, 463 program word(s).']);
  assert.ok(lines(edited.text).includes('Try it: bench: 10 ms simulated.'), edited.text);
});
