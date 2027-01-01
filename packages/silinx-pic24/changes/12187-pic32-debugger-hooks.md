In detail:

- **A debugger's hooks on the PIC32's node (#12187):** `Pic32Node`'s `before()` is called before each instruction and stops the run there
  when it gives false; `after(pc, sp)` once it ran, or an interrupt or an exception was taken, with its address and its stack
  pointer. A jump and its delay slot are one instruction to both.
