In detail:

- **The AVR, STM32 and ESP boards' facts in their rows (#11096, the programming audit's phase 5):** an AVR board's name for arduino-cli,
  its header pins' port pins and its bootloader, an STM32 board's pins in use, and what MicroPython's build for an ESP or a Nano 33 BLE
  changes are in the board's row of `core/boards-mcu.js`, no longer in tables of `core/avr-chips.js`, `core/avr-compile.js`,
  `core/stk500.js`, `core/reactive-c-stm32.js`, `core/reactive-py-pins.js` and `core/esp32-chips.js`. The registers Identify blinks an
  STM32 board's LED with are worked out from its pin (`core/identify-mcu.js`). Nothing changes in use.
