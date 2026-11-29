In detail:

- **The nightly of 2026-11-29's unit failures (#6226):** test/timings.json leaves out the two UI tests #6182 deleted;
  scripts/ps7-ports.mjs reads Yosys's cells_xtra.v from its resources' tar in JavaScript, not by the tar command, which on
  Windows took the path's drive for a host; the latency test's one hop has a second Windows timer tick on a loaded runner,
  and the relay's two hops still longer than it.
