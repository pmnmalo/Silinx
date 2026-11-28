In short:

- An Arduino node's sketch is built inside Silinx, by Arduino's own avr-gcc in WebAssembly: no arduino-cli to install, and
  in the browser edition too (downloaded once, about 10 MB).

In detail:

- **A sketch built by Silinx's avr-gcc (#5934):** Compile Firmware (and Build All, and the MCP's `run_process firmware`)
  builds an Arduino node's sketch with `@silinx/avr-gcc` 0.1.0 (Arduino's avr-gcc 7.3.0 and binutils 2.26 in WebAssembly,
  the Arduino AVR core 1.8.8, Wire and SPI), pinned in `core/avr-gcc-pin.js` (its tarball's SHA-512 and SHA-256, declared for
  the Pins workflow): the local server downloads it from npm's registry on its first use and keeps it in `~/.silinx/avr-gcc/`
  (`server/avr-gcc.js`, its files checked against its sums by each process); the browser edition's page downloads it into
  Cache Storage and runs it in a Web Worker of its own (`web/js/avr-gcc-worker.js`, the single-file edition's embedded). Both
  build through `core/avr-sketch-build.js`: the console's lines name the compiler, its errors and warnings by the project's
  file and line, the firmware made; flash and RAM checked as arduino-cli checks them. arduino-cli is used when config.json
  names it (`paths["arduino-cli"]`: its libraries, another core); `toolchain_info` says which compiler builds a sketch.
  The browser edition says so when a node has neither a sketch nor an `.asm`. NOTICE and THIRD-PARTY-NOTICES name the
  package (downloaded, not shipped). Tests: avr-gcc-fetch (the download, its checks and refusals, the pins, the build step's
  lines), avr-compile-server (with the real package: a sketch, its error by line, a drawing's C, uart-avr's hello.ino
  simulated and echoed by the FPGA byte for byte, no warning), check-pins, third-party; the UI test system-firmware-sketch
  (the server and the browser edition, both interfaces, Portuguese), system-firmware-asm.
