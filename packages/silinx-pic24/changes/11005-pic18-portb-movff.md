In detail:

- **The PIC18's PORTB change interrupt (#11005):** MOVFF to PORTB leaves the mismatch, as the data sheet has it; the other instructions
  that write PORTB read it first, which ends it.
