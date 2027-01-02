In short:

- **Drawings on the PIC32:** a state diagram, an ASM chart, a Petri net or a truth table on the Explorer 16/32 with the
  PIC32MX360F512L makes its C, as on the PIC24 and the dsPIC33.

In detail:

- **A drawing's C on the PIC32MX360F512L (#12185):** made from the moment the drawing is created, on this chip's registers and its
  module's pins, by `core/reactive-c-pic32.js`; it makes port B's pins digital and turns the JTAG port off when a port is on one of its
  pins. A port named as a register, as a word of C or as what the compiler defines (`mips`, `INT8_MAX`) is renamed, with a warning. A
  Library drawing that the device lists is built with its program. New Source, Import Source and the MCP's `new_source`,
  `write_file` and `import_source` take the four drawings on this board.
