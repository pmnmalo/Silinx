In short:

- A SystemVerilog test bench may declare classes: properties, methods, `new`, handles and `null`, `this`; objects are
  kept in queues and passed to tasks, and `$display` and the waves show a handle as `Packet#1`.

In detail:

- **SystemVerilog's classes in test benches (#8804, phase 2 of #8664, its first part):** a class's properties and
  methods (functions and tasks, automatic, a task's waits taken), the constructor `new(…)`, handles compared with `==`
  and `!=`, true when they hold an object, in queues and arrays, passed to and returned by tasks and functions; a null
  handle's property an error at run time. Simulated, in Check Syntax and through the MCP's `simulate`; synthesis refuses
  a class. Inheritance, `virtual`, `static` and the other qualifiers are refused by name until the next parts. The
  class code is loaded with the interfaces' flattening, not at start-up.
