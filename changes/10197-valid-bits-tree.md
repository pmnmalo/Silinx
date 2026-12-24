In short:

- **Silinx HLS**: a loop pipelined in many stages is no longer said not to fit the clock when its operations do.

In detail:

- Silinx HLS: whether any stage of a pipeline is busy is a tree of ORs of the stages' valid bits, as the synthesis makes it, not a chain of one a
  stage, whose estimated delay grew with the stages: 43 ns for a loop of `float` operations on an Artix-7 at 5 ns. The cycles are the
  same (part of #10197).
