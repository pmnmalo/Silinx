In short:

- **WREG as xc16-as reads it:** never a W register (Ws, Wb, Wd), only an f-form's destination (`inc f, WREG`) and the
  f of CLR, SETM, CP, CPB, CP0, the bit instructions, PUSH, POP, MUL and MOV's `WREG, f` / `f, WREG`; elsewhere refused.

In detail:

- **WREG (#7910):** the assembler read WREG as W0 in every place, so `inc WREG`, `com WREG, WREG`, `mov WREG, w1`, `mul.uu
  WREG, w3, w4` built where xc16-as refuses them, and `cp0 WREG`, `bset WREG, #4`, `push WREG`, `pop WREG` built W0's
  words, not XC16's f forms. Now WREG is the f address 0 where XC16 takes it, refused elsewhere; the f forms of BTST and
  BTSTS refuse .C / .Z and MUL f refuses .UU / .US / .SU / .SS, as xc16-as. 51 cases checked against XC16 2.10's own
  xc16-as (the @silinx/xc16 package's) recorded in test/pic24-asm-xc16.test.js.
