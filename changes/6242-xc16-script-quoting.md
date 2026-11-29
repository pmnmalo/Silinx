In detail:

- **XC16 build: every argument of the image's script single-quoted but the linker script's root (#6242):** the script
  that makes a PIC24 node's firmware in XC16's Docker image (`core/xc16-compile.js`) leaves only the linker script's
  argument's `$XC16_ROOT` to the shell, its rest quoted as any other argument; a source named with `$XC16_ROOT` and
  `$(…)` in it, single-quoted as any other, is no longer read by bash in the container.
