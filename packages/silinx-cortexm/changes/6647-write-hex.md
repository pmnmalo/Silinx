In detail:

- **`writeHex` (#6647, phase 5):** an image's segments written as Intel HEX (16 bytes a record, an extended linear
  address record at each 64 KB, the start linear address), read back by `readHex` the same: an STM32 board's firmware
  as a project's text file.
