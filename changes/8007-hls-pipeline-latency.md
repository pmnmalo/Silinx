In short:

- HLS: the report's latency of a pipelined loop is the one the machine runs, also when its pipeline is deeper than its II + 1 (a cycle short before) or shallower (a cycle over).

In detail:

- HLS: a pipelined loop's cycles in the report's latency are (trip − 1) × II + its depth, not trip × II + 1; found by the HLS equivalence check of #8002 on AMD's fixed-point square root at 5 ns, its report 125 cycles, its machine 126 (#8007).
