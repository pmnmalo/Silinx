In short:

- **Silinx HLS: the C Synthesis Report's latency** counts the inner loop of a loop with `PIPELINE` that keeps it; it could be
  several times too low.

In detail:

- **The latency of a `PIPELINE` loop whose inner loop is not unrolled (#10752)**, for lack of room in the device or as its
  count is not a constant, is its states' paths, the inner loop's iterations with them, as the co-simulation measures; it was
  the outer loop's II times its iterations. One with an inner count that is not known is not known. A loop pipelined
  and made in several states, left from its last one, takes its II a turn: the report had a cycle more each time it runs.
