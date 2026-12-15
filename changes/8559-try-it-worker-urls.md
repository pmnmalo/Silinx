In short:

- **Try it on the bench in the browser edition:** an ESP32 runs on its Worker back end (where JSPI is not there), and a
  Raspberry Pi Pico says it runs with Silinx on your computer, instead of failing on an address ("'/js/esp32-worker.js'
  is not a valid URL", "Failed to parse URL from /vendor/rp2040/…").

In detail:

- **An ESP32's and a Zynq PS's Worker in the browser edition (#8559):** the bench's Web Worker, started from a Blob there,
  starts them from their embedded text (`SILINX_ESP32_WORKER_SRC`, `SILINX_ZYNQ_PS_WORKER_SRC`, in its bundle), and the
  ESP32's MicroPython (the WebAssembly port's settrace build) is published with the site's assets
  (`assets/vendor/micropython-wasm/<version>/`), its address given by the page (`core/worker-assets.js`: `assetBase`,
  `workerFrom`).
- **A Pico's firmware read from the address the page gives (#8560):** the local server's `/vendor/rp2040/` resolved against
  the page's address and given to the bench's Worker; in the browser edition, which has no copy, Try it's error says a
  Pico runs with the local server (English, Portuguese).
