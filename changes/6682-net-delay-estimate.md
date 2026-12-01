In short:

- **The open synthesis's timing estimate on the Spartan-3E is no longer about 11 % optimistic:** a connection is priced by its
  driver and its loads, so its choices between faster and smaller netlists compare candidates on figures close to the routed
  ones.

In detail:

- **The estimate's connections by their driver and fan-out (#6682):** the pre-route estimate (silinx-fpga's
  synth-open-path.js) priced every connection between slices at 0.45 ns. On the examples' routed critical paths it is
  0.47 + 0.08 log2(fan-out) ns out of a LUT and 0.85 ns out of a flip-flop. Over the examples on the Basys2-250 and
  Nexys2-1200 at Fast and Speed, the estimate's mean error against the routed period goes from -11.0 % to +0.6 %. The
  critical-LUT resynthesis takes the ends within 3 % of the worst, where it took those tied with it. 8 of the 40 netlists
  change, routed 1 % slower on average (the clock example at Fast 4 to 6 %). A 24-request arbiter at Speed routes 8.98 ns
  instead of 10.37, in 102 slices instead of 167. DEPTH_RULE's slack against this estimate is #6751.
