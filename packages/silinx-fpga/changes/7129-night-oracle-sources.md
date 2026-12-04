In detail:

- **Night 1's examples as the oracle builds them (#7129):** `research/s6/night1.mjs` writes each example's project on
  the board and takes its sources from the oracle's ISE build (`server/ise.js`'s `generateBuild`): a VHDL-2008
  drawing's `process(all)` written out for XST, the HDL of a module generated from C (isqrt), the `.vhdl` files
  (micro80's core), in `src/` with XST's project `top.prj`, which `ise-s6.sh` reads; the board's clock and levels as the
  top's generics, as New Project sets them. The open synthesis's netlist is made from the same sources, and its UCF
  names a one-bit vector port as the EDIF does, a scalar (`btn`, not `btn<0>`: ngdbuild's ConstraintSystem:59).
  Tests: s6-research.
