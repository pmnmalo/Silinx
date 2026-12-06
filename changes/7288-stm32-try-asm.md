In short:

- **Try it an STM32's assembly routine:** the editor of a Nucleo-F401RE's or a Blue Pill's `.s` (or `.S`) calls one of
  its routines with its input registers r0..r12, built by clang in the browser, and shows its registers, flags, the
  memory and pins it changed and its cycles.

In detail:

- **Try it an STM32's assembly routine (#7288, #7081's for its `.s`):** core/try-asm-stm32.js, through
  core/try-routine.js: its routines its code's labels from its text (a `.S`'s preprocessor lines, `#define`d names and
  macros left out), its input registers r0..r12, the node's program built as its Build builds it by clang and lld (every
  section kept), run from its reset to its `main`, then the routine called as a `BL` calls it until it returns to LR: its
  registers, xPSR's flags, the SRAM it changed by its labels (its stack left out), the pins, its cycles. In the page's
  worker (web/js/try-routine-ui.js; the `.S`'s Try it button too) and in Node for the MCP (server/stm32-try.js, no
  trust asked): `try_routine` with an STM32's `.s` and `registers`. Tests: try-asm-stm32 (unit and MCP), UI
  try-stm32-asm.
