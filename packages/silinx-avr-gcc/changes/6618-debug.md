In detail:

- **A sketch built with -g (#6618):** `buildSketch` compiles with `-g`, as the Arduino AVR core's recipes do (its `.hex`
  the same), and returns its ELF (`elf`, its bytes: its DWARF line table and symbols, a debugger's); `debug: false`
  leaves -g out.
