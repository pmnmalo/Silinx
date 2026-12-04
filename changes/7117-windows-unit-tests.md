In detail:

- **The unit tests on Windows (#7117, #7119, #7120, #7121):** the nightly's Windows jobs failed on tests that assumed
  `/` in a path: the Circuit examples' bench files listed with `\` (test/mcp-circuit-example-bench.test.js), a merge
  option's path with `\`, an escape in git's configuration, which git then refused (test/git.test.js); the STM32 builds by the
  local server's arm-none-eabi-gcc run on its stand-in, a script run by its `#!` line, now skipped on Windows as the
  Zynq's and the Arduino's stand-ins are (test/stm32-compile-server.test.js, test/stm32-boards.test.js). (#7119's push
  URL deleted by a pattern that left a Windows path's `\` unescaped, test/mcp-git.test.js, takes core/escape.js's
  escRegExp since #7159.)
