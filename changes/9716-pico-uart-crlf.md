In short:

- A Pico's C: `uart_putc` and `uart_puts` send a line feed as it is, as the Pico SDK's; `printf` still sends CR LF.

In detail:

- **A Pico's `uart_putc` and `uart_puts` send what they are given (#9716):** `pico.h` sent a CR before each line feed, which the Pico
  SDK does by default in its stdio only. `printf` does it itself now, and leaves a line feed after the program's own CR as it is.
