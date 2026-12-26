In detail:

- **The PIC18's 16-bit timers loaded by MOVWF (#10948):** MOVWF, CLRF and SETF to TMR0L, TMR1L or TMR3L give the timer the high byte
  that the program put in TMR0H, TMR1H or TMR3H, as MOVFF did; they took the timer's old one. MPLAB X's simulator does the same: a
  program of its own (`latches`) is among its traces, 61 in all.
