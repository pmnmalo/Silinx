In short:

- **isqrt, micro80 and selftest complete on the ULX3S:** their eight switches all have a pin, the first four its DIP switch, the
  others on its header J1.

In detail:

- **Switches 4 to 7 and a serial port on header pins nothing else has (part of #10932):** `sw[4..7]` on the ULX3S's J1 (gp8, gn8, gp9,
  gn9, with and without VGA) and on the Tang Nano 1K + VGA's P5; `rx` and `tx`, a USB-UART adapter's, on the Tang Nano 1K + VGA's P5
  and the Tang Nano 4K + VGA's P7 (at 3.3 V); New Project's bench has the switches. On the two Tang Nano + VGA boards the
  examples that use them run in the Board Emulator and do not build still: their display has no pin. The pins by the makers'
  documents, not tried on a board. A project made before keeps its constraints and its bench.
