In detail:

- **related-tests follows a worker's and a child process's entry file (#6292):** `scripts/related-tests.mjs` read
  only imports, so a pull request that changed only a worker (server/esp32-worker.js, server/ngspice-worker.js,
  server/zynq-ps-worker.js, the toolchain's nextpnr-xc7-node-worker.js and synth-open-node-worker.js), a module only
  a worker imports (core/zynq-ps-engine.js) or a child process's script (server/grade-run.js) ran none of their
  tests. The files a source starts, `new Worker(new URL('./x.js', import.meta.url))`, a page's `new
  Worker('/js/x.js')` and `spawn(…, [path.join(HERE, 'x.js')])`, are now edges of its graph as its imports are.
