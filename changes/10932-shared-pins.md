In short:

- **More examples complete on three boards:** isqrt, micro80 and selftest on the STEP-MXO2, isqrt and uart on the Tang Nano 1K,
  isqrt on the Tang Nano 4K: their switches 4 to 7, or their serial port, are on header pins that the design leaves free.

In detail:

- **A part on pins another part of the board has, while the design leaves them free (part of #10932):** switches 4 to 7 of the STEP-MXO2 (with
  and without VGA) on the header's LD0, LD1, BTN0 and BTN1, of the Tang Nano 1K and the Tang Nano 4K on their LD4 to LD7, and the
  Tang Nano 1K's serial port on its SW2 and SW3. Board Resources and the MCP's `list_devices` say the condition, in English
  and, on the page, in Portuguese; *Auto-assign from Board* and New Project give such a part last, all of it or none, and
  never on a pin that the design uses; a design with both on a pin gets an error that names the pin and the two parts
  (Check Constraints, `pin_planning`, I/O Pin Planning's console). A project made before stays as it was. The pins by
  the makers' documents, not tried on a board.
