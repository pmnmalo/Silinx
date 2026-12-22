In detail:

- **A Raspberry Pi Pico's times on the bench the same whatever the bench's windows (#9631):** a byte received on its UART
  was given to its program at the end of the window the bench ran it in, up to 100 µs late, and a core asleep could wake up
  to a cycle late; so the same run changed its pins at other times when only the windows' width changed (the
  `uart-fpga-pico` example's LED by up to 1.3 µs). Each byte is now given as its last bit is read and a sleep ends at its
  alarm, in C, MicroPython and CircuitPython.
