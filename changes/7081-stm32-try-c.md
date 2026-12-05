In short:

- **Try it an STM32's C function:** the editor of a Nucleo-F401RE's or a Blue Pill's `.c` calls one of its functions with
  the arguments typed, built by clang in the browser, and shows its result, the globals and pins it changed, its cycles.

In detail:

- **Try it a C function of an STM32 (#7081, #6576 for the STM32 boards):** a function of an STM32 node's `.c` called by
  a caller generated in place of its `main()` (core/try-c-stm32.js: the node's C compiled with
  `-Dmain=__silinx_user_main`), the program built as its Build builds it in the browser, by clang and lld in WebAssembly
  (the page's worker; the MCP's in Node, server/stm32-try.js, no trust asked: clang runs in its sandbox), run on the
  emulated STM32 to the function's entry and its return: its result (AAPCS, soft float: r0, a double's r1:r0), the
  globals it changed by their C names, the pins, its cycles, clang's warnings. The node's Try it is its main.c
  (core/node-try.js). The MCP's `try_routine` with an STM32's `.c` or its node. Portuguese. An STM32's assembly routine:
  #7288. Tests: try-c-stm32 (unit and MCP), UI try-c-stm32.
