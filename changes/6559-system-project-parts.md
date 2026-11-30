In detail:

- **The MCP's simulate of a System reads the project's own parts (#6559):** its circuit nodes' part packages and KiCad
  parts (`server/mcp-system-sim.js` systemRun: core/circuit-kicad.js useProjectParts first, as simulate_drawing), no
  longer left out of the run with nothing said. Tests: mcp-parts (a serial display on uart-arduino's D1).
