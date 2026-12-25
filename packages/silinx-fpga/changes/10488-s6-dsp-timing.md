In short:

- **Spartan-6:** a design's minimum period takes in the paths through its multipliers (`DSP48A1`), inferred or instantiated. It
  could be far too short: 2.4 ns for a filter that needs 15.9 ns.

In detail:

- **A DSP48A1's timing on the Spartan-6 (#10488)**: its delays by its registers and by its operation (the multiplier, the pre-adder,
  both inputs of the post-adder, by `OPMODE`'s constant bits; the slowest one where a bit is a signal), measured by ISE at -3
  and -2, in place of a few of the `MREG`'s alone; and the least period between two registers inside it, ISE's component
  switching limits, which the period and its lower bounds take in. Within 4.0% of ISE's period on the 19 designs kept out of
  the fit, whose error went to 87%; no delay of a DSP48A1 in ISE's reports is longer than Silinx's. nextpnr gets the pins' delays too. Module: fpga/s6/dsp-arcs.js.
  Tests: s6-dsp-timing, s6-sta.
