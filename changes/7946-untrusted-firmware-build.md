In short:

- **A PIC24 example made by an assistant runs under Try it:** the bench's Try it, Emulate Bench and the node's Build
  build its C by Silinx's XC16 though the project is not trusted, as they build an MSP430's or an STM32's. A run whose
  firmware does not build shows why: the compiler's errors by file and line before its ERROR line.

In detail:

- **A microcontroller's Build of an untrusted project by Silinx's own tools (#7946):** the node's Build, Build All and the
  MCP's `run_process` (`firmware`, `build`) refused every untrusted project (imported, cloned, made through the MCP
  server), naming arduino-cli, even a PIC24's C built by Silinx's XC16 in WebAssembly. So Try it on the bench of an
  assistant's clock-pic24 said only `its firmware pic/build/clock.hex did not build`. Now only a compiler of the computer
  asks for trust: arduino-cli named in config.json, Microchip's XC16, arm-none-eabi-gcc (`server/avr-compile.js`
  `nativeRefusal`). A Build that cannot start says why in an ERROR line and an Errors tab entry
  (`ERROR: System node <id>: …`). A run whose firmware failed to build turns the console's filter to the build's lines, so
  its errors by file and line show before its ERROR line, whatever task ran it. Every PIC24 example, made by an
  assistant, builds and runs under Try it on the bench (`test/firmware-trust.test.js`,
  `test/ui/bench-firmware-trust.test.js`).
