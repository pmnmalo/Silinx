In detail:

- **An STM32's analog pin given back to its level (#9268):** `setAnalog(name, null)` clears the voltage set, so the ADC
  reads the pin's level again (0 V or 3.3 V). Before, it read 0 V. The RP2350's `setAnalog` already worked this way.
