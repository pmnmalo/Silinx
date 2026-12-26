In detail:

- **A dsPIC33's pointer that leaves its page goes on in the next one, or the one before (#10958):** `[Wn++]`, `[++Wn]`, `[Wn--]` and
  `[--Wn]` turn DSRPAG or DSWPAG as the data sheet's table 4-73 has it, so a program walks through constants or data longer than
  a page; a register offset, modulo and bit-reversed addressing wrap in the page. The address went to 0x0000 and no page turned.
