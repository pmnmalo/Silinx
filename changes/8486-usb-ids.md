In short:

- **More boards recognised by their USB:** the micro:bit v2, the Colorlight i5, the Tang Nano 4K and 1K and the GateMate
  evaluation board are matched to their devices, for Connected Boards, Program and Identify; a Pico waiting in BOOTSEL mode
  is said, with what to do.

In detail:

- **The USB ids still missing (#8486):** the micro:bit v2's DAPLink (0d28:0204, its serial port's chooser too), and the
  boards openFPGALoader programs by a cable of its own: the Colorlight i5's DAPLink (0d28:0204), the Tang Nano 4K's and 1K's
  BL702 and the GateMate board's FT2232H (0403:6010). A Raspberry Pi board in BOOTSEL mode (2e8a:0003, 2e8a:000f) is no
  device's board, but the message of a Pico with none connected says it is there.
