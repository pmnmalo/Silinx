In short:

- A PIC24 assembly program can write a byte's negative literal (`mov.b #-1, w1`) and a bit of an odd file register
  (`bset 0x801, #3`), as with XC16.

In detail:

- **PIC24 assembler: a byte's literal from -128, a bit's odd file register (#8910, #8911):** MOV.B, the arithmetic and logic
  instructions' .B and RETLW.B take -128 to 255, and BSET, BCLR, BTG, BTST, BTSTS, BTSC and BTSS an odd file register with
  no suffix or .W, each with XC16's words; both were refused.
