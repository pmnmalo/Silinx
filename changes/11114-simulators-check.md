In detail:

- **The simulator is checked every week against Icarus Verilog, Verilator and GHDL (#11114)**, `.github/workflows/simulators.yml`: the examples' benches,
  the HDL of their drawings and C sources, the design corpus and the language tests' designs run in each that reads their language. What they print,
  report and hold is compared, in the compiled engine too. A difference that is not in `test/sim-check/known.json`, or one of that list that is no more,
  fails the run and becomes an issue. The three simulators are of that run alone.
