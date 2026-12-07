In short:

- **Cables drawn with the mouse again:** on a multi-device project's bench, the Cable tool's click on a board opens the
  menu of its interfaces and keeps it open, so an interface can be chosen and the other board clicked.

In detail:

- **The Cable tool's menu stays open (#7795):** the Circuit editor opened a board's menu of interfaces on the press,
  and the same press's mousedown closed it at once, in the parts view and in the component view; the press no longer
  fires its mousedown (as the System's pins' menu, `system-emu-pins.js`). The UI tests that drew cables dispatched a
  pointerdown alone and missed it: `circuit-cable-click` (new) draws one with the mouse in both views, and
  system-pic24, system-pico and system-bench-instruments click the boards and the menu for real. The MCP's
  `edit_circuit` cables were not concerned.
