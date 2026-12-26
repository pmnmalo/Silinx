In short:

- **VHDL simulation: a line held by a pull-up is `'H'`, and `'H'` is not `'1'`** to `=`, `/=` and `case`, as in GHDL and other simulators. **Designs you already have may simulate differently**, and
  no longer as on the board, where they compare such a line with `'1'`: a warning at the line says so. Read the line with `to_X01(sda)`.

In detail:

- **VHDL's weak values compared (#11184):** `'H'` equals only `'H'`, and `'L'` only `'L'`, for a `std_logic` and a `std_logic_vector`; the simulation took their level, and said nothing.
  `rising_edge`, `to_X01` and the comparisons of `numeric_std` and of Synopsys's packages read the level, as before. The synthesis is as it was.
- `to_X01` of a `'Z'` is `'X'`, as the package has it; it was `'Z'`.
- The i2c-avr example's FPGA, and the I²C module generated from a register map, read SCL and SDA with `to_X01`. The IOBUF's model gives a pulled-up pin as a strong 1.
- Try it runs a design with weak values by the event-driven engine: the compiled one has 0 and 1 alone.
- The Test Bench Wizard's VHDL benches and Verify's counterexample bench write a pulled-up line's level, `1`; the wizard keeps it as an expected value, and Verify's bench compares the two modules' outputs by level.
