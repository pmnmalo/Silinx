In short:

- **State diagrams, ASM charts and Petri nets:** a condition with `^` or `|` beside `.` and no parentheses gives a warning:
  `a ^ b.c` is read as `(a ^ b).c`, and in a truth table as `a ^ (b.c)`.

In detail:

- **An XOR or a `|` beside an AND with no parentheses (#10820):** in a state diagram's condition, an ASM chart's decision or
  action and a Petri net's guard, an XOR (`^`, `xor`, `⊕`) or a `|` that is an operand of an AND of the Boolean notation (`.`,
  `·`, `∧`, `and`) with no parentheses is a warning of the check, the MCP server's `check_drawing` too: how it is read, how a
  truth table reads it, and to write the parentheses. The meaning and the HDL are as before; nothing is said for `&&` and `&`.
