In detail:

- **The AVR engine general over its chip (#10121):** what the bench's engine took as the ATmega328P's (its memories, its
  ports, its timers, the pins of its USART, SPI, TWI and ADC, INT0 and INT1, its watchdog's vector, its return address) is
  the description of a chip and of its boards, `core/avr-chips.js`, which the engine reads; its USART is a module of its own,
  `core/bench-sim-avr-usart.js`. An Uno and a Nano run as before.
