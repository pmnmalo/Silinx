In short:

- **Circuits in Verilog:** the 74165, 74191 and 74193 follow their data while their load is held, and the 7474, 7476, 74112,
  7490 and 74193 take the control still active when one of two is released, as in VHDL and in Try it.

In detail:

- **The asynchronous controls of the ICs whose Verilog is written by hand (#9741):** the always blocks of the 7474, 7476,
  74112, 7490, 74165, 74191 and 74193 run at their controls' edges only; a second one, between `// synthesis
  translate_off` and `translate_on`, follows the controls while they are held, in simulation, as the translator writes
  (#9692). The synthesis reads what it read.
