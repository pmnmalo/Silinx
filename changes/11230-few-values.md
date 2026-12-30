In detail:

- **Check for a Chip finds a register that an output shows for few of its values (#11230):** `q <= '1' when a = 50000 else '0'`, with `a` a
  16-bit counter that no reset sets, was accepted, since no power-up tried came to that value. Some power-ups now start the registers at
  the values the design compares them with, and the output that shows one refuses the design, naming the register.
