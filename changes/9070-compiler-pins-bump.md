In short:

- An Arduino sketch, a LaunchPad's C program and a PIC24's C program are built by the compilers' new releases:
  @silinx/avr-gcc 0.2.1, @silinx/msp430-gcc 0.2.1 and @silinx/xc16 0.1.2, published by their release workflows with
  npm's provenance (which says where and from what each was built). The compilers themselves are the same (avr-gcc
  7.3.0, msp430-elf-gcc 9.3.1, XC16 v2.10); the first build after the update downloads the new package once (about 10, 7
  and 4 MB).

In detail:

- **The compilers' new releases pinned (#9070):** core/avr-gcc-pin.js, core/msp430-gcc-pin.js and core/xc16-pin.js pin
  @silinx/avr-gcc 0.2.1, @silinx/msp430-gcc 0.2.1 and @silinx/xc16 0.1.2 (their versions, their tarballs' URLs, SHA-512 as
  npm's registry gives it and SHA-256), the tarballs now matching the drivers Silinx runs, the packages' own sources in
  this repository at those versions (avr-gcc's sketch built with -g and its ELF, #6618; msp430-gcc's assembly lines for a
  debugger, #7071; a failed build leaving `process.exitCode` as it was, #7383, #7372; the packages' repository on
  github.com, #8921). The third-party notices name the new versions. Tests: avr-gcc-fetch, msp430-gcc-fetch, check-pins,
  avr-compile-server, xc16-compile-server, msp430-boards, mcp-msp430, system-firmware-sketch (the console's words with
  the new versions).
