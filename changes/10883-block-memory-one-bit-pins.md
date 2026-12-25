In short:

- **Block Memory on the Spartan-3E, in VHDL:** ISE builds the memories of 8 bits a block and the ROMs of 1 bit a block
  made of the device's primitives, which it refused. A module made before is corrected by opening it in its wizard and
  making it again.

In detail:

- **Block Memory: a pin of one bit that is a vector is given "0" (#10883):** the parity inputs of a RAMB16_S9 and a
  RAMB16_S9_S9 that hold no data, and the data inputs of a ROM's RAMB16_S1 and RAMB16_S1_S1, are
  `std_logic_vector(0 downto 0)`; the VHDL gave them `'0'`, a `std_logic`, which XST refuses (HDLParsers:800). The
  Verilog was right. Tests connect every pin of every block, of each family, kind, width and depth, to its port's type.
