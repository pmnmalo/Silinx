In short:

- A PIC24 node and a Board project on the Explorer 16/32 have their row's [New]: New Source makes a C Source (main.c
  is XC16's starter: the JTAG port and the watchdog off, the LEDs on), an Assembly (a .s in xc16-as's syntax), a C
  Header or a drawing. Import Source takes its .c, .h, .s, .asm, .hex and drawings.

In detail:

- **A PIC24's sources (#6093):** core/source-types.js gives the PIC24 its types, as the AVR's row does: C Source,
  Assembly, C Header and the drawings its program is generated from (#5552). Import Source takes `.c`, `.h`, `.s`,
  `.asm`, `.hex` and drawings.
- **Its starters:** a type may have a file end of its own on a device (`sourceExtOf`): a PIC24's Assembly is a `.s`.
  core/new-source-text.js writes the PIC24's starters:
  - `main.c`: `#include <xc.h>`, `#pragma config JTAGEN = OFF` (#6027), `FWDTEN = OFF`, port A's LEDs on; another C
    file is a unit with its device's header;
  - the assembly in xc16-as's syntax (#5931): `.include "p24FJ1024GB610.inc"`, `.global __reset`, the stack;
  - a header with its guard.
- **Where they work:** the New Source dialog and the MCP's `new_source` (with `node`) make the same files, and the
  MCP's `import_source` takes the same files and refuses the others with the interface's words. Compile Firmware
  builds the node's `.c` and `.s` with XC16 (#5482); an imported `.asm` is Silinx's assembler's, as #5893 decides.
- **Docs:** the user guide's modes say so, in English and Portuguese.
- **Tests:**
  - source-types: the table, the files, the starters;
  - mcp-system-folders: new_source on a PIC24 node;
  - mcp-import-source: import_source on a PIC24 node;
  - xc16-starters, with the real XC16: main.c and a header, then the assembly, built with no warning, main.c's
    `.hex` lighting the LEDs on silinx-pic24;
  - UI device-source-tags: a PIC24 node's and an Explorer Board project's [New] and its list, an Assembly and a
    C Header made, Portuguese; both interfaces.
