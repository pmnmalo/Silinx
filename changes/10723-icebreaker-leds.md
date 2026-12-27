In short:

- **iCEBreaker:** the snap-off part's five LEDs are where the board has them, with their colours and names: the red one in the
  middle is pin 26. A circuit saved before keeps its connections.

In detail:

- **The iCEBreaker's snap-off LEDs by its maker's PCB (#10723):** LED1, red, in the middle is pin 26; LED2 on the left 27, LED3 on
  the right 25, LED4 at the top 23, LED5 at the bottom 21, green, each with its name beside it. They were placed by the numbers of
  IceStorm's PCF, which are not the board's. The order of the `led` pins (27, 25, 21, 23, 26) stays: a design's `led[0]` is LED2.
  A wire saved on one of these LEDs stays on its pin, the board's part marked `pinout` when it is written since.
