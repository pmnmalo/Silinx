In detail:

- **Class inheritance (#8804):** src/sv-class.js lays a derived class's properties after its base's, copies its base's
  methods (its constructor chained by `super.new`), and calls a virtual method through `callNode`: one bound call per
  implementation, chosen when it runs (`{ op: 'vcall' }` in an expression, an `if` chain of `{ op: 'isa' }` in a
  statement); `castNode` binds `$cast`; `checkClasses` binds every method once a module's classes are declared
  (elab-instance.js). The Verilog parser reads `extends B(args)`, `pure virtual` prototypes and `q[i].m(…);`.
