In detail:

- **The assembler reads a line of many `;` or spaces at once (#7145, #7146, #7147, CodeQL js/polynomial-redos):** its
  comment was cut by `/;.*$/`, its mnemonic split from its operands by `/^(\S+)\s*(.*)$/` and an immediate's constant
  generator tested by `/^\s*-?\s*(…)\s*$/`, which backtracked quadratically on a line that did not match (a lone carriage
  return, an expression): seconds on a line of 50 000 characters. The comment is cut at its first `;`, the mnemonic is
  the line's first word and the immediate is trimmed before its test, with the same words. Test: msp430-asm.
