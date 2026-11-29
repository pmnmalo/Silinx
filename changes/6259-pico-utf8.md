In short:

- **A Pico's MicroPython program with accents:** `print("Olá")` on a System's Pico prints Olá, not a broken character.

In detail:

- **A Pico's program typed into its REPL as UTF-8 (#6259):** `core/system-sim-rp2040.js` typed each character's low byte
  (`charCodeAt(0) & 0xff`), so a character past ASCII reached MicroPython as one invalid byte; it now types the text's
  UTF-8 bytes. `test/system-sim-rp2040.test.js`: "Olá" one character of two bytes, written to the UART as such.
