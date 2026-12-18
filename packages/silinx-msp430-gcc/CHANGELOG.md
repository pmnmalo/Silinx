# Changelog

What changed in each version of @silinx/msp430-gcc, TI's MSP430 toolchain in WebAssembly for Silinx. The newest version is
first. Its versions are its own (semver, 0.x until its API is stable), apart from Silinx's. What changed since the last
release is in [changes/](changes/).

## 0.2.1

In detail:

- **The package's repository on github.com (#8921):** package.json's `repository.url`, the README's links and
  build/SOURCES.md named a mirror's host in place of github.com, and npm's provenance check refuses a package whose
  repository is not the one its workflow ran in (E422, as @silinx/msp430-gcc's publishing was refused). They now name
  https://github.com/pmnmalo/Silinx. Test: package-repository (every package's repository as provenance expects it).

## 0.2.0

In detail:

- **A failed build leaves `process.exitCode` as it was (#7372):** in Node, Emscripten's runtime set `process.exitCode`
  to a tool's non-zero exit (cc1 on a C error, ld on an overflow), so a process whose build failed on purpose exited 1;
  the driver's `run` keeps it as it was around each tool's run.
- **An assembly source's lines for a debugger (#7071):** `compileSteps` gives `as` `-g` for a `.s` and a `.S` when
  `debug` is on (the default), so an assembly program's ELF has its DWARF line table; a C source's lines remain cc1's.

## 0.1.0

In short:

- The first version: a TI LaunchPad's C program (MSP430G2553, MSP430FR2433) built to its `.hex` in the browser or in Node.

In detail:

- **TI's MSP430 toolchain in WebAssembly (#6648):** msp430-elf-gcc 9.3.1.11 and binutils 2.34 (TI's MSP430-GCC-OPENSOURCE
  9.3.1.2 sources, TI's configuration) built with Emscripten 7.0.1 from pinned sources (`build/build.sh`: cc1, as, ld, ar,
  objcopy as classic modules, their function-pointer casts emulated); TI's Linux sysroot (newlib with nano formatted I/O,
  libgcc, the hardware multiplier's libraries, both multilibs) and its support files 1.212 for the MSP430G2553 and the
  MSP430FR2433. The driver (`src/`): the commands TI's driver gives for `-mmcu=<device> -Os [-g]` (`src/flags.js`: the
  CPU and the multiplier's library from devices.csv's row, `--gc-sections` unless `-g`), LTO left out;
  `createMsp430Gcc({ read })` and `build({ files, device, debug })`, each tool in a WebAssembly instance of its own on a
  file system in memory; C, `.S` and `.s` sources. The release checks every program of `build/oracle/` on both devices,
  with and without `-g`, against TI's native toolchain: the same `.hex`, byte for byte, and the same warnings.
