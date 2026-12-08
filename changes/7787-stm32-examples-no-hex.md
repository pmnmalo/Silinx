In short:

- The STM32 examples ship no firmware either: their C is built when they first run, by clang-arm where the computer
  has no arm-none-eabi-gcc.

In detail:

- **The STM32 examples ship no .hex (#7787, its last part):** the 12 firmware files of the Nucleo-F401RE and Blue Pill
  examples removed, now that a released local server builds an STM32's C with clang-arm downloaded on first use
  (#7817); their benches name `<id>/build/<id>.hex`, built when the firmware first runs, programs or is built.
  `scripts/stm32-examples.mjs` builds each firmware as a check and writes none. Docs: SYSTEMS.md. Tests:
  processor-examples-stm32 (no .hex shipped; clang's build of each example the .hex it shipped, by its SHA-256, no
  warning), clang-arm-fetch (blinky-nucleo built by the downloaded package, the same), firmware-first (blinky-nucleo
  built first into nucleo/build/, its exact lines), mcp-stm32 (its examples' file counts).
