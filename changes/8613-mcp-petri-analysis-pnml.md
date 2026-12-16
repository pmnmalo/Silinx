In short:

- An AI assistant (the MCP server) runs a Petri net's Analysis and exports or imports it as PNML, as the editor's ⋮ menu does.

In detail:

- **A Petri net's Analysis and PNML in the MCP server (#8613):** `related_view` with `view: 'analysis'` says a Petri net's
  Analysis as its editor's ⋮ ▸ ∑ Analysis panel does (its reachable markings, bounds, deadlocks and the firing sequence
  that reaches each, liveness, reversibility, P- and T-invariants, the reachability graph), its words moved from
  `web/js/petri-sim.js` to `core/petri-analysis-text.js`; the new tool `pnml` (the drawings' set) exports a net as PNML
  into the exchange folder (`export`, PNML ⇩) and imports a `.pnml` or `.xml` of it in the net's place (`import`, PNML ⇧:
  through the import gate, the net's name, language and generated file kept, a version of the project kept first, its
  HDL made again), the editor's import moved to `core/petri-pnml.js` for both. Tests: petri-analysis-text, petri-pnml,
  mcp-views, mcp-pnml.
