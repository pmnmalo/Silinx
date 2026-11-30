In short:

- **Constraints files complete their words:** the top's ports, the board's pins (each with what it is wired to: 35, the
  12 MHz oscillator), the family's I/O standards and the format's keywords, in every format; hovering over a pin says
  what it is wired to.

In detail:

- **A constraints file's words (#6512):** `core/constraints-words.js` makes them from what the constraints' check reads
  (`constraintsData` of `web/js/implement.js`, kept until the design, the top, the board or the device change, which
  `ucfDiagnostics` uses too): the top's ports with their direction and width, the board's pins with their resource, the
  family's I/O standards, the format's keywords (UCF, PCF, LPF, CST, CCF, XDC, QSF, SDC); `web/js/editor-words.js`
  completes them and shows a pin's resource or a port's direction on hover. The view only: no MCP tool.
  `test/constraints-words.test.js`, `test/ui/editor-constraints-words.test.js`.
