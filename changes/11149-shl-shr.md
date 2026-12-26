In short:

- VHDL's `shl` and `shr` of `std_logic_arith`, `std_logic_unsigned` and `std_logic_signed` are simulated, synthesized and translated.

In detail:

- **VHDL: `shl` and `shr` (#11149)** of `std_logic_arith`, `std_logic_unsigned` and `std_logic_signed`, refused before as not declared: in the simulation, the synthesis and the Verilog translation. An unknown bit in the count gives all `'X'`; one in the value is moved as it is.
