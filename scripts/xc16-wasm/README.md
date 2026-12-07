# XC16 in WebAssembly (#5491, a feasibility study)

Microchip's XC16 v2.10 (GCC 4.5.1's pic30 back end and the pic30 binutils, from its GPL source) built for
WebAssembly with Emscripten: `cc1`, `as`, `ld` and `bin2hex`, driven by `silinx-xc16.mjs`, and a blinky for the
Explorer 16/32's PIC24FJ1024GB610 built on Silinx's own header, crt0 and linker script (no Microchip library).
Nothing here ships: the findings are on #5491. The sources and builds live outside the repository, in
`$XC16_WASM_DIR` (`~/xc16-wasm` by default); none of Microchip's files is committed.

## Building

1. `scripts/fetch-source.sh`: the source (its SHA-256 pinned), unpacked, the patches applied.
2. Native, the reference: `scripts/native-acme.sh`, `scripts/native-gcc.sh` (Homebrew's GMP).
3. WebAssembly (an emsdk's `emcc` on the PATH): `scripts/wasm-acme.sh`, `scripts/wasm-gmp.sh`, `scripts/wasm-gcc.sh`
   (`cc1` only: `make -C gcc cc1`, the generators built by the host's clang). The link flags reach only the link
   (`scripts/emcc-link`), so configure's tests are not misled. `cc1` needs zlib (Emscripten's port) and expat, a stub
   here (`stubs/expat`: every parser fails; XC16 reads XML only for its licence).
4. `scripts/install.sh`: `native|wasm/install/bin/` laid out as XC16's, `c30_device.info` beside `bin/`.
5. `node scripts/gen-runtime.mjs <silinx repo> <out>`: Silinx's header, linker script and crt0 for the GB610, from
   `packages/silinx-pic24`'s symbols (#5931).
6. `node scripts/silinx-xc16.mjs [--native] -O1 -o out blinky/blinky.c`: compile, assemble, link, hex.

## The patches (`patches/`, against `XC_GCC/gcc`, 06 against `acme`)

| Patch | Why |
|---|---|
| 01 `config.gcc` | a 64-bit `HOST_WIDE_INT` for pic30 (a 32-bit host, wasm32, has a 32-bit `long`) |
| 02 `host-darwin.c` | the PCH area aligned to arm64's 16 KB pages (a native arm64 macOS host only) |
| 03 `recog.h` | `insn_gen_fn` unprototyped, not variadic: the `gen_*` functions called through a variadic pointer crash on arm64 and WebAssembly |
| 04 `libcpp/configure` | libcpp's `HOST_WIDE_INT` 64 bits too, as 01 (constants were misread) |
| 05 `pic30.md`, `pic30.c`, `pic30-c.c`, `cci.c`, `pic30.h` | about 176 printf formats: `%ld` given a `HOST_WIDE_INT` made `%lld`, or the value cast to `int` where XC16's x86-64 build prints its low 32 bits |
| 06 `tc-pic30.c` | `.file`'s handler wrapped to take the `int` gas passes (a function pointer cast traps in WebAssembly) |
| 07 `pic30.c` | the free edition's levels (no licence manager): `-O3` as `-O2`, `-Os` without its size optimisation, as XC16's free licence does |

## Fidelity checks

`fid-job.sh` builds the test programs with XC16 v2.10 (a Docker image of the official toolchain), `fid-compare.sh`
compares `cc1`'s `.s`, `as`'s `.o` and `bin2hex`'s `.hex` with the official ones, `fid-link.sh` links with Microchip's
script and libraries (copied locally by `fetch-libs.sh`, never committed), `hexcmp.mjs` and `tracecmp.mjs` compare the
hex files and the emulator's traces (`run-emu.mjs`, `packages/silinx-pic24`).
