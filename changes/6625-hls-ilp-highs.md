In detail:

- **HiGHS for the HLS's exact reference scheduler (#6625):** the npm package `highs` (HiGHS in WebAssembly, MIT) a
  development dependency, not shipped (NOTICE); `scripts/hls-ilp-compare.mjs` solves with it when it is installed, our
  own branch and bound (`core/c-ilp-bb.js`) otherwise. The review of optimality gaps' §2.7 measured again with it: it
  decides all but 2 of some 285 programs per configuration, and finds Horner's rule 6 cycles longer than needed when the
  multiplier blocks bind (#6998), and 34 % to 49 % more registers' bits than needed (#6996).
