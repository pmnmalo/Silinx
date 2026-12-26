In detail:

- **SystemVerilog: `disable` of a block, a `fork` or a task ends the threads that its `join_any` or `join_none` left running (#11168),** the block over or not, with those they started in turn; `disable fork` ends those of a thread that has ended. They went on, with no message. A label on an `if`, a `case` or a loop (`M: for (…)`) is a name for `disable`.
