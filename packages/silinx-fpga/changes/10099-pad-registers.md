In detail:

- **A further Spartan-3E die's pad registers, input delays and bidirectional settings checked by designs of our own
  (#10099):** `predict-pads.mjs --registers` keeps the candidates where the other dies' pads disagree, `gen-ioregs.mjs` writes
  designs in which each of their bits shows, `solve-ioregs.mjs` takes the candidate ISE's bitstreams agree with and refuses the
  pads that differ. The XC3S1600E's 250 pads have theirs: 103 of 103 designs byte-identical to
  ISE's. The part is still not offered; the shipped files are unchanged.
