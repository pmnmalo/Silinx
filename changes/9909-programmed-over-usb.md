In short:

- The bench says how an iCE40 board and the OrangeCrab are really programmed: into their SPI flash over their USB, or by
  the DFU bootloader, not over JTAG.

In detail:

- **How an FPGA board is programmed, in the bench's lines (#9909):** Build Plan, Build All, `check_drawing` and Program said
  "over JTAG" of every FPGA board. The iCEBreaker's, the iCEstick's, the UPduino's and the OrangeCrab's lines now say their
  own way, in English and in Portuguese; the programming itself is the same. A GateMate evaluation board on a bench is
  refused with the same message as in a project of its own, with the `openFPGALoader` command to run.
