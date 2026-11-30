In detail:

- **The assembler's data labels (#6558):** `assemble` and `assembleProgram` give `data`, the program's `.bss` labels,
  each `{ name, addr, size }` (its bytes to the next label or to the end of `.bss`): a debugger's variables (Silinx's
  Simulate shows each as a wave).
