In short:

- A Zynq device's EMIO lines, its program's (the PS's) way to the board's LEDs, switches and headers, are set in its
  Properties: **+ EMIO Line**.

In detail:

- **A Zynq device's EMIO lines in its Properties (part of #9245):** each line's number, its board's pin and its ✕; **+ EMIO
  Line** adds the lowest free line on the first free pin; what the device's check refuses is said in the console.
