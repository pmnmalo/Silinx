In detail:

- Research: the HLS's scheduling validated per design by equivalence (`scripts/hls-equiv.mjs`): its HDL at a clock proved equal to the same C's unscheduled HDL, ABC unrolling both and merging their equal nodes; on the kernels, examples and HLS corpus no design fails, 8–9 are proved, the undecided ones those with split 32-bit multiplications; one latency-report bug found (#8007), in the optimality-gaps report's equivalence section (#8002).
