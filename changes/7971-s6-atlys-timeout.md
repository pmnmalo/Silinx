In detail:

- **The Atlys's Spartan-6 pad paths test given 900 s a case (#7971):** its Verilog case on the XC6SLX45 timed out at
  600 s on the nightly's ubuntu runner, which ran both of its cases about 1.85× slower than three days before; alone on a
  developer's computer it routes in 142.5 s, as with the code and the nextpnr of before. Its two cases (they run side by
  side) now have 900 s each (`test/s6-pad-paths-lib.mjs`), the file about 11.5 minutes at that speed. Tests only.
