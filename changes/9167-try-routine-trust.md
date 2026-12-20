In detail:

- **A C function's Try it and trust, as the Build (#9167):** an untrusted project's Arduino function is tried by Silinx's
  avr-gcc in WebAssembly, as its Build and the bench's run build it (the MCP's `try_it` `routine` refused it before, while
  `try_it` `bench` built the same sketch); a PIC24's waits for Trust Project only when Microchip's XC16 of this computer
  would build it (`server/avr-compile.js` nativeRefusal, #7946), Silinx's XC16 running in its sandbox.
