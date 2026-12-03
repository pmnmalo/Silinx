In short:

- **Examples on the ESP32-S3 and ESP32-C3:** the ESP32 DevKitC's six examples (blinky, traffic, stopwatch, clock, lock,
  uart) on the ESP32-S3-DevKitC-1 (blinky-esp32s3 …) and on the ESP32-C3-DevKitM-1 (blinky-esp32c3 …), each board
  offering its own in New Project.

In detail:

- **The ESP32-S3's and ESP32-C3's examples (#6645):** `scripts/esp32-examples.mjs` makes them from the DevKitC's: the
  same programs with their shield's pins, their benches drawn for their boards' headers, their nodes' folders and
  consoles theirs. The S3's shield is the DevKitC's on 22 of its GPIOs; the C3's header has 11 GPIOs free of its UART0's
  REPL, so its LEDs and its LCD are on two 74HC595s in a chain (SER GPIO2, SRCLK GPIO10, RCLK GPIO9), its buttons and
  switches on GPIO0, 1, 3, 4 and GPIO5..8. Each ESP32 board has its own examples (`BOARD_SUFFIX`, `exampleBoardOf`):
  New Project offers a board's own, and `new_project_from_example` refuses another's, naming its own (an Uno's on the
  Nano and a Pico's on the Pico W as before).
