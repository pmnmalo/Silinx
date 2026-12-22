In short:

- **The Tang Nano 20K's six LEDs:** the examples light LED0 to LED5, pins 15 to 20, in order from the left; before, only LED0 and
  LED1 were the example's. I/O Pin Planning lists all six, and the bench lights them by what the design drives on their pins.
- **The Tang Nano 20K's display moved:** in a new project the four digit enables (anodes) AN0 to AN3 are on header J5's pins
  42, 41, 56 and 54, no longer on 18, 19, 20 and 17. If you have a display wired, move these four wires, or keep the old
  pins in your constraints file. Projects already made keep theirs and work as before.
- **LEDs on a header:** Board Resources names them by where they are, "LEDs on J5 (a breadboard)", so that they are not taken
  for the board's own; on every board whose examples need them.

In detail:

- **The Tang Nano 20K's LED0..LED5 (#8770):** its `led_n` has the six pins, active low; a top with LED_LOW
  has `led<0..5>` on them and `led<6..7>` on J5's 51 and 48. The display's anodes were on LED2..LED5's lines, so a moving light
  crossed two LEDs and the digits lit the other four: they are on J5 now. A top without LED_LOW has its eight LEDs on J5, active
  high, as before, and with a display too its anodes stay on the old pins (`shares`, `before` in the board's data). Never a pin
  twice; every other board's constraints are the same, byte for byte.
- **A project made before (#8770):** its constraints file is not touched, and its anodes on the old pins are still a display's on
  the bench, in the MCP's `try_it`, in Check Constraints and when its board is changed.
- **The LEDs of a header or a Pmod (#8770):** Board Resources' heading says where they are and that they are a breadboard's
  (`groupTitle`, `place`), in Portuguese too: the Tang Nanos and Tang Primers, the UPduino, the OrangeCrab, the Colorlight i5,
  the STEP-MXO2, the MachXO3LF Starter Kit, the CrossLink-NX, the Certus-NX Versa and the GateMate.
