In short:

- **The Constraints Wizard is gone; I/O Pin Planning does what it did:** each port bit on a board pin by Auto-assign
  from Board, a pin, an I/O standard, a pull, a drive and a slew, in the device's format. The XDC and QSF files I/O Pin
  Planning writes now have the board's I/O standard of every pin that has none (its `IOSTANDARD` / `IO_STANDARD` line),
  as the board's own file and the wizard's had. Through the MCP,
  `pin_planning` edits the project's constraints file; `constraints_wizard` still answers, deprecated.

In detail:

- **The Constraints Wizard's interface removed, its MCP tool I/O Pin Planning's (#5877):** web/js/ucf-wizard.js
  (opened from no menu since #5873), its UI tests and its labels gone. core/pin-planning.js (the wizard's checks,
  core/constraints-wizard.js re-exporting their names) edits a constraints file as I/O Pin Planning does: its pins read
  and its other lines kept, Clear All, Auto-assign from Board, the pins given (`""` takes one off), the attributes its
  format writes; refused, the file unchanged, for a pin given twice and, in a PCF, LPF, CST, CCF or QSF, a pin not of the
  package or an I/O standard off its bank's voltage. The MCP's `pin_planning` (server/mcp-pin-planning.js: `clear`,
  `auto`, `pins`, `attributes`) edits the project's constraints file, the top's pins, or makes it; core/mcp-parity.js
  names it for *Tools ▸ I/O Pin Planning*. `constraints_wizard` answers deprecated: `pin_planning` with Auto-assign, the
  top only, its name and folder only for a project with no constraints file. core/constraints-format.js `writePins`,
  given the board (I/O Pin Planning's in the interface too), writes its pins' I/O standards for the pins with none, as
  the board's own file and the wizard's did (an XDC's and a QSF's; a CST's; an LPF's that are not LVCMOS33). Tests:
  pin-planning, constraints-check, mcp-constraints, mcp-test-bench, mcp-intel, mcp-xc7 and the families' MCP tests; UI
  intel-boards (Auto-assign writes the QSF with its I/O standards).
