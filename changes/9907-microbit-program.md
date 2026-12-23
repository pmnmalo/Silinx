In short:

- A micro:bit with no program on the bench is told to give it a `.py`, not a `.hex` or an `.elf`.

In detail:

- **A processor with nothing to run (#9907):** Simulate asked for "a .hex or an .elf of the project" for a micro:bit, which
  takes only a `.py`; it now asks for a `.py` of the project (MicroPython), as an ESP32's does. An STM32's and an MSP430's
  message is in Portuguese too, as the other boards' were.
