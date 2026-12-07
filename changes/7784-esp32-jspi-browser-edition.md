In short:

- An ESP32 node runs in the browser edition's Emulate Bench and Simulate Bench (the site, Silinx.html): no more "Failed
  to resolve module specifier '/vendor/micropython-jspi/micropython.mjs'".

In detail:

- **An ESP32 node in the browser edition (#7784):** the site's build publishes Silinx's MicroPython build for the JSPI
  back end with its assets (`assets/vendor/micropython-jspi/<release>/`, the files the local server keeps, checked by
  their SHA-256), and the page tells the System's worker where it is (`micropythonJspiBase`, core/micropython-jspi.js:
  the site's assets, else the local server's `/vendor/micropython-jspi/`): the worker, started from a Blob there, resolved
  no absolute path. Where the build cannot be loaded and JSPI was not forced, the node runs on the Worker + Atomics back
  end instead, and the console says why (`ESP32 esp32: MicroPython in a Worker (Atomics): Silinx's MicroPython build for
  JSPI not loaded (…)`, in Portuguese too).
