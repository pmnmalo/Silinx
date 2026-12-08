In detail:

- **The interfaces a board takes, by its node kind's table (#7846):** `interfaceAdds` (`core/bench-node.js`, the Cable
  tool's menu and a board's Properties' + UART, + GPIO…, #7790) tested the node's kind by its name, which #6051 forbids
  (the kind-conditions test failed on main); an FPGA's and a microcontroller's interfaces are now its table's entries
  (`ADDS`), the same lists. Tests: kind-conditions (the regression), bench-node, bench-cable-iface.
