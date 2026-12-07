In short:

- The Parts panel's Chips group has microcontrollers too: an ATmega328P, an RP2040 and an MSP430G2553, each placed on a
  bench as a device of its own that runs as its board's.

In detail:

- **The bare microcontroller chips (#7662, after #7658's FPGAs; the maintainer's):** an ATmega328P (PDIP-28), an RP2040
  (QFN-56) and an MSP430G2553 (PDIP-20), their pins their datasheets' (core/mcu-chips.js), drawn as the FPGAs' chips are,
  a DIP's two rows (web/js/circuit-draw-chip.js), in the Chips group after the FPGAs. Each runs as the board it is the
  microcontroller of: its node that board's, a microcontroller's (an ATmega328P an Arduino Uno's, an RP2040 a Pico's, an
  MSP430G2553 an MSP-EXP430G2ET's: its language, its firmware, its build, its emulator; core/system-doc.js partNodeKind,
  benchPartDef), each of its pins that board's pin (PB5 the Uno's D13, core/system-circuit.js), its supply's, crystal's
  and reset's not simulated. Placed on a bench, it is named after its part (atmega328p), its Design pane row naming its
  chip. Their pins' tables are loaded when first used, a chip drawn or listed (core/mcu-chip-index.js, the small index the
  bench's reader needs; the page's start-up as it was). The MCP's `edit_circuit` adds one the same. The other microcontrollers' chips (a PIC24, an STM32, an nRF52, an
  ESP32's module) are left for later. Tests: mcu-chips and mcu-chip-index (unit), mcp-chips, the UI test chips-group.
