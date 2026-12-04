In detail:

- **CodeQL's ten alerts of the MSP430 assembler, a script and four tests (#7136, #7137, #7138, #7139, #7140, #7141,
  #7142, #7145, #7146, #7147):** the MSP430 emulator's assembler backtracked quadratically on a line of many `;` or
  spaces (#7145–#7147, js/polynomial-redos: packages/silinx-msp430's fragment). The optimality-gaps review's LaTeX
  escaped a URL in three passes, a backslash's `%5C` then escaped as a `%` (#7140–#7142, js/double-escaping,
  js/incomplete-sanitization): one pass now, each character once, and a brace percent-encoded, where an unbalanced one
  closed `\href`'s or `\url`'s argument (scripts/optimality-gaps.mjs). Four tests built a regular expression from a
  net's, a path's or a file's name with escapes of their own, a few characters each (#7136–#7139): core/escape.js's
  `escRegExp` now (examples-gowin-1k, examples-gowin-4k, mcp-git and UI try-python). Tests: msp430-asm (lines of 50 000
  `;` or spaces), optimality-gaps (a link's braces, % and backslash).
