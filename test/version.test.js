import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, VERSION } from '../core/version.js';
import { isSilinxTag, silinxRelease, latestSilinxRelease } from '../core/silinx-release.js';

test('compareVersions orders releases numerically', () => {
  assert.ok(compareVersions('15.10.0', '15.9.9') > 0);
  assert.ok(compareVersions('v15.3.0', '15.3.0') === 0);
  assert.ok(compareVersions('15.3', '15.3.1') < 0);
  assert.ok(compareVersions('999.0.0', VERSION) > 0); // (far above any release, #9151)
});

// #7537: the repository's Latest release may be a package's (micropython-wasm-v1.29.0-1, silinx-fpga-v…): Silinx's own is the
// newest vX.Y.Z, no draft nor prerelease
test('#7537 isSilinxTag and silinxRelease: Silinx\'s own tags only, the newest, no draft nor prerelease', () => {
  assert.deepEqual(['v15.30.0', 'v16.0.0', 'micropython-wasm-v1.29.0-1', 'silinx-fpga-v0.9.0', 'silinx-pic24-v1.0.0', '@silinx/avr-gcc-v1.0.0', '15.30.0', 'v15.30', 'v15.30.0-rc1', '', null]
    .map(isSilinxTag), [true, true, false, false, false, false, false, false, false, false, false]);
  const list = [
    { tag_name: 'micropython-wasm-v1.29.0-1' }, { tag_name: 'v15.9.0' }, { tag_name: 'silinx-fpga-v2.0.0' }, { tag_name: 'v15.30.0' },
    { tag_name: 'v15.31.0', draft: true }, { tag_name: 'v16.0.0', prerelease: true }, { tag_name: 'v15.10.2' }, null,
  ];
  assert.equal(silinxRelease(list).tag_name, 'v15.30.0');
  assert.equal(silinxRelease([{ tag_name: 'micropython-wasm-v1.29.0-1' }]), null);
  assert.equal(silinxRelease(null), null);
  assert.equal(silinxRelease({ message: 'Not Found' }), null);
});

test('#7537 latestSilinxRelease: the Latest when it is Silinx\'s (one request), else Silinx\'s newest of the list; GitHub\'s refusals', async () => {
  const fake = (answers) => { const calls = []; const f = async (u) => { calls.push(u.replace('https://api.github.com/repos/o/r/', '')); const a = answers[calls.at(-1)]; return { ok: a.status === 200, status: a.status, json: async () => a.body }; }; return { f, calls }; };
  let g = fake({ 'releases/latest': { status: 200, body: { tag_name: 'v15.30.0' } } });
  assert.equal((await latestSilinxRelease('o/r', g.f)).tag_name, 'v15.30.0');
  assert.deepEqual(g.calls, ['releases/latest']);
  g = fake({ 'releases/latest': { status: 200, body: { tag_name: 'micropython-wasm-v1.29.0-1' } }, 'releases?per_page=100': { status: 200, body: [{ tag_name: 'micropython-wasm-v1.29.0-1' }, { tag_name: 'v15.30.0' }, { tag_name: 'v15.29.1' }] } });
  assert.equal((await latestSilinxRelease('o/r', g.f)).tag_name, 'v15.30.0');
  assert.deepEqual(g.calls, ['releases/latest', 'releases?per_page=100']);
  g = fake({ 'releases/latest': { status: 200, body: { tag_name: 'x' } }, 'releases?per_page=100': { status: 200, body: [] } });
  await assert.rejects(latestSilinxRelease('o/r', g.f), /^Error: no Silinx release found on GitHub$/);
  await assert.rejects(latestSilinxRelease('o/r', fake({ 'releases/latest': { status: 403 } }).f), /GitHub rate limit reached, try again later/);
  await assert.rejects(latestSilinxRelease('o/r', fake({ 'releases/latest': { status: 500 } }).f), /GitHub answered 500/);
});
