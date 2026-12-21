In short:

- **Damaged firmware is refused:** a `.hex` or a `.uf2` cut short, or a `.hex` with characters that are not hexadecimal, is
  no longer run or written to a board: the message says what is missing.

In detail:

- **Damaged firmware files (#9288):** an Intel HEX with no end-of-file record is refused for the AVR
  (`core/avr-firmware.js`), the STM32 (silinx-cortexm's `readHex`) and the micro:bit's firmware (`core/microbit-hex.js`), as
  it was for the MSP430 and the PIC24. The STM32's reader no longer takes `ZZ` as 0, nor a record longer than its count. A
  UF2 with blocks missing is refused for the Pico and the Pico 2. The local server reads an Arduino's and an MSP430's
  `.hex` before its programmer writes it.
