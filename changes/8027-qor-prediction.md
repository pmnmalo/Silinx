In detail:

- Research: the HLS's designs' LUTs, flip-flops and Fmax predicted before synthesis with calibrated intervals (`scripts/qor-predict.mjs`): labelled by Yosys and nextpnr-ecp5 on an ECP5-85F at 20, 10 and 5 ns, a ridge regression on the HLS's operation counts, registers, states and latency checked leaving each design out, with split-conformal intervals; on 228 points of 76 designs the median error is about half the baseline's, Kendall τ 0.5–0.7, the 90 % intervals' coverage 90–91 % (wide), in the optimality-gaps report's predictability section (#8027).
