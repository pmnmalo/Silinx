In short:

- The dsPIC33's REPEAT, its DO loop ended early (EDT) and its timers' flags with a prescaler are as its family's manual has them; a
  timer with a period of 0 raises no interrupt, on the PIC24 too.

In detail:

- **RA in a REPEAT's last turn, on the dsPIC33 (#11050):** 0 already, as RCOUNT (DS70359 figure 2-19); an interrupt taken there stacks it 0.
- **EDT set by a DO loop's last instruction or the last but one (#11051)** gives one more turn (DS70359 2.9.2, Early Termination). An outer loop's is no
  longer lost when an inner loop starts.
- **A timer with PRx 0 (#11052)** sets no interrupt flag (DS39704 14.6, DS70362 11.5), on the PIC24 and the dsPIC33.
- **The dsPIC33's TxIF with a prescaler (#11053)** comes one cycle after TMRx reaches PRx, not when it goes back to 0 (DS70362 figure 11-4).
  The time between two is the same.
