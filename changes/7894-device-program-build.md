In detail:

- **A device's program compiled in `core/` (#7894):** the page's module that finds a microcontroller's program and
  compiles it by its toolchain (`web/js/bench-firmware-build.js`) keeps the page's own part, and the rest is
  `core/device-program-build.js`, moved as it was, for the automatic grading of the processors' programs to build them too.
