In short:

- **The ESP32-C3 and ESP32-S3:** Espressif's ESP32-C3-DevKitM-1 (RISC-V) and ESP32-S3-DevKitC-1 are processor boards
  of the ESP32 type: a Board project of either, its MicroPython program emulated, its board drawn on the bench, and the
  program put on the real board over Web Serial, as the ESP32 DevKitC's.

In detail:

- **The ESP32-C3-DevKitM-1 and the ESP32-S3-DevKitC-1 (#6645):** two boards of the ESP32 node (`esp32-c3-devkitm`,
  `esp32-s3-devkitc`, their nodes `esp32c3` and `esp32s3`): their headers' GPIOs, J1 and J3 as Espressif's user guides
  give them (the C3's GPIO0…GPIO10, GPIO20, GPIO21, its GPIO18 and GPIO19 its USB's; the S3's GPIO0…GPIO21,
  GPIO35…GPIO48); their UART, SPI and I²C on MicroPython's default pins for their chips; their memories (the C3's
  400 KiB and 2 MiB file system, the S3's 512 KiB and 6 MiB). The node's `machine` is its chip's (`core/esp32-chips.js`,
  from MicroPython v1.29.0's esp32 port): the GPIOs Pin() takes (another "invalid pin"), the ADC's pins, the SPI, I2C and
  UART ids and their default pins, `machine.freq()` (160 MHz on both); the ESP32's as before, but a Pin of a GPIO it has
  not now raises "invalid pin" as on the board. Their drawings faithful to the boards (`web/js/emulator-esp32-devkit.js`:
  their modules, USB sockets, buttons, RGB LED, headers' silkscreen), the System Emulator's and the Circuit editor's part;
  New Project's ESP32 type offers them, and the MCP's `list_devices`, `new_project` and `set_design_properties`. The
  ESP32 DevKitC's examples, their benches wired to its pins, are not offered on them, and `new_project_from_example`
  refuses them there (`examplesFit`: an Uno's still on the Nano, a Pico's on the Pico W); the examples on them come in a
  later change.
