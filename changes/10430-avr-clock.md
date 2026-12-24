In detail:

- **An AVR's clock from its board's description (#10430):** the simulated ATmega takes its clock from its board's row in place of a
  constant of 16 MHz: its instructions, timers, serial ports and ADC follow it; its watchdog and its EEPROM keep their own times, set by
  oscillators of their own. The first step to the Arduino Pro Mini and the SparkFun Pro Micro at 3.3 V and 8 MHz; the boards there
  are, all at 16 MHz, run as before.
