In short:

- **ROMs in LUTs on the 7-series and the Spartan-6:** a ROM asked for in LUTs takes far fewer of them, and the design is faster.

In detail:

- **A ROM in LUTs mapped apart from the logic around it on the 7-series and the Spartan-6 (#7179):** a memory with `rom_style "logic"` (the
  HDL's "distributed") goes into a module of its own between the memory step and the LUT mapping (`synth-rom.js`), mapped
  without the passes that broke its multiplexers' tree, then flattened back. light8080 with its 512 x 32 microcode ROM so:
  539 -> 286 LUTs, 9 -> 7 levels (the Spartan-6: 532 -> 284); micro80 with it so on the Basys 3: 485 -> 315 LUTs, 88.7 -> 96.5 MHz by nextpnr's
  estimate (seeds 1 to 3, mean). A design with no such ROM is synthesized as before.
