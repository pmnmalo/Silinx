In detail:

- **The VCD file writes a real with its own value (#11974)**, as a `real` variable, where it wrote it rounded to an integer: 0.1 was 0. A Verilog
  event is an `event`, and the arrays and the records, which the waves do not record, are named in a comment. Silinx's reader takes its own
  strings. Test: vcd.
