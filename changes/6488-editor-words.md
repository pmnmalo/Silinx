In short:

- **The code editor completes and explains words in every language:** in an AVR's or a PIC24's assembly, its
  instructions, directives, registers, bits and vectors; in C and C++, the keywords, the types and the processor's
  registers (a PIC24's bit fields, LATAbits, and its interrupts' functions too); everywhere, the file's own names.
  Hovering over a register or a bit shows its address or its number.

In detail:

- **The editor's vocabulary (#6488):** `core/editor-vocab.js` gives each language's and device's words with their kind
  and their address or number (the ATmega328P's from `core/avr-m328p.js`, the PIC24FJ1024GB610's from silinx-pic24);
  `web/js/editor-words.js` offers them as typed from the second letter (Ctrl+Space too), not in a comment or a string,
  with the file's own names and their kind letter, and shows a register's or a bit's address or number on hover. Python
  keeps its grammar's completion; VHDL's and Verilog's are as before. The view only: no MCP tool.
  `test/editor-vocab.test.js` (every register a name its assembler takes), `test/ui/editor-words.test.js`.
