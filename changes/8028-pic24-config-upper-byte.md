In detail:

- **A PIC24 program's configuration words as XC16 writes them (#8028):** Silinx's PIC24 assembler wrote the upper byte
  of each configuration word the `config` directive sets as 0xff, where XC16 writes 0x00 (`__FWDT` 0x00ff9f, `__FICD`
  0x00ffdf); the examples' `.hex` files now match XC16's word for word, the configuration words too.
