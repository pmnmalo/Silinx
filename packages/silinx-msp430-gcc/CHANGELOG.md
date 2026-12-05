# Changelog

What changed in each version of @silinx/msp430-gcc, TI's MSP430 toolchain in WebAssembly for Silinx. The newest version is
first. Its versions are its own (semver, 0.x until its API is stable), apart from Silinx's. What changed since the last
release is in [changes/](changes/).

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
