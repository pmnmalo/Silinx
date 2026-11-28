In short:

- **Compile PS Program in the browser:** the browser edition and the Pages site compile a Zynq board's PS program
  themselves, with clang and lld in WebAssembly (downloaded once, about 23 MB), with the same messages as the
  server's gcc. Loading it on the board still needs Silinx's server.

In detail:

- **A Zynq's PS program compiled in the browser editions (#5904):** clang and lld (LLVM 22.1.0) in WebAssembly, the
  ARM back end only, with compiler-rt's builtins and picolibc 1.8.12: the npm package @silinx/clang-arm, built in
  pmnmalo/clang-arm on YoWASP's recipe and pinned (package.json, core/zynq-ps-clang.js's PINNED). It runs in the flow's
  worker: clang compiles each file with gcc's options for the Cortex-A9, then ld.lld links them with Silinx's startup
  code and linker script, or the user's. Its messages come by the project's file and line, as gcc's; the same checks
  as the server's, its ELF in the build. uart-zynq's and regs-zynq's ELFs have arm-none-eabi-gcc's sections and entry.
  Silinx's linker script discards .ARM.exidx (clang makes one entry per function, gcc none: no unwinding in C on bare
  metal). The MCP's run_process ps is unchanged (the server's gcc). NOTICE and THIRD-PARTY-NOTICES name the package
  (Apache-2.0 with the LLVM exception, picolibc's BSD and its others).
