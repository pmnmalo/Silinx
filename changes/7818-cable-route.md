In short:

- **Cables moved on the bench:** a communication cable's route can be dragged out of the way; it is kept with the bench
  and follows its boards. A selected cable highlights every one of its wires (a serial cable's TX and RX), not one.

In detail:

- **A cable's route moved, all its wires highlighted (#7818):** in the Circuit editor's parts view, the selected cable
  dragged moves its route, one Undo; kept in the bench's file as the cable's `bend` (its middle moved by [dx, dy] grid
  steps from its own, so it follows its boards when they move; `core/circuit-cables.js` setCableBend,
  `web/js/circuit-wire-drag.js`); edit_circuit's `reshape { id, bend }` does the same (MCP). Selected, every wire of the
  cable is outlined and drawn thicker, the outlines all under the wires (one wire's outline was drawn over the other
  wire). Docs: systems.md. Tests: circuit-cables, circuit-wire-drag, mcp-bench-cables, circuit-cable-route (UI, the
  mouse).
