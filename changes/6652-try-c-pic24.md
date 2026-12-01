In short:

- **Try it a PIC24's C function:** in a PIC24 node's C, Try it calls one of the file's functions with the arguments
  typed, its program built by XC16 on the local server, and says its result, the global variables and the pins it
  changed, and its cycles.

In detail:

- **Try it a C function of a PIC24 (#6652, #6541's phase 3):** core/try-c-pic24.js: a PIC24 node's .c's functions of
  scalar parameters and result (core/try-c.js's), a caller generated in place of the program's main(); the program built
  on the local server by the XC16 its Build finds (server/xc16-try.js, core/xc16-compile.js xc16TryCommands: each unit
  with its main renamed, -Dmain=__silinx_user_main, the caller, the link as Build's; in build/nodes/<id>/try/, a trusted
  project's), XC16's start-up code run, the function called on the emulated PIC24 (silinx-pic24) from its entry to its
  return: its result (W0, W1:W0), the globals it changed (the ELF's objects of data memory), the pins, its cycles, XC16's
  warnings. The code editor's Try it of a PIC24's .c (POST /projects/:p/try-c, the file as the editor has it; the browser
  edition says XC16 is the local server's); the MCP's try_routine with a PIC24's .c and its arguments. Portuguese; docs
  (Systems). Tests: a stand-in for XC16's build (test/fixtures/xc16-stub/try-stub.mjs), the real XC16 when installed.
