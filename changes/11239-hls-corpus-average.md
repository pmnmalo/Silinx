In detail:

- **The HLS corpus's recorded latency of `using-stream-of-blocks` (#11239)** is the co-simulation's own average, not one rounded to a tenth: the
  Nightly compares them exactly, and failed though every design passed.
