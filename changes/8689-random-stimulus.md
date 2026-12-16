In short:

- **Constrained-random test benches (MCP):** the Test Bench Wizard's `stimulus: "constrained"` draws the inputs under
  SystemVerilog-style constraints (`a inside {[0:15]}; b != 0;`), in sequences, from a seed that replays; the bench
  reports its first mismatch with its clock cycle and the seed, and the Coverage report counts each constrained range.

In detail:

- **The Test Bench Wizard's constrained-random stimulus (#8689):** core/testbench-random.js (`randomVectors`: the
  inputs drawn on core/rand.js, phase by phase, each from a seed of its own; the bins of the inputs' `inside` and
  `dist`, loaded only when drawn), core/testbench.js's `random` (the seed in the header and in TEST PASSED /
  FAILED, the first mismatch with its vector, cycle and seed, the others counted, a cover point per bin and per
  sequence), in VHDL and in Verilog. The MCP's `test_bench_wizard` takes `stimulus: "constrained"`, `constraints`,
  `sequences` and `seed`, and says the sequences and the cover points. Written in docs/SPECIFICATION.md and the user
  guide (verifying.md).
