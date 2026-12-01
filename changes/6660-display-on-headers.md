In detail:

- **A design's display whole on a board's headers (#6660):** the pin assignment by direction no longer puts a display's
  ports (seg, dp, an) or a VGA's (vga_*) on a board's spare LEDs (the Cmod A7's and the Arty Z7's RGB LEDs) when the
  board has headers: they go there whole, a module the Board Emulator draws; a board with no headers as before.
