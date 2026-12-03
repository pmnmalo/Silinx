In detail:

- **neorv32 built by ISE in the comparison (#7007):** XST stopped on neorv32 with `HDLParsers:3317 Library neorv32 cannot
  be found`: its sources are in a library of their own (`library neorv32; use neorv32.neorv32_package.all;`, `entity
  neorv32.x`), and ISE's project puts every source in `work`. The comparison's projects now write a design's own library
  as `work` (`librariesForXst`, `test/designs-corpus/xst-vhdl.mjs`); the rewritten design is proved equivalent to the
  original. Tests: designs-corpus-xst.
