In detail:

- **VHDL: the design's own operator of literals alone (#12114)**, `"011" xor "001"`, `"011" & "001"`, `not "011"`, `"011" + "001"` of `unsigned`s or `signed`s, or
  `1 + 2` with an integer's, has the error that it is not called, also in a function's argument, in an operand in brackets and in a range: VHDL's own was used in its
  place, with no message. A design whose operator gives the same value as VHDL's own worked and is now refused: give the operator a function's name, or
  keep the line with `-- silinx: ignore declared-operator`.
