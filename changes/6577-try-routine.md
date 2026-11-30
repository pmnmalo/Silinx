In short:

- **Try it a routine:** in the code editor of an Arduino's or a PIC24's assembly program, Try it calls one of its
  routines with the input registers typed and says what it did: its cycles, the registers and flags it changed, the
  memory it wrote (by its label), the pins it changed.

In detail:

- **Try it an assembly routine (#6577, #6576, #6541's phase 3a):** core/try-routine.js: the program assembled, the routine
  at a code label called on the emulated CPU (avr8js, silinx-pic24) as a CALL from the harness's, its input registers
  set, run until it returns (or 1 000 000 cycles); its registers, flags, data memory (its stack's left out, by its data
  labels), the board's pins and its cycles. The code editor's Try it for a processor's .asm or .s
  (web/js/try-routine-ui.js, loaded with the editor): the green Try it panel under the code, its routine, its registers,
  Call, its results; its line in the console. The MCP's try_routine (the system set). Portuguese; docs (Systems).
