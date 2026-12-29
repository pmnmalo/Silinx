In short:

- **Drawings on the dsPIC33:** a state diagram, an ASM chart, a Petri net or a truth table on the Explorer 16/32 with the
  dsPIC33EP512MU810 makes its C, as on the PIC24.

In detail:

- **A drawing's C on the dsPIC33EP512MU810 (#11169):** made from the moment the drawing is created, on this chip's registers
  (`ANSELx`) and its module's pins (RG0 free, RD12 the EEPROM's, RG2 and RG3 inputs only), by `core/reactive-c-pic24.js`; New Source,
  Import Source and the MCP's `new_source`, `write_file` and `import_source` take the four drawings on this board. The PIC24's C is unchanged.
