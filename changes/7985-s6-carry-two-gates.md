In detail:
- **The Spartan-6's packer: a carry's sum and carry out of one stage both leaving the slice beside another such stage
  (#7985):** when a CARRY4's stage takes its storage element as a gate (AND2L) for its sum, every other stage of the slice
  whose carry out leaves and whose sum goes to a flip-flop takes its storage element as a gate too, the carry out by the
  multiplexed output; before, the two shared one multiplexed output and Silinx's Map failed ("its pin CMUX carries … and
  …"), as on selftest-fpga's step counter. nextpnr's Map, the flow's default, takes the same rule in
  pmnmalo/nextpnr-spartan#69; selftest-fpga builds on the Spartan-6's boards once that release is pinned.
