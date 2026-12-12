In detail:

- **Two UI tests wait for a command's end (#8193):** the RealDigital boards' test (#6883) waits for the bench saved
  with its FPGA and opened again (web/js/bench-shape-ui.js), whose new editor lost the board selected before; the
  Petri net's test waits for an output's rename to end before opening its HDL file, which the drawing reopened in front
  of it (#5230's pattern).
