In short:
- The Board Emulator lights the 7-segment displays of Terasic's DE10-Lite, DE0-CV, DE1-SoC and DE2-115, and shows the DE2-115's character LCD.

In detail:
- The Board Emulator emulates the Terasic boards' HEXn displays, a port each (no multiplexing), active low, the DE10-Lite's decimal point on its 8th bit: each segment lit the time its bit is low, in the event simulation and the compiled one; the drawings' digits are the emulator's, in the bench's drawings too. The DE2-115's 16 x 2 character LCD is the emulator's, its 8-bit bus (lcd_d's DB0..DB7: a byte a transfer, or DB7..DB4 in 4-bit mode), and neither is listed as "not emulated" any more (#6762).
