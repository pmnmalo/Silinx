// Where an ESP32 node's JSPI build is (#7784, core/micropython-jspi.js micropythonJspiBase): the browser edition's in its
// site's assets (its page served, or opened from a file: the site's), the local server's /vendor/micropython-jspi/, none
// where neither resolves (a Worker's Blob address, the page's given to it); and the back end's fallback: the build not
// loaded, JSPI not forced, the Worker + Atomics back end, said in the console (English, Portuguese); forced, the error.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { micropythonJspiBase, MICROPYTHON_JSPI_RELEASE } from '../core/micropython-jspi.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const esp = await import('../core/system-sim-esp32.js');
const { t, lateDictionaries } = await import('../web/js/i18n.js');

const LAYOUT = { dir: 'dev-abc/', micropythonJspi: `vendor/micropython-jspi/${MICROPYTHON_JSPI_RELEASE}/`, site: 'https://pmnmalo.github.io/Silinx/dev/' };
const WA = globalThis.WebAssembly, JSPI = { ...WA, Suspending: function () {}, promising: () => {} };
after(() => { globalThis.WebAssembly = WA; });

test('#7784 the JSPI build\'s folder: the site\'s assets, the local server\'s, none from a Blob', () => {
  const R = MICROPYTHON_JSPI_RELEASE;
  // (the browser edition: its site's assets, under its folder; dev/ the development build's)
  assert.equal(micropythonJspiBase({ layout: LAYOUT, href: 'https://pmnmalo.github.io/Silinx/dev/' }), `https://pmnmalo.github.io/Silinx/dev/assets/vendor/micropython-jspi/${R}/`);
  assert.equal(micropythonJspiBase({ layout: LAYOUT, href: 'https://pmnmalo.github.io/Silinx/index.html?esp32=jspi#x' }), `https://pmnmalo.github.io/Silinx/assets/vendor/micropython-jspi/${R}/`);
  // (Silinx.html opened from a file, from a Blob: its site's)
  assert.equal(micropythonJspiBase({ layout: LAYOUT, href: 'file:///C:/Downloads/Silinx.html' }), `https://pmnmalo.github.io/Silinx/dev/assets/vendor/micropython-jspi/${R}/`);
  assert.equal(micropythonJspiBase({ layout: LAYOUT, href: 'blob:null/1234' }), `https://pmnmalo.github.io/Silinx/dev/assets/vendor/micropython-jspi/${R}/`);
  // (the local server: its route, whatever the page's path)
  assert.equal(micropythonJspiBase({ layout: undefined, href: 'http://localhost:3000/' }), 'http://localhost:3000/vendor/micropython-jspi/');
  assert.equal(micropythonJspiBase({ layout: undefined, href: 'http://localhost:3000/some/page.html?q=1' }), 'http://localhost:3000/vendor/micropython-jspi/');
  // (a Worker started from a Blob, no layout: none; nor anywhere without an address)
  assert.equal(micropythonJspiBase({ layout: undefined, href: 'blob:http://localhost:3000/5f0e' }), null);
  assert.equal(micropythonJspiBase({ layout: undefined, href: undefined }), null);
  // (Node: no address, no layout)
  assert.equal(micropythonJspiBase(), null);
});

test('#7784 the build not loaded and JSPI not forced: the Worker + Atomics back end, said; forced: its error', async () => {
  globalThis.WebAssembly = JSPI;
  const spawned = [];
  esp.setEsp32Spawner(async (sab) => { spawned.push(sab); return { terminate() {} }; });
  esp.setEsp32JspiLoader(async () => { throw new Error("Failed to resolve module specifier '/vendor/micropython-jspi/micropython.mjs'"); });
  assert.equal(esp.esp32Backend(), 'jspi');
  await esp.prepareEsp32(['esp']);
  assert.equal(spawned.length, 1);
  const node = new esp.Esp32Node({ id: 'esp', program: { name: 'esp/main.py', data: 'print(1)\n' } });
  const note = "Silinx's MicroPython build for JSPI not loaded (Failed to resolve module specifier '/vendor/micropython-jspi/micropython.mjs')";
  assert.deepEqual([node.backend, node.fallback, node.log], ['worker', note, []]);
  const engines = esp.esp32Engines({ nodes: new Map([['esp', node]]) });
  assert.deepEqual(engines, { esp: { backend: 'worker', note } });
  const line = `Emulate Bench: ${esp.esp32EngineText('esp', engines.esp)}.`;
  assert.equal(line, `Emulate Bench: ESP32 esp: MicroPython in a Worker (Atomics): ${note}.`);
  await lateDictionaries;
  assert.equal(t(esp.esp32EngineText('esp', engines.esp)),
    "ESP32 esp: MicroPython num Worker (Atomics): a compilação do MicroPython do Silinx para JSPI não foi carregada (Failed to resolve module specifier '/vendor/micropython-jspi/micropython.mjs')");
  // (the lines of before, unchanged)
  assert.equal(esp.esp32EngineText('esp', 'jspi'), 'ESP32 esp: MicroPython on this thread (JSPI)');
  assert.equal(esp.esp32EngineText('esp', 'worker'), 'ESP32 esp: MicroPython in a Worker (Atomics)');
  assert.equal(t('ESP32 esp: MicroPython in a Worker (Atomics)'), 'ESP32 esp: MicroPython num Worker (Atomics)');
  // (forced: JSPI's error, no Worker)
  await assert.rejects(esp.prepareEsp32(['esp2'], { backend: 'jspi' }), { message: "Failed to resolve module specifier '/vendor/micropython-jspi/micropython.mjs'" });
  assert.equal(spawned.length, 1);
  // (forced the Worker: no note)
  await esp.prepareEsp32(['esp3'], { backend: 'worker' });
  const w = new esp.Esp32Node({ id: 'esp3', program: { name: 'esp/main.py', data: '' } });
  assert.deepEqual([w.backend, w.fallback, esp.esp32Engines({ nodes: new Map([['esp3', w]]) })], ['worker', null, { esp3: 'worker' }]);
});

test('#7784 a page\'s or a worker\'s loader: from the folder the page gave (setEsp32JspiBase), none given not loaded', async () => {
  globalThis.WebAssembly = JSPI;
  // (the module as a worker loads it: its own instance, its loader the browser's)
  globalThis.WorkerGlobalScope = function () {};
  globalThis.crossOriginIsolated = true;
  try {
    const w = await import('../core/system-sim-esp32.js?worker');
    w.setEsp32Spawner(async () => ({ terminate() {} }));
    // (a Blob's address: no folder until the page gives it)
    await w.prepareEsp32(['a']);
    assert.equal(new w.Esp32Node({ id: 'a', program: { name: 'a/main.py', data: '' } }).fallback, "Silinx's MicroPython build for JSPI not loaded (no address of it here)");
    // (given: its micropython.mjs imported from there, its .wasm's URL beside it)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-7784-'));
    fs.writeFileSync(path.join(dir, 'micropython.mjs'), 'export async function loadMicroPython(o) { throw new Error(`loaded, its wasm ${o.url}`); }\n');
    const base = pathToFileURL(dir).href + '/';
    w.setEsp32JspiBase(base);
    await w.prepareEsp32(['b']);
    const b = new w.Esp32Node({ id: 'b', program: { name: 'b/main.py', data: '' } });
    assert.equal(b.backend, 'worker');
    assert.match(b.fallback, new RegExp(`^Silinx's MicroPython build for JSPI not loaded \\(.*${(base + 'micropython.wasm').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    fs.rmSync(dir, { recursive: true, force: true });
  } finally { delete globalThis.WorkerGlobalScope; delete globalThis.crossOriginIsolated; }
});
