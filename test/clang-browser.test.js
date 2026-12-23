// clang and lld's packages downloaded by the browser's editions (web/js/clang-browser.js: @silinx/clang-arm, #5904,
// @silinx/clang-riscv, #9232): the log's line has each package's own size, the one the local server says of it
// (server/clang-arm.js, server/clang-riscv.js). Their downloads refused by a fetch of the test's own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './ui/core-hooks.js';
import { scratchEnv } from './server-helpers.js';
import { clangArm } from '../server/clang-arm.js';
import { clangRiscv } from '../server/clang-riscv.js';

const { runClangIn } = await import('../web/js/clang-browser.js');

const DIRS = ['SILINX_CLANG_ARM_DIR', 'SILINX_CLANG_RISCV_DIR'], kept = DIRS.map((k) => process.env[k]), fetched = globalThis.fetch;
const fetchFn = async () => { throw new Error('offline'); };
let tmp;
before(async () => {
  tmp = await scratchEnv('silinx-clang-browser-');
  DIRS.forEach((k) => { process.env[k] = path.join(tmp, k); });
  globalThis.fetch = fetchFn;
});
after(() => {
  globalThis.fetch = fetched;
  DIRS.forEach((k, i) => { if (kept[i] === undefined) delete process.env[k]; else process.env[k] = kept[i]; });
  fs.rmSync(tmp, { recursive: true, force: true });
});

for (const [pkg, mb, server] of [['clang-arm', 30, (o) => clangArm({ installed: false, ...o })], ['clang-riscv', 24, (o) => clangRiscv({ installed: path.join('none', 'here'), ...o })]]) {
  test(`#9232 ${pkg}'s download in the browser: its own size said, about ${mb} MB, as the local server's`, async () => {
    const url = `https://registry.test/${pkg}.tgz`, log = [], said = [];
    await assert.rejects(runClangIn({ url, integrity: 'sha512-x' }, ['--version'], {}, (l) => log.push(l), 'clang', pkg), { message: `clang could not be downloaded from ${url} (offline)` });
    assert.deepEqual(log, [`Downloading clang and lld (about ${mb} MB, from registry.test: once, then kept by this browser)…`]);
    await assert.rejects(server({ log: (l) => said.push(l), fetchFn }), /could not be downloaded/);
    assert.deepEqual(said.map((l) => /about \d+ MB/.exec(l)?.[0]), [`about ${mb} MB`]);
  });
}
