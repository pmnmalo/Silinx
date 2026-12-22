In detail:

- **The assembler takes a byte's negative literal, as xc16-as does (#8910):** `mov.b #-1, w1` was refused (0 to 255 only);
  MOV.B, ADD.B, ADDC.B, SUB.B, SUBB.B, AND.B, XOR.B, IOR.B and RETLW.B now take -128 to 255, a negative one as its byte.
  A symbol's value is held to the same range, as XC16's linker holds it: a `.bss` label's address is still refused. The
  words and the refusals are XC16 2.10's.
- **The assembler takes a bit instruction's odd file register without .B, as xc16-as does (#8911):** `bset 0x801, #3` and
  `bset.w 0x801, #12` were refused (`f is a word's (even) address`); BSET, BCLR, BTG, BTST, BTSTS, BTSC and BTSS now build
  XC16's words, the address and the bit's number as written.
