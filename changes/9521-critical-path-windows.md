In detail:

- **Research: the critical path's windows and swaps against more seeds in the same time (#9521):** in a minute on
  eleven examples, swaps routed by nextpnr give +0.2 % on the iCE40, -0.4 % on the ECP5 and -0.7 % on the Gowin
  against seeds alone, and exact windows -0.5 % on the iCE40: the toolchain stays as it is. The scripts
  (`critical-swaps.mjs`, `critical-swaps-families.mjs`), their tests, and the optimality-gaps report's placement section.
