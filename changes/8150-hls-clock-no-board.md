In short:

- **C Synthesis Report:** with no board on the bench, its target clock says it is the default ("Target clock: 20 ns (the
  default)"), no longer the board's oscillator.

In detail:

- **The HLS report's target clock on a bench with no board (#8150):** `core/c-report.js` `hlsClockSource` says where the
  clock comes from, the board's oscillator or the default; View C Synthesis Report and the MCP's `hls` synthesis_report
  say it.
