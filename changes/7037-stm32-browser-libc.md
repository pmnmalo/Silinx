In short:

- An STM32 program built in the browser now has its C library: floating point, `<math.h>`, `snprintf`, as the local
  server's arm-none-eabi-gcc build.

In detail:

- **The STM32's C library in the browser (#7037):** `@silinx/clang-arm` 22.1.0-5 (its Thumb multilibs: picolibc's libc
  and libm, compiler-rt's builtins, for the Cortex-M3's ARMv7-M and the M4's ARMv7E-M) replaces 22.1.0-3.
  `core/stm32-clang.js` links them for the part's core (`-L/usr/arm-none-eabi/lib/thumb/<v7-m|v7e-m>/nofp`, `-lc -lm
  -lclang_rt.builtins`), so Silinx's own runtime (the memory functions, the 64-bit divisions) and the floating-point
  refusal are gone. `printf` writes nothing, as gcc's build with nosys's `_write`, unless the program gives its own
  `stdout` (Silinx's weak `stdin`, `stdout` and `stderr`, `silinx/stdio.c`). The Zynq PS's build is unchanged (its
  sysroot's ARM libraries stay where they were). Tests: stm32-compile (sqrtf, the float operations, exp and sin against
  JavaScript's, snprintf's text, printf's count, on both cores; compiler-rt's 64-bit divisions against BigInt's).
