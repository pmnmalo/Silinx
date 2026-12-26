In short:

- **A pin's drive, slew rate, I/O standard, pull and `LOC` given in the source, or by an `INST` line of the UCF**, reach the pin with the Silinx toolchain on the Spartan-3E and
  the Spartan-6. They were dropped with no message, and the pin had the defaults (12 mA, slow, LVCMOS25). A design that gives them now has them on the board. A UCF
  whose `INST` line gives such a setting to a name that the design does not have is now refused: correct the name, or give the setting to the port with `NET`.

In detail:

- **A pad's settings from every place that ISE takes them from (#10901):** `LOC`, `IOSTANDARD`, `DRIVE`, `SLEW`, `PULLUP`, `PULLDOWN` and `KEEPER` as the attributes of the top's ports, as
  the parameters, generics or attributes of an I/O buffer, in Verilog and in VHDL, and by the UCF's `INST`, by the name of a buffer that the synthesis adds too (`io_OBUF`). The UCF's
  `NET` wins over `INST`, which wins over the source, an instance over its port, as in ISE; a different value that is replaced is a warning, and so are the
  attributes of an inner module's port, which is no pad. An `INST` that gives a setting to no I/O buffer of the design stops Translate, as in ISE. The check of a bank's one VCCO reads the result. In Portuguese too.
