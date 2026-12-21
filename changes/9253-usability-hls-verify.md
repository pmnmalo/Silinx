In detail:

- **Usability: C made into hardware, and verification (#9253, area E):**
  - `test/usability/hls.test.js`: isqrt-fpga's C function simulated, co-simulated, its report and its generated VHDL; a C
    function added to a Basys2 project, a forgotten semicolon found by C Simulation, corrected, simulated and co-simulated.
  - `test/usability/verify.test.js`: a counter against a decade counter (the difference found, its counterexample
    simulated) and a hexadecimal one (proved); isqrt-sim's regression, its random test bench run until every bin of its
    covergroup is hit, and its Coverage Report.
  - Every step checks the project's state, the Errors and Warnings tabs and the console's lines, in English and in
    Portuguese.
