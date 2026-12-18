In short:

- A Verilog or SystemVerilog test bench's `@r` or `wait (r)` on a variable declared in a block or a task wakes when the
  variable changes, as on a module's variable; it waited forever.

In detail:

- **An event control on a block's or a task's local variable (#8895):** `@r`, `@(posedge r)`, `@(r[1])`, `@(r + 1)`,
  `@(r or m)` and `wait (r == 2)` on a variable declared in a named or unnamed block, or in a task (static or
  automatic), wake when another branch of a fork in the same activation changes it (IEEE 1364-2005 9.7.2, IEEE 1800-2017
  9.4.2); they hung with no message, and `wait` warned that its condition depended on no signal. Each frame keeps a watch
  of a local variable a process waits on, and a write of the variable wakes its waiters
  (`packages/silinx-hdl/src/interp-locals.js`). Tests: lang-verilog-local-waits.
