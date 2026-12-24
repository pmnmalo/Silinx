In short:

- **Arduino Uno R4 WiFi:** a new processor board, the Uno R4 Minima's RA4M1 with a 12 x 8 LED matrix, live on the bench: each
  LED as bright as the program lights it. Its programs in C, its USB serial port, and six examples (blinky-unor4wifi … uart-unor4wifi).
  Its ESP32-S3 (Wi-Fi, Bluetooth) is not simulated, nor is the board programmed yet.

In detail:

- **The Arduino Uno R4 WiFi on the bench (#10124):** its row (`core/boards-mcu.js`), its header's pins (`core/uno-r4-pins.js`), its
  starter, its Build, its examples, grading and the MCP server's tools, as the Minima's. Its USB serial port is the UART SCI9, its
  ESP32-S3 taken as a plain wire; a cable from SCI9 to another device is an error of Check Bench. Its drawing has its parts
  where Arduino's full pinout has them.
- **Its LED matrix (#10124):** `core/uno-r4-matrix.js` shows each LED's share of the last 50 ms against 1/96, that of an LED scanned
  alone. A program that leaves the matrix's pins alone runs as fast as before. The MCP server's `try_it` gives the picture
  in digits, 0 to 9, a row at a time.
- **Show inside, the Uno R4s (#10124):** the Minima's and the WiFi's RA4M1 in its LQFP64, wired to the board.
- **A UART's RX with nothing on it, on an Uno R4 (#10124):** a program that drives it to 0 is no longer told of a short circuit.
- **Portuguese (#10124):** Check Bench's error on a UART that only its board's USB reaches, a Zynq's PS's too.
- **The Uno R4 WiFi's pins and levels (#10124):** what each header pin can do (`core/board-functions.js`), its SPI's on other port pins
  than the Minima's; its inputs need 4 V to read a 1, as the Minima's.
