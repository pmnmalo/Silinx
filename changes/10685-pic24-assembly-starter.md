In short:

- **PIC24, New Source's Assembly builds:** the program it writes was refused by Silinx's assembler for its two names of the
  stack, `__SP_init` and `__SPLIM_init`; programs already made with it build too. It now also turns the watchdog off.

In detail:

- **PIC24 assembly: the linker's names of the stack (#10685):** Silinx's assembler, which builds a device's folder of
  assembly alone, did not know `__SP_init` and `__SPLIM_init`, which New Source's Assembly uses. It now gives them as XC16's
  linker does, and refuses a program whose data leaves the stack less than 32 bytes. The code editor's completion and hover
  have the two names, and New Source's Assembly has `config __FWDT, FWDTEN_OFF`, as its main.c turns the watchdog off. The
  starter is built and run by a test of its own on every PIC24 board, and compared with XC16's words in the ISE runs.
