In short:

- **PIC24 assembly:** WREG is taken where XC16 takes it and refused where XC16 refuses it (`inc WREG`, `mov WREG, w1`),
  and `cp0 WREG`, `bset WREG, #4`, `push WREG` build XC16's words.

In detail:

- **The PIC24 assembler's WREG (#7910):** silinx-pic24's assembler reads WREG as xc16-as does (its fragment).
