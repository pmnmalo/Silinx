In short:

- **An Arduino node's analogRead() and EEPROM:** a sketch that reads an analog pin or writes its EEPROM twice no longer
  stops; A0..A5 read 1023 or 0, their pins' levels.

In detail:

- **The AVR node's ADC and EEPROM (#6258):** `core/system-sim-avr.js` made the ATmega328P's ports, timers, USART, SPI and
  TWI only, so `analogRead()` waited for ever for its conversion and a second EEPROM write for EEPE. avr8js's ADC (A0..A5
  at 0 V or the board's VCC, as their pins are: a System's links are digital) and EEPROM (1 KB) are the node's now. Its
  watchdog is not modelled: a program that enables it is warned, once. The fidelity notes and docs/SYSTEMS.md say so.
  `test/system-sim-avr.test.js`: analogRead on A0, A3 and A5, two EEPROM writes and a read back, the watchdog's warning
  (and none for wdt_disable).
