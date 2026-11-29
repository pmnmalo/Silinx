In detail:

- **An ESP32 node's MicroPython kept from the JavaScript it runs in (#6323, after #6245):** `core/micropython-guard.js`
  guards MicroPython's table of the JavaScript values it hands a program (`proxy_js_ref`, and `proxy_js_ref_map`) before
  MicroPython loads, in both back ends (the npm build in its Worker, Silinx's JSPI build on the page's thread or in
  Node): only the node's bridge (`_silinx`, unchangeable from the program) is kept, any other value (the `js` module's
  `globalThis`, a `constructor`, `jsffi.to_js`'s, a JavaScript error) an empty frozen function whose call ends the run
  with its message. Fail closed: after each load the engine checks that the load put its table through the guard and that
  `js` reaches nothing, else runs no program (`assertGuarded`). The bridge returns no objects: a UART's bytes and an SPI
  read as hex strings (`core/esp32-engine.js`, the prelude's `_bytes`). So an untrusted project's ESP32 is simulated
  again, in the page and by the MCP server: #6245's stopgap, which refused it until the project was trusted
  (`simulateSystem`, the board's `onHost`), lifted, its fragment folded into this one. Tests: micropython-guard (the
  table's rules; on MicroPython, every value the program holds the bridge's or the empty one; the canary; a build the
  guard does not see refused; unguarded, it reaches Node's `process`), mcp-system-esp32 (an untrusted project's programs
  that would write a file here, through `js` and through a constructor: simulated, nothing written), the UI's
  system-esp32 (on JSPI and in a Worker, nothing of the page reached); SECURITY.md.
