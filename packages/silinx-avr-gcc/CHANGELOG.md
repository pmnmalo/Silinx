# Changelog

What changed in each version of @silinx/avr-gcc, Arduino's AVR toolchain in WebAssembly for Silinx. The newest version is
first. Its versions are its own (semver, 0.x until its API is stable), apart from Silinx's. What changed since the last
release is in [changes/](changes/).

## 0.3.0

In short:

- **The Arduino Mega 2560 and the Arduino Leonardo:** their sketches are built too, with Arduino's libraries for the
  ATmega2560 and the ATmega32U4.

In detail:

- **Two more chips (#10121):** the boards `arduino-mega` and `arduino-leonardo`. The ATmega2560's `avr6` libgcc and
  avr-libc, startup, header and linker script, the ATmega32U4's startup, library and header, the core's `mega` and
  `leonardo` variants, and the Arduino core, Wire and SPI precompiled for each chip (`arduino/lib/<chip>/`). The
  ATmega328P's files are where they were, and the same.
- **`archivesOf(board)`, `CHIPS` (#10121):** exported; `linkSteps(objs, archives, { board, elf, hex })` takes its board. The
  linker is given its chip's libraries only. A board whose chip the package's files lack is refused by name.
- **The oracle (#10121):** each sketch built for a board of each chip, and one more for each new chip: the Mega's past
  128 KB, called through a pointer and read there; `--board` runs one board's.
- **The tools' functions made by the caller (#7168):** the toolchain's `scriptFunction` option, `(params, body) =>
  function`, makes each tool's function of its module's text, so that a page runs it through its Trusted Types policy;
  `new Function` by default, as before.

## 0.2.1

In detail:

- **The package's repository on github.com (#8921):** package.json's `repository.url`, the README's links and
  build/SOURCES.md named a mirror's host in place of github.com, and npm's provenance check refuses a package whose
  repository is not the one its workflow ran in (E422, as @silinx/avr-gcc's publishing was refused). They now name
  https://github.com/pmnmalo/Silinx. Test: package-repository (every package's repository as provenance expects it).

## 0.2.0

In short:

- The package carries the text of its JavaScript's licence, AGPL-3.0, in its `LICENSE`.

In detail:

- **A failed build leaves `process.exitCode` as it was (#7383):** in Node, Emscripten's runtime set `process.exitCode`
  to a tool's non-zero exit (cc1plus on a sketch's error), so a process whose build failed on purpose exited 1; the
  driver's `run` keeps it as it was around each tool's run.
- **A sketch built with -g (#6618):** `buildSketch` compiles with `-g`, as the Arduino AVR core's recipes do (its `.hex`
  the same), and returns its ELF (`elf`, its bytes: its DWARF line table and symbols, a debugger's); `debug: false`
  leaves -g out.
- **Its JavaScript's licence in the package (#6279):** `LICENSE` (the GNU AGPL-3.0's text, Silinx's) at the package's root
  and in its `files`; before, the package declared `AGPL-3.0-only` but shipped only the GPL-3.0, the GCC Runtime Library
  Exception's, avr-libc's and the LGPL-2.1's texts (`dist/LICENSES/`). Its README says where each licence's text is.
  Test: silinx-avr-gcc-package (its `files`, its `LICENSE` Silinx's AGPL-3.0).
- **A page's bundler leaves Node out (#5934):** `createAvrGcc` imports Node's `node:module` by a variable's name, so that a
  browser bundle (Silinx's single-file edition, built by esbuild) does not try to resolve it; in Node it is imported as before.

## 0.1.0

In short:

- The first version: an Arduino Uno's or Nano's sketch built to its `.hex` in the browser or in Node.

In detail:

- **Arduino's AVR toolchain in WebAssembly (#5934):** avr-gcc 7.3.0 with Atmel's patches and binutils 2.26 (Arduino's
  `7.3.0-atmel3.6.1-arduino7`) built with Emscripten 7.0.1 from pinned sources (`build/build.sh`: cc1, cc1plus, as, ld,
  ar, objcopy as classic modules, their function-pointer casts emulated); Arduino's Linux sysroot for the ATmega328P; the
  Arduino AVR core 1.8.8, Wire and SPI precompiled by these tools (`build/precompile.mjs`). The driver (`src/`): the
  commands `avr-gcc -###` gives for the core's recipes, LTO left out (`src/flags.js`); a sketch's .ino files made one C++
  file with `#include <Arduino.h>`, the prototypes of the functions it defines and `#line` lines (`src/sketch.js`);
  `createAvrGcc({ read })` and `buildSketch({ files, main, board })`, each tool in a WebAssembly instance of its own on a
  file system in memory. The release checks every sketch of `build/oracle/` against Arduino's native toolchain with the same
  flags: the same `.hex`, byte for byte.
