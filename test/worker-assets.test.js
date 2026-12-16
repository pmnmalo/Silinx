// Where a bench's engines find their files and Workers (#8559, #8560, core/worker-assets.js): the local server's root paths
// resolved against the page's or the Worker's own address, whatever its path (a sub-path's page too); the browser edition's
// folders its site's assets (the Pico's firmware's too, #8581), none for a folder it does not publish; none from a Worker's Blob address,
// where the page gives them; a Worker from its embedded text there, else its module of the server, else an error that says
// why (before: "Failed to construct 'Worker': '/js/esp32-worker.js' is not a valid URL"). The ESP32's Worker told where its
// MicroPython is; the Pico's firmware read from the folder the page gave (before: "Failed to parse URL from
// /vendor/rp2040/rp2040-bootrom-b1.bin"), the local server's or the site's assets' (#8581), and with none the error that
// says so (English, Portuguese).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { assetBase, workerFrom } from '../core/worker-assets.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const esp = await import('../core/bench-sim-esp32.js');
const zynq = await import('../core/bench-sim-zynq.js');
const rp = await import('../core/bench-sim-rp2040.js');
const { t, lateDictionaries } = await import('../web/js/i18n.js');

const LAYOUT = { dir: 'dev-abc/', micropythonWasm: 'vendor/micropython-wasm/1.29.0-6/', rp2040: 'vendor/rp2040/micropython-v1.24.1-circuitpython-10.3.2/', site: 'https://pmnmalo.github.io/Silinx/dev/' };
const FETCH = globalThis.fetch, WORKER = globalThis.Worker;
after(() => { globalThis.fetch = FETCH; globalThis.Worker = WORKER; delete globalThis.SILINX_ESP32_WORKER_SRC; delete globalThis.SILINX_ZYNQ_PS_WORKER_SRC; });
const PICO = "the Raspberry Pi Pico's firmware has no address here (neither the local server's /vendor/rp2040/ nor the site's assets)";

test('#8559 #8560 a folder\'s address: the local server\'s from any page or module Worker, the site\'s assets, none from a Blob', () => {
  const W = '/vendor/micropython-wasm/', R = '/vendor/rp2040/';
  // (the local server: its root path, whatever the page's or the Worker's path)
  assert.equal(assetBase(R, null, { layout: undefined, href: 'http://127.0.0.1:3000/' }), 'http://127.0.0.1:3000/vendor/rp2040/');
  assert.equal(assetBase(R, null, { layout: undefined, href: 'http://127.0.0.1:3000/js/bench-worker.js' }), 'http://127.0.0.1:3000/vendor/rp2040/');
  assert.equal(assetBase(W, 'micropythonWasm', { layout: undefined, href: 'https://lab.example.org/sub/page.html?q=1#x' }), 'https://lab.example.org/vendor/micropython-wasm/');
  // (the browser edition: its assets under the page's folder, dev/ the development build's; from a file, the site's)
  assert.equal(assetBase(W, 'micropythonWasm', { layout: LAYOUT, href: 'https://pmnmalo.github.io/Silinx/dev/' }), 'https://pmnmalo.github.io/Silinx/dev/assets/vendor/micropython-wasm/1.29.0-6/');
  assert.equal(assetBase(W, 'micropythonWasm', { layout: LAYOUT, href: 'https://pmnmalo.github.io/Silinx/dev/index.html?esp32=worker' }), 'https://pmnmalo.github.io/Silinx/dev/assets/vendor/micropython-wasm/1.29.0-6/');
  assert.equal(assetBase(W, 'micropythonWasm', { layout: LAYOUT, href: 'file:///C:/Downloads/Silinx.html' }), 'https://pmnmalo.github.io/Silinx/dev/assets/vendor/micropython-wasm/1.29.0-6/');
  // (a folder the edition does not publish: none, the page or a file)
  assert.equal(assetBase(R, null, { layout: LAYOUT, href: 'https://pmnmalo.github.io/Silinx/dev/' }), null);
  assert.equal(assetBase(R, 'rp2040', { layout: { ...LAYOUT, rp2040: undefined }, href: 'file:///C:/Downloads/Silinx.html' }), null);
  // (the Pico's firmware, #8581: the site's assets' versioned folder, from the page or a file)
  assert.equal(assetBase(R, 'rp2040', { layout: LAYOUT, href: 'https://pmnmalo.github.io/Silinx/' }), 'https://pmnmalo.github.io/Silinx/assets/vendor/rp2040/micropython-v1.24.1-circuitpython-10.3.2/');
  assert.equal(assetBase(R, 'rp2040', { layout: LAYOUT, href: 'file:///C:/Downloads/Silinx.html' }), 'https://pmnmalo.github.io/Silinx/dev/assets/vendor/rp2040/micropython-v1.24.1-circuitpython-10.3.2/');
  assert.equal(assetBase(R, 'rp2040', { layout: undefined, href: 'http://127.0.0.1:3000/index.html' }), 'http://127.0.0.1:3000/vendor/rp2040/');
  // (a Worker's Blob address, a page from a file with no layout, Node: none)
  assert.equal(assetBase(R, null, { layout: undefined, href: 'blob:http://127.0.0.1:3000/5f0e' }), null);
  assert.equal(assetBase(R, null, { layout: undefined, href: 'file:///tmp/x.html' }), null);
  assert.equal(assetBase(R, null, { layout: undefined, href: undefined }), null);
  assert.equal(assetBase(R), null);
  // (a layout whose site is no address: none, not a throw)
  assert.equal(assetBase(W, 'micropythonWasm', { layout: { micropythonWasm: 'x/', site: 'not a url' }, href: 'blob:null/1' }), null);
});

test('#8559 a Worker: from its embedded text, else the server\'s module from the page\'s address, else an error that says why', () => {
  const made = [];
  class FakeWorker { constructor(url, o) { made.push([url, o]); } }
  // (embedded: a classic Worker from a Blob, whatever the address)
  workerFrom('/js/esp32-worker.js', 'self.onmessage = null;', { href: 'blob:http://127.0.0.1:3000/1', WorkerOf: FakeWorker });
  assert.match(made[0][0], /^blob:/);
  assert.equal(made[0][1], undefined);
  // (the local server's module, its address absolute)
  workerFrom('/js/esp32-worker.js', null, { href: 'http://127.0.0.1:3000/js/bench-worker.js', WorkerOf: FakeWorker });
  assert.deepEqual(made[1], ['http://127.0.0.1:3000/js/esp32-worker.js', { type: 'module' }]);
  // (neither: said, no Worker made)
  assert.throws(() => workerFrom('/js/esp32-worker.js', null, { href: 'blob:http://127.0.0.1:3000/1', WorkerOf: FakeWorker }),
    { message: '/js/esp32-worker.js cannot be started here: its address is the local server\'s, and this page or Worker has none (blob:)' });
  assert.equal(made.length, 2);
});

// a stand-in Worker: answers its first message ('ready'), keeps what it was given
function fakeWorkers() {
  const made = [];
  globalThis.Worker = class {
    constructor(url, o) { this.url = url; this.o = o; made.push(this); }
    postMessage(m) { this.message = m; queueMicrotask(() => this.onmessage?.({ data: 'ready' })); }
    terminate() { this.terminated = true; }
  };
  return made;
}

test('#8559 regression: an ESP32\'s Worker + Atomics back end in the bench\'s Blob Worker: started from its embedded text, told where its MicroPython is', async () => {
  const made = fakeWorkers();
  globalThis.SILINX_ESP32_WORKER_SRC = 'self.onmessage = null;';
  esp.setEsp32WasmBase('https://pmnmalo.github.io/Silinx/dev/assets/vendor/micropython-wasm/1.29.0-6/');
  await esp.prepareEsp32(['esp'], { backend: 'worker' });
  assert.equal(made.length, 1);
  assert.match(made[0].url, /^blob:/);
  assert.equal(made[0].message.base, 'https://pmnmalo.github.io/Silinx/dev/assets/vendor/micropython-wasm/1.29.0-6/');
  assert.ok(made[0].message.sab instanceof SharedArrayBuffer);
  const node = new esp.Esp32Node({ id: 'esp', program: { name: 'esp/main.py', data: 'print(1)\n' } });
  assert.deepEqual([node.backend, node.fallback], ['worker', null]);
  // (none embedded and no address: the error says why, not "is not a valid URL")
  delete globalThis.SILINX_ESP32_WORKER_SRC;
  await assert.rejects(esp.prepareEsp32(['esp2'], { backend: 'worker' }), { message: /^\/js\/esp32-worker\.js cannot be started here: its address is the local server's/ });
});

test('#8559 a Zynq PS\'s Worker the same way: from its embedded text', async () => {
  const made = fakeWorkers();
  globalThis.SILINX_ZYNQ_PS_WORKER_SRC = 'self.onmessage = null;';
  await zynq.prepareZynqPs(['ps']);
  assert.equal(made.length, 1);
  assert.match(made[0].url, /^blob:/);
  assert.ok(made[0].message.sab instanceof SharedArrayBuffer);
});

test('#8560 #8581 regression: the Pico\'s firmware read from the folder the page gave (the local server\'s, the site\'s assets); none: its error, English and Portuguese', async () => {
  const asked = [];
  globalThis.fetch = async (u) => { asked.push(String(u)); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; };
  // (Node: no address, no folder: said, not a URL that does not parse)
  assert.equal(rp.rp2040Problem(), PICO);
  await assert.rejects(rp.rp2040Source('rp2040-bootrom-b1.bin'), { message: PICO });
  assert.deepEqual(asked, []);
  // (the local server's folder, as the page gave it to the bench's Worker)
  rp.setRp2040Base('http://127.0.0.1:3000/vendor/rp2040/');
  assert.equal(rp.rp2040Problem(), null);
  assert.deepEqual([...await rp.rp2040Source('rp2040-bootrom-b1.bin')], [1, 2, 3]);
  assert.deepEqual(asked, ['http://127.0.0.1:3000/vendor/rp2040/rp2040-bootrom-b1.bin']);
  // (its file missing: the server's status said)
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  await assert.rejects(rp.rp2040Source('x.uf2'), { message: 'the RP2040\'s firmware x.uf2 could not be read (404)' });
  // (the browser edition's, #8581: the site's assets' folder the page gave)
  globalThis.fetch = async (u) => { asked.push(String(u)); return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([4]).buffer }; };
  rp.setRp2040Base(assetBase('/vendor/rp2040/', 'rp2040', { layout: LAYOUT, href: 'https://pmnmalo.github.io/Silinx/dev/' }));
  assert.deepEqual([...await rp.rp2040Source('micropython-rpi-pico-v1.24.1.uf2')], [4]);
  assert.equal(asked.at(-1), 'https://pmnmalo.github.io/Silinx/dev/assets/vendor/rp2040/micropython-v1.24.1-circuitpython-10.3.2/micropython-rpi-pico-v1.24.1.uf2');
  rp.setRp2040Base(null);
  assert.equal(rp.rp2040Problem(), PICO);
  await lateDictionaries;
  assert.equal(t(`Try it: bench: ${PICO}`),
    'Experimentar: bancada: o firmware do Raspberry Pi Pico não tem aqui endereço (nem o /vendor/rp2040/ do servidor local nem os recursos do site)');
});
