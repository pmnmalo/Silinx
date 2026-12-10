In short:

- **The breadboard-fpga example is gone:** a digital circuit no longer goes inside an FPGA's design, so the example whose top was a circuit of 74LS chips is removed; the same circuit is the breadboard-circuit example's bench, in a Circuit project.

In detail:

- **breadboard-fpga removed (#8041, the maintainer's decision):** the example was a circuit as an FPGA project's top (#3901), which #8042 no longer allows. `examples/breadboard-fpga` deleted and taken out of the examples' order (`core/examples.js`), every family's targets (`test/examples-lib.mjs`: the UPduino builds gates-fpga alone), the ISE tests, the open flow's, the Spartan-6's, the Gowin's, the ECP5's and the 7-series' expected results and fixtures, Yosys's update comparison (`yosys-update.yml`), the measured tables (TOOLCHAIN.md) and the user's guide (examples, circuits, the circuits reference, teaching, boards, toolchains, modes). breadboard-circuit keeps the circuit: `scripts/circuit-example-benches.mjs` reads its own bench. The tests that used breadboard-fpga's circuit as a fixture use breadboard-circuit's bench or another example; the screenshots of the circuit editor and of Try it are taken on breadboard-circuit.
