In detail:

- **The comparison with ISE builds FemtoRV32 Quark (#6720):** XST refused it (HDLCompilers:28, `instr` used before
  its declaration, which Yosys accepts); the comparison's projects now carry a Verilog source's module-level
  declarations moved before their first use, right after the module's header (a wire's value left in place as an
  `assign`, a declaration under `` `ifdef `` kept under it: `test/designs-corpus/declare-first.mjs`), for both flows.
  Of the corpus's Verilog files only FemtoRV32 Quark's changes; the moved module is proved equivalent to the original.
  Tests: designs-corpus-declare-first (FemtoRV32's shapes moved and proved equivalent, the sources left as they are).
