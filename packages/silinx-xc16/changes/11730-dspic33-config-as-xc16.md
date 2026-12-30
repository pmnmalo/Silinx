In short:

- The dsPIC33EP512MU810's `#pragma config` gives the bytes Microchip's XC16 gives. The user ID's setting is `UID0`, as XC16's, no longer `FUID0`.

In detail:

- **The dsPIC33EP512MU810's configuration bytes (#11730),** compared with XC16 v2.10's own builds of every value of every setting and of each
  setting alone: `GSSK` and `APLK` had `ON` and `OFF` the other way round; `FCKSM = CSDCMD` is 2, not 3; `ICS = NONE` is added; the user
  ID's setting is `UID0`; the settings left out of a word the program sets take XC16's bits, so `ICS` alone leaves the JTAG port off.
- **The README (#11171)** says what was compared with XC16 and what differs: the start-up code, the vector table, the stack's end.
