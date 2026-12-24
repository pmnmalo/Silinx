In short:

- **The PICDEM 2 Plus's PIC16F877A has its data EEPROM** in Try it and on the bench: a program's settings kept through a reset.

In detail:

- **The PIC16F877A's data EEPROM (#5506):** it starts with the `.hex`'s bytes; a write takes 4 ms, as the data sheet's typical
  one. What a program does wrong with it (no WREN, not the data sheet's sequence) is said once in the console.
