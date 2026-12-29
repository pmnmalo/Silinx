In short:

- **Bits that nothing assigns are now a warning**: with `s(3 downto 2) <= …` alone and all of `s` read, Check Syntax says that
  `s<1:0>` is never assigned, as ISE does. An output port's bits, an array's element and a record's field too.

In detail:

- **The parts of a signal that nothing assigns (#11592):** a warning, in VHDL and in Verilog, for what is read and never assigned of a
  signal whose rest is assigned: each range of a vector's bits, each element of an array and each field of a record, or the bits
  missing of one, with the value kept, the initial one when there is one (`Silinx:653`; an array's elements side by side,
  `Silinx:1781`); and for each range of an output port's bits (`Silinx:1306` the top's, `Silinx:1305` an inner unit's). The words are
  XST's. Before, only a signal that nothing assigned at all was said. Where the bits written cannot be told, nothing is said. Each has
  its explanation and its correction, in English and in Portuguese.
