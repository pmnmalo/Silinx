In short:

- **The Cable tool on a board with no interface:** clicking an FPGA with no communication interface yet now shows the
  kinds its board can take (+ UART, + GPIO, + SPI, + I²C…); the one chosen is added to it and the cable goes on from it.

In detail:

- **The Cable tool adds an interface to a board that has none (#7790):** in the Circuit editor, the Cable tool pressed on
  a board with no communication interface opens a menu of the interfaces its board takes (of the cable's kind when its
  other end is chosen); the one chosen is added as its Properties add it (one Undo, its line in the console), then the
  cable goes on as on any board; a board that takes none of the cable's kind: the console says why (it said "add one in
  its Properties" before, and nothing else happened). The MCP's `edit_circuit` `cable` does the same: an end naming a
  board with none by its node alone, `add` the kind to give it; none, or one its board does not take, refused with the
  kinds it takes. The kinds a board takes are core's now (`core/bench-node.js` `interfaceAdds`, `cableAdds`,
  `addCableInterface`; the Properties' + buttons use them too), and the System seen by the Cable tool has its boards'
  interfaces not saved yet (`core/circuit-cables.js` `withBenchInterfaces`).
