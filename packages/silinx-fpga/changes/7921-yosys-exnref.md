In detail:

- **A JavaScript engine without WebAssembly's exnref (#7921):** a Yosys run that cannot compile because the engine lacks
  the exception handling with exnref (Node.js 22.11's "invalid value type 'exn', enable with --experimental-wasm-exnref")
  says the Node.js needed (22.22.3 or later on 22, or 24.15.0 or later) or a current browser, rather than V8's message:
  `yosysError`, and the Node worker's errors through `engineTooOld`.
