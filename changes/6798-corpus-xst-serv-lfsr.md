In detail:

- **serv builds in XST in the comparison with ISE (#6798):** XST refused `serv_rf_ram.v` ("Least significant bit of
  range specification is undefined" on `memory [0:depth-1]`): XST evaluates a module's defaults before its instance
  overrides them, and serv_rf_ram's `depth = 32*(32+csr_regs)/width` divides by `width`'s default, 0. The comparison's
  projects now carry a parameter's divisor as `((width) == 0 ? 1 : (width))` (`divisorsForXst`,
  `test/designs-corpus/xst-verilog.mjs`), the same value whenever the instance sets it; serv rewritten is proved
  equivalent to the original. Tests: designs-corpus-xst (the rewrite proved equivalent, its value at the defaults, the
  sources it leaves alone).
- **verilog-lfsr-prbs's ISE build no longer empty, lfsr-crc's complete (#6798):** XST dropped, with no message, the
  assignment of one bit of a memory's word in lfsr.v's `lfsr_mask` (`lfsr_mask_state[i][i] = 1'b1`): the LFSR's state
  masks stayed 0, so lfsr-prbs (its data input tied to 0) was constant and built as nothing but its I/Os, and lfsr-crc
  lost its state's feedback. The comparison's projects now write such an assignment as the whole word with that bit
  changed (`memoryBitWritesForXst`); lfsr-prbs and lfsr-crc rewritten are proved equivalent to the originals, and the
  proof fails with the assignment dropped. Tests: designs-corpus-xst (the rewrite proved equivalent, its values, the
  part selects, reads and comparisons it leaves alone).
