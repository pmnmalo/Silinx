// Web Worker: an ESP32 node's MicroPython (#5495, the Worker + Atomics back end): the engine (core/esp32-engine.js) on
// the shared buffer its node sends, MicroPython's WebAssembly port (its settrace build) where its node says (`base`: the
// server's /vendor/micropython-wasm/, the browser edition's assets, #8559); `ready` once it is loaded. Made by
// core/bench-sim-esp32.js before the run (prepareEsp32), in a page cross-origin isolated (#5648: SharedArrayBuffer).
import { runEsp32Engine } from '/core/esp32-engine.js';

self.onmessage = (e) => {
  self.onmessage = null;
  const base = e.data.base || new URL('/vendor/micropython-wasm/', self.location.href).href;
  runEsp32Engine({
    sab: e.data.sab,
    load: async () => ({ loadMicroPython: (await import(new URL('micropython.mjs', base).href)).loadMicroPython, url: new URL('micropython-settrace.wasm', base).href }),
    ready: () => self.postMessage('ready'),
  });
};
