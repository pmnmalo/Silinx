In short:

- **Designs that write a part of a record's field: build them again.** A design that writes one bit or a slice of a record's field (`q.h(3) <= x;`), or of an alias of a slice, a packed
  struct's member or a packed array's element, could be built wrong with the Silinx toolchain: flip-flops missing, or another field's bits written. The Board Emulator's compiled
  simulator, Verify and the grading's proofs read such a design wrong too; the test benches' simulation was right, and so are ISE's and Vivado's builds. Every version from 15.10.1 to 16.0.3 has it.

In detail:

- **A write to a part of a part is synthesized as it is written (#10399):** the description given to Yosys selected a part of a part (`q[7:4][3]`), which Yosys does not take: at a
  constant index the write was lost, with Yosys's warning "used but has no driver" in the log; at a variable one it landed in other bits, with no message. It is now one select of the
  whole signal, in VHDL (a record's field, a nested one's, an array of records', an alias, an alias of an alias) and in SystemVerilog (a struct's member, an array of structs', a packed
  array's element). An index past its part writes nothing, never the next field.
