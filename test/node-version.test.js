// The Node.js Silinx needs (#7921): core/node-version.js, the CLI's check at start, the launchers', package.json's
// engines, and what a Yosys run says on a Node.js (or browser) without WebAssembly's exnref.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { NODE_ENGINES, NODE_NEEDED, nodeSupported, nodeVersionError } from '../core/node-version.js';
import { yosysError, yosysWorkerSource } from '../packages/silinx-fpga/src/synth-open.js';
import { engineTooOld } from '../packages/silinx-fpga/src/synth-open-yosys.js';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('#7921 the versions that run Silinx: 22 from 22.22.3, 24 from 24.15.0, every one from 25; 18, 20, 23 none', () => {
  const ok = ['22.22.3', '22.23.5', 'v22.24.0', '24.15.0', '24.24.0', '25.0.0', '26.14.0', '30.1.2'];
  const old = ['16.20.2', '18.20.2', '20.12.2', '20.19.5', '21.7.3', '22.11.0', '22.19.0', '22.22.2', '23.11.1', '24.0.0', '24.14.1', '', 'x'];
  for (const v of ok) assert.equal(nodeSupported(v), true, v);
  for (const v of old) assert.equal(nodeSupported(v), false, v);
});

test('#7921 an older Node.js refused with one line: the version needed and the one found', () => {
  assert.equal(nodeVersionError('22.11.0'), 'Silinx needs Node.js 22.22.3 or later on 22, or 24.15.0 or later (its Yosys runs WebAssembly with exnref); this is Node.js 22.11.0: install the current LTS version from https://nodejs.org');
  assert.equal(nodeVersionError('v20.12.2'), nodeVersionError('22.11.0').replace('22.11.0', '20.12.2'));
  assert.equal(nodeVersionError('24.15.0'), null);
  // (the one running the tests: CI's 22, the current LTS)
  assert.equal(nodeVersionError(), null);
});

test('#7921 package.json\'s engines says the same', () => {
  assert.equal(JSON.parse(read('package.json')).engines.node, NODE_ENGINES);
  assert.equal(NODE_ENGINES, '^22.22.3 || >=24.15.0');
});

test('#7921 the CLI checks before any command; this Node.js passes', () => {
  const src = read('bin/silinx.js');
  assert.ok(src.indexOf('nodeVersionError()') > 0 && src.indexOf('nodeVersionError()') < src.indexOf('process.argv.slice(2)'), 'the check before the command');
  const out = execFileSync(process.execPath, ['bin/silinx.js', 'help'], { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.doesNotMatch(out, /Silinx needs Node\.js/);
});

test('#7921 the launchers check with the same module, as their folder\'s', () => {
  const check = 'node -e "import(\'./core/node-version.js\').then(m => { const e = m.nodeVersionError(); if (e) { console.log(e); process.exit(1); } })"';
  for (const f of ['start-silinx.sh', 'Start Silinx.command', 'Start Silinx.bat']) {
    const src = read(f);
    assert.ok(src.includes(check), f);
    assert.doesNotMatch(src, />= 18/, f);
  }
  // (the check as they run it: this Node.js passes, an older one prints its line and fails)
  const run = v => { try { return execFileSync(process.execPath, ['-e', `import('./core/node-version.js').then(m => { const e = m.nodeVersionError(${v}); if (e) { console.log(e); process.exit(1); } })`], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }); } catch (e) { return `${e.status}: ${e.stdout}`; } };
  assert.equal(run(''), '');
  assert.equal(run("'22.11.0'"), `1: ${nodeVersionError('22.11.0')}\n`);
});

test('#7921 a Yosys run without WebAssembly\'s exnref says the Node.js needed, not V8\'s message', () => {
  const v8 = "WebAssembly.compileStreaming(): invalid value type 'exn', enable with --experimental-wasm-exnref";
  const said = 'Yosys failed: this Node.js or browser is too old for its WebAssembly (exception handling with exnref): Silinx needs Node.js 22.22.3 or later on 22, or 24.15.0 or later, or a current browser';
  assert.deepEqual(yosysError(new Error(v8)), { message: said, code: undefined, crash: true });
  assert.equal(engineTooOld(v8), said);
  assert.ok(said.includes(NODE_NEEDED));
  // (another error as before)
  assert.equal(engineTooOld('Out of memory'), null);
  assert.equal(yosysError(new RangeError('Out of memory')).message, 'Yosys failed: Out of memory');
  // (the browser's worker has it too: yosysError's copy in its source, with no helper)
  const src = yosysWorkerSource('yosys.js');
  const fn = new Function(`${src.slice(src.indexOf('const yosysError = '), src.indexOf('const quietLines = '))} return yosysError;`)();
  assert.equal(fn(new Error(v8)).message, said);
});
