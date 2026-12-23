In detail:

- **The circuits' live models load when a circuit is opened (#9844):** `core/circuit-live-model.js`, which runs a project's
  modules in Try it, with `core/sch-chip.js` and `core/schlive.js`, is no longer part of the page's start-up. A circuit's
  editor opens once they are there, so its Check says what it said before; the MCP server's and a guided lab's checks bring
  their own. The code of a composition's levels placed as parts, which nothing made since #7488, is removed.
