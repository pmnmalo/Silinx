In detail:

- **`readElf` of another machine (#9232):** `readElf(bytes, { machine: 243 })` reads a RISC-V's ELF; with no `machine`, an
  ARM's alone, as before.
