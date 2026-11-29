In short:

- A new System project starts on a bench: placing a board on it (an Arduino, an ESP32, a Basys2…) adds that board to
  the System, so a System is built by placing its boards and joining them with cables.

In detail:

- **A System project starts on a bench (#6328's third step, the assembly model's phase 3):** a new System project's
  one node is its bench (`bench`, its circuit `bench/bench.circ.json`, empty: core/system-doc.js `newSystemFiles`, the
  local server's and the browser's stores, the MCP's `new_project`). A board placed on the bench (the Circuit editor,
  the MCP's `edit_circuit` `add`) adds its node to the System (core/circuit-cables.js `placeBoard`: a microcontroller's
  with its UARTs, or an FPGA's; its id the part's label when free, else its board's: `uno`, `esp32`, `fpga`…), the part
  labelled with it, said in the console; the System written with the circuit. Tests: system-bench-start,
  mcp-bench-cables (new_project, two Unos placed and a cable in one edit_circuit), the UI test system-bench-start
  (Portuguese).
