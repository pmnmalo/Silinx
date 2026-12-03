In detail:

- **The device folder's layout tested on every FPGA example (#7013):** both layouts are kept, the product's the device's
  folder, the tests of before the root's; a battery of their own builds every FPGA example in `basys2/` against the
  same example at its root: Check Syntax, its test bench's simulation and its bitstream the same, the same warnings, its
  `.bit` byte for byte; and a project made from an example synthesized, emulated and simulated from the interface with
  no warnings. Docs.
