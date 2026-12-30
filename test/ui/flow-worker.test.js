// UI (#11935): the local server's flow worker (web/js/open-flow-worker.js), a module worker, starts in every browser and runs
// clang, as Try it of a C function has it run. In Firefox 162 it did not: a module it loads imported another in the background
// while the worker's modules were being evaluated. (The static editions' worker is one embedded script:
// test/ui/standalone.test.js.) Of the browsers' cross-browser set (scripts/test-browsers.mjs).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });

uiTest('#11935 regression: the flow\'s worker starts on the local server\'s page and compiles a C function by clang; its error by its line', () => env, async (page) => {
  const run = (text) => page.eval(async (c) => {
    const { runBrowserClang } = await import('/js/open-flow-browser.js');
    const r = await runBrowserClang({ args: ['--target=thumbv7em-none-eabi', '-c', 'f.c', '-o', 'f.o'], tree: { 'f.c': c } });
    return { ok: r.ok, error: r.error ?? null, code: r.code, text: r.text, made: (r.files?.['f.o']?.length ?? 0) > 0 };
  }, text);
  assert.deepEqual(await run('int add(int a, int b) { return a + b; }\n'), { ok: true, error: null, code: 0, text: '', made: true });
  const bad = await run('int add(int a) {\n  return a + b;\n}\n');
  assert.deepEqual([bad.ok, bad.code, bad.made], [true, 1, false]);
  assert.match(bad.text, /^f\.c:2:14: error: use of undeclared identifier 'b'$/m);
}, { timeout: 120000 });
