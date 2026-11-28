In detail:

- **The assembler's long lines read in linear time (#6031, #6030):** a bracketed operand was read with a regular
  expression that took cubic time on `[` followed by many spaces and no `]` (about 10 s on a line of 3000), and the
  check for an XC16-style source (`.global __reset`) ran one expression on the whole source that took quadratic time
  on `.globl` followed by many spaces. The operand is now cut at its brackets, and the check reads line by line, the
  comment cut first (a `__reset` on a later line after `.global` no longer counts). CodeQL's alerts 230 and 231; a
  test times both lines.
