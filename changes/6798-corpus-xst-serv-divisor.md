In detail:

- **serv builds in XST in the comparison with ISE (#6798):** XST refused `serv_rf_ram.v` ("Least significant bit of
  range specification is undefined" on `memory [0:depth-1]`): XST evaluates a module's defaults before its instance
  overrides them, and serv_rf_ram's `depth = 32*(32+csr_regs)/width` divides by `width`'s default, 0. The comparison's
  projects now carry a parameter's divisor as `((width) == 0 ? 1 : (width))` (`divisorsForXst`,
  `test/designs-corpus/xst-verilog.mjs`), the same value whenever the instance sets it; serv rewritten is proved
  equivalent to the original. Tests: designs-corpus-xst (the rewrite proved equivalent, its value at the defaults, the
  sources it leaves alone).
