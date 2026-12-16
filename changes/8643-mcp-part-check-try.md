In short:

- **MCP: a part package's Check and Try it:** `check_drawing` and `try_it` take a part's file
  (`parts/<id>.silinx-part.json`), as the Part editor's Check and Try it.

In detail:

- **A part package's Check and Try it through the MCP (#8643):** `check_drawing` on a `.silinx-part.json` runs the Part
  editor's *Check* ("Check Part": its draft's problems, then a state machine's or a module's deeper check); `try_it` runs
  it alone as the editor's *Try it* (refused with Check's error), every input pin at 0, then each step of `cycles` setting
  input pins to 0 or 1 (those not named keep their level) and its outputs read. The Check and Try it's functions moved
  from `web/js/part-editor.js` to `core/part-try.js` (`partCheck`, `deepPartProblem`, `partTryStart`, `partTryStep`),
  the editor's through them; `core/mcp-parity-surfaces.js` maps the editor's Check, Try it and Reset to the tools.
  Tests: part-try (new), mcp-part-try (new), mcp-parity-surfaces.
