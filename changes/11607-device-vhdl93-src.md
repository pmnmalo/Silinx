In detail:

- **The UI test of an FPGA's language follows its new sources to `src/` (#11607):** `test/ui/device-vhdl93.test.js`
  waited for a new Petri net and its VHDL at the top of the FPGA's folder, where they went before #11291; only the test
  changes.
