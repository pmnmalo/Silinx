// Silinx - where an ESP32 node's MicroPython runs in Node (#5495): a worker_threads Worker (server/esp32-worker.js), its
// start waited for (its MicroPython loaded), not keeping the process alive. Imported for its effect, as
// server/rp2040-firmware.js is, by what runs a System here (the MCP server's simulations, the tests).
import { Worker } from 'node:worker_threads';
import { setEsp32Spawner } from '../core/bench-sim-esp32.js';
import './micropython-jspi.js';   // (where Node has JSPI: the build loaded from its download, #5658)

setEsp32Spawner(async (sab) => {
  // (never an execArgv here, not even an empty one: the Worker would then lose the permissions of the process that starts
  // it, and a graded submission's could read and run anything, #7894: processFlags, server/grade.js)
  const w = new Worker(new URL('./esp32-worker.js', import.meta.url), { workerData: { sab } });
  await new Promise((ok, fail) => { w.once('message', ok); w.once('error', fail); });
  w.unref();
  return { terminate: () => w.terminate() };
});
