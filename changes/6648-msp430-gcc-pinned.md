In detail:

- **TI's MSP430 compiler pinned (#6648):** core/msp430-gcc-pin.js pins @silinx/msp430-gcc 0.1.0 (TI's msp430-elf-gcc 9.3.1
  in WebAssembly: its version, its tarball's URL, SHA-512 and SHA-256, declared for the monthly Pins workflow); the local
  server and the MCP server download it from npm's registry on the first build of a LaunchPad's C program, check its
  SHA-512 and keep it in ~/.silinx/msp430-gcc/ (server/msp430-gcc.js), as Arduino's avr-gcc is. The download and its checks
  move from server/avr-gcc.js to server/pinned-package.js, shared by both, avr-gcc's messages the same. NOTICE and
  THIRD-PARTY-NOTICES name the package and its licences. Tests: msp430-gcc-fetch (downloaded once, kept, checked again, the
  refusals, the pins; the package itself downloaded: a blink built for the MSP430G2553 and the MSP430FR2433), avr-gcc-fetch,
  check-pins.
