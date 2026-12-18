In short:

- In simulation SystemVerilog's 2-state types (`bit`, `byte`, `shortint`, `int`, `longint`) start at 0, not x, and
  an x or a z written to them becomes 0.

In detail:

- **SystemVerilog's 2-state types (#8805, #8824):** a variable of `bit`, `byte`, `shortint`, `int` or `longint`, or of
  a packed struct whose members are all 2-state, starts at 0 (IEEE 1800-2017 6.8, Table 6-7). So do an array's
  elements, a queue's and a dynamic array's new ones, a class's properties, a block's variables, a function's result
  and an output argument. An x or a z written to one becomes 0 (6.3.2): the whole variable, a part, an element, a
  queue's element, a class's property, a declaration's initializer. An empty queue's `pop_front()` / `pop_back()` and a
  missing element of an `int` queue give 0, and a `byte` dynamic array's new elements show 0 in the waves. The parser marks the 2-state types (`two`), and
  the elaborator and the interpreter follow the mark. The 4-state types (`logic`, `reg`, `integer`) start at x as
  before. In synthesis a 2-state register now starts at 0, its flip-flops' INIT, as it is simulated; before it was left
  free. The cells are the same, there are no new warnings, and the examples' SystemVerilog uses `logic` and is
  unchanged. Not yet: a cast to a 2-state type (`int'(x)`) keeps x bits.
  Tests: lang-verilog-sv-two-state.
