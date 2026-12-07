In short:

- The local server builds an STM32's C with no arm-none-eabi-gcc in a released Silinx too: clang and lld in WebAssembly
  are downloaded on the first build (about 30 MB, once) and kept.

In detail:

- **clang-arm downloaded on first use (#7817):** `@silinx/clang-arm` (clang and lld in WebAssembly, 97 MB) is a
  development dependency, not in a release's zip, so a released local server could build an STM32's C only with this
  computer's arm-none-eabi-gcc. Now, with none (or the project not trusted), it imports the installed package, else
  downloads it from npm's registry at package-lock.json's version and SHA-512, as the browser editions do, and keeps its
  `gen/` in `~/.silinx/clang-arm/clang-arm-<version>` (`SILINX_CLANG_ARM_DIR`), the SHA-256 of its files kept beside it
  and checked by every process (a file changed: downloaded again), saying so in the console (`server/clang-arm.js`;
  `server/pinned-package.js` keeps a folder other than `dist/`, its sums made from the checked tarball when the package
  ships none). Build, Build All, the MCP's `run_process firmware` and the firmware built before a run use it
  (`server/stm32-node-build.js` clangRunner); the refusal of an untrusted project's STM32 build is gone (clang runs in
  its sandbox). Docs: SYSTEMS.md. Tests: clang-arm-fetch (the pin; downloaded once, its sums, a changed file downloaded
  again; a wrong SHA-512, offline; blinky-nucleo's C built by the package downloaded, the .hex it ships byte for byte),
  mcp-stm32 (built by clang-arm with no arm-none-eabi-gcc, its exact lines, no warning).
