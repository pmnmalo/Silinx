In detail:

- **What a chip's busy waits share is a module of its own (#10395):** the ranges and the parked chip, `src/busy-wait.js`,
  which the ESP32-C3's (`src/esp32c3-wait.js`) and Silinx's Raspberry Pi Pico use, each with its own instructions. The
  ESP32-C3's behaviour does not change.
