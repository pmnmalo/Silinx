In detail:

- **VHDL: the design's own operator between an aggregate and a literal (#12080)**, `("01", "10") + "11"`, has the error that it is not called; it was one about the
  aggregate's length. So has its own `+`, `-`, `*`, `/`, `mod`, `rem` or `abs` of literals alone, `"000" + "010"`, as it had between signals: VHDL's own was used in
  its place, with no message. A design whose operator gives the same value as VHDL's own worked and is now refused:
  give the operator a function's name, or keep the line with `-- silinx: ignore declared-operator`.
