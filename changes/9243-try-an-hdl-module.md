In short:

- **Try it on a VHDL or Verilog module:** the code editor has Try it: one click opens the module's RTL schematic, its
  inputs ready to be set by hand.

In detail:

- **An HDL module's Try it in the code editor (#9243):** the RTL schematic of the module at the cursor (else the one named
  as the file, else its last) opened with Try it on, the sources saved first, in VHDL and in Verilog. A file with no
  module, a test bench and a module that cannot be drawn or simulated say why in the console (`core/hdl-try.js`,
  `web/js/try-hdl.js`).
