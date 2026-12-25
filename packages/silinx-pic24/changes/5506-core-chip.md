In detail:

- **The core's chip (#5506):** `CPU` takes its chip (`chip`: the memories' sizes, the device ID, the interrupt controller's registers) and
  `Pic24Mcu` its core, configuration reader and RCON, the PIC24FJ1024GB610's by default, for the dsPIC33's to give their own. Its
  ports, pin select, timers, UARTs, captures, compares and I2C modules take their registers' tables the same way. A PIC24 behaves as before. A
  port's registers and pins are found once, not on each access: a program that toggles a pin runs about 1.6 times as fast.
