In detail:

- **micro80's ISE warnings with its microcode ROM in a block RAM (#7376):** since #7065, XST no longer reports three
  unused microcode bits (`cpu/ucode_25`, light8080's `ucode_12` and `ucode_13`), and its unconnected ports of light8080 are on
  line 77 of micro80_top.vhd. The Mimas V2's list is now the Spartan-6's. The Spartan-3A Starter Kit's has its own, with
  map's 29 dangling data inputs (`PhysDesignRules:812`) of the ROM's block RAM, expected: a ROM writes nothing. A test checks the line against the top.
