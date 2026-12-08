#!/usr/bin/env bash
# @silinx/xc16 (#7812, after the study of #5491): Microchip's XC16 v2.10 compiler for a PIC24 board's C program (the
# Explorer 16/32's PIC24FJ1024GB610), built inside Silinx in the browser and on the local server. The compiler (GCC 4.5.1's
# pic30 back end) and the binutils (the pic30 assembler, linker and bin2hex) are XC16's own, from Microchip's GPL source of
# XC16 v2.10, compiled here to WebAssembly with a pinned Emscripten and Silinx's patches (build/patches/: a 64-bit
# HOST_WIDE_INT on a 32-bit host and printf's formats for it, function pointers called as they are declared, the free
# edition's optimisation levels with no licence manager). The tools are cc1, as, ld, ar and bin2hex (xc16-gcc's driver is
# the package's JavaScript, src/). Its runtime is Silinx's own, no Microchip library: the device's header, linker script
# and crt0 generated from silinx-pic24's register map (build/gen-runtime.mjs), and gcc's freestanding headers. Run by
# .github/workflows/silinx-xc16.yml (it installs emsdk: not on a developer's machine, unless EMSDK points at an emsdk
# already activated).
#
#   packages/silinx-xc16/build/build.sh <work folder> <output folder>
#
# The output (the package's dist/): tools/<tool>.js and .wasm, xc16/bin/c30_device.info (the devices' database the tools
# read), sysroot/, LICENSES/, manifest.json, SHA256SUMS.
set -euo pipefail
# pinned: {"kind": "tag", "name": "emsdk (@silinx/xc16)", "repo": "emscripten-core/emsdk", "match": "^EMSDK_TAG=\"(?<tag>[0-9.]+)\" +EMSDK_COMMIT=\"(?<commit>[0-9a-f]{40})\"", "update": "the tag and its commit here, the workflow silinx-xc16 run on the pull request (its tests), then a release of the package"}
EMSDK_TAG="7.0.1" EMSDK_COMMIT="a7c808831a666cc903fedb906c171a718cd97341"
# (its commit's tarball, pinned by its SHA-256 too: no git clone, which a runner could not always reach)
EMSDK_SHA256="5c3ac494d7917be781f29b8f75f27bd725dc268a96df2654442511d9570fadc2"
# pinned: {"kind": "sha256", "name": "MPLAB XC16 v2.10's GPL source (@silinx/xc16)", "match": "^SOURCE_URL=\"(?<url>[^\"]+)\" +SOURCE_SHA256=\"(?<sha256>[0-9a-f]{64})\"", "update": "the URL and SHA-256 here, the patches rebased (build/patches/), the oracle's .hex files from the new XC16 (build/oracle.json), then a release of the package"}
SOURCE_URL="https://ww1.microchip.com/downloads/aemDocuments/documents/DEV/ProductDocuments/SoftwareTools/v2.10.src.zip" SOURCE_SHA256="faf4d0c0f5d1f9c9f24f0d7203c054300b6fbb142bb286f2af3e65970a20a9c1"
# pinned: {"kind": "tag", "name": "picolibc (@silinx/xc16's C library)", "repo": "picolibc/picolibc", "match": "^PICOLIBC_TAG=\"(?<tag>[0-9.]+)\"", "update": "the tag and its tarball's SHA-256 here, build/picolibc/ followed, the C library's oracle (build/oracle-libc.json) run again, then a release of the package"}
PICOLIBC_TAG="1.8.12" PICOLIBC_SHA256="64e8c412e1c40fa6eb1a72d2b5cdbcbfe6ceca4cbea454edbad54557ffc747fa"

[ $# -eq 2 ] || { echo "usage: $0 <work folder> <output folder>"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
mkdir -p "$1" "$2"
WORK="$(cd "$1" && pwd)" OUT="$(cd "$2" && pwd)"
export SOURCE_DATE_EPOCH=0 LC_ALL=C TZ=UTC
JOBS="$(nproc 2>/dev/null || sysctl -n hw.ncpu)"
sha() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
fetch() {   # fetch <url> <sha256>: the file in $WORK/src, checked
  local f="$WORK/src/$(basename "$1")"
  mkdir -p "$WORK/src"
  [ -f "$f" ] || curl -fsSL --retry 5 --retry-all-errors --retry-delay 10 -o "$f" "$1"
  [ "$(sha "$f" | cut -d' ' -f1)" = "$2" ] || { echo "$1: not its SHA-256 $2"; exit 1; }
  echo "$f"
}
# the build machine (these sources' config.guess predates arm64 macOS: BUILD_TRIPLE says it there)
guess() { if [ -n "${BUILD_TRIPLE:-}" ]; then echo "$BUILD_TRIPLE"; else "$1/config.guess"; fi; }

# ---- Emscripten
if [ -z "${EMSDK:-}" ]; then
  if [ ! -d "$WORK/emsdk" ]; then
    T="$(fetch "https://codeload.github.com/emscripten-core/emsdk/tar.gz/$EMSDK_COMMIT" "$EMSDK_SHA256")"
    tar -xzf "$T" -C "$WORK" && mv "$WORK/emsdk-$EMSDK_COMMIT" "$WORK/emsdk"
  fi
  (cd "$WORK/emsdk" && ./emsdk install "$EMSDK_TAG" >/dev/null && ./emsdk activate "$EMSDK_TAG" >/dev/null)
  EMSDK="$WORK/emsdk"
fi
# shellcheck disable=SC1091
source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1

# the host's C, for clang 21 and these old sources (C89 with implicit declarations; common symbols in several files)
W="-w -std=gnu89 -fcommon -Wno-error -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-pointer-types -Wno-incompatible-function-pointer-types -Wno-return-type -Wno-deprecated-non-prototype"
# XC16's own build's definitions (its src_build.sh): its version, the devices' database read whatever its version
MCHP="-DRESOURCE_MISMATCH_OK -DMCHP_VERSION=v2_10"
BUILD_CC="cc -w -std=gnu89 -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-return-type"
# (a program's file the JavaScript, its .wasm beside it)
export ac_cv_func_psignal=yes ac_cv_func_strsignal=yes ac_cv_exeext=.js
# a tool: a classic module (createTool(options), no ES module, so that a page loads it from its text under Silinx's CSP),
# its old function-pointer casts emulated (the linker's), its memory grown as it needs
export EMLINK="-sALLOW_MEMORY_GROWTH=1 -sMODULARIZE=1 -sEXPORT_NAME=createTool -sFORCE_FILESYSTEM=1 -sEXIT_RUNTIME=1 -sINVOKE_RUN=0 -sEXPORTED_RUNTIME_METHODS=FS,callMain -sENVIRONMENT=web,worker,node -sINITIAL_MEMORY=32MB -sSTACK_SIZE=8MB -sEMULATE_FUNCTION_POINTER_CASTS=1"
# the compiler the configure scripts get: emcc, EMLINK added when it links only (these 2000s configure scripts, those
# make runs too, fold LDFLAGS into their compiler's tests, which a module's link flags fail)
mkdir -p "$WORK"
printf '#!/bin/sh\nfor a in "$@"; do case "$a" in -c|-E|-M|-MM) exec emcc "$@";; esac; done\nexec emcc "$@" $EMLINK\n' > "$WORK/emcc-link"
chmod +x "$WORK/emcc-link"
log() { echo "== $*"; }
quiet() { local name="$1"; shift; "$@" > "$WORK/$name.log" 2>&1 || { tail -40 "$WORK/$name.log"; exit 1; }; }

# ---- XC16's source: the compiler (XC_GCC/gcc, its GMP), the binutils (acme), the devices' database (c30_resource); patched
log sources
S="$WORK/v2.10.src/src"
rm -rf "$WORK/v2.10.src"
(cd "$WORK" && unzip -q "$(fetch "$SOURCE_URL" "$SOURCE_SHA256")" 'v2.10.src/src/XC_GCC/gcc/*' 'v2.10.src/src/XC_GCC/gmp/*' 'v2.10.src/src/acme/*' 'v2.10.src/src/c30_resource/*')
for p in "$HERE"/patches/*.patch; do
  case "$p" in *-gas-*) d="$S/acme";; *) d="$S/XC_GCC/gcc";; esac
  (cd "$d" && patch -p0 -N -s < "$p") || { echo "$p: not applied"; exit 1; }
done
R="$S/c30_resource/src/c30"

# ---- binutils: as, ld, ar, bin2hex (pic30-elf, the ELF object format XC16 uses by default)
log binutils
rm -rf "$WORK/acme-build" && mkdir "$WORK/acme-build"
(cd "$WORK/acme-build" && export CC="$WORK/emcc-link" AR=emar RANLIB=emranlib CFLAGS="-O2 -g0 $W $MCHP -DPIC30ELF" CC_FOR_BUILD="$BUILD_CC" && \
  quiet acme-configure "$S/acme/configure" --build="$(guess "$S/acme")" --host=i686-pc-linux-gnu --target=pic30-elf \
  --disable-nls --disable-werror --disable-shared --enable-static && quiet acme-make make -j"$JOBS" MAKEINFO=true all-gas all-ld all-binutils)

# ---- GCC's host libraries (XC16's GMP; MPFR and MPC are in gcc's tree, built with it), then cc1
log gmp
H="$WORK/hostlibs"
rm -rf "$H" "$WORK/gmp-build" && mkdir "$WORK/gmp-build"
(cd "$WORK/gmp-build" && CFLAGS="-O2 $W" CC=emcc CC_FOR_BUILD="$BUILD_CC" quiet gmp emconfigure "$S/XC_GCC/gmp/configure" --host=none --build="$(guess "$S/XC_GCC/gmp")" \
  --prefix="$H" --disable-assembly --disable-shared --enable-static && quiet gmp-make emmake make -j"$JOBS" && quiet gmp-install emmake make install)
log gcc
# expat (cc1's code-coverage tool's XML only): a stub, every parser failing; zlib, Emscripten's
mkdir -p "$WORK/expat/include" "$WORK/expat/lib"
cp "$HERE/expat/expat.h" "$WORK/expat/include/"
echo 'int silinx_expat_stub;' > "$WORK/expat/stub.c" && emcc -c "$WORK/expat/stub.c" -o "$WORK/expat/stub.o" && emar rcs "$WORK/expat/lib/libexpat.a" "$WORK/expat/stub.o"
DEFS="$MCHP -DLONG_MODIFIER -D_BUILD_C30_ -D_BUILD_MCHP_ -D__gmp_const=const -I $R -I $WORK/expat/include"
rm -rf "$WORK/gcc-build" && mkdir "$WORK/gcc-build"
(cd "$WORK/gcc-build" && export CC="$WORK/emcc-link" CXX=em++ AR=emar RANLIB=emranlib CFLAGS="-O2 -g0 -sUSE_ZLIB=1 $W $DEFS" CC_FOR_BUILD="$BUILD_CC" CFLAGS_FOR_BUILD="-O2 $W $DEFS" \
  EMLINK="$EMLINK -sUSE_ZLIB=1 -L$WORK/expat/lib" && \
  quiet gcc-configure "$S/XC_GCC/gcc/configure" --build="$(guess "$S/XC_GCC/gcc")" --host=i686-pc-linux-gnu --target=pic30-elf --with-gmp="$H" \
  --enable-languages=c --disable-nls --disable-lto --with-dwarf2 --disable-threads --disable-libmudflap --disable-libssp \
  --disable-libgomp --disable-libffi --without-headers --with-gnu-as --with-gnu-ld --without-ppl --without-cloog --disable-bootstrap && \
  { make -k -j"$JOBS" MAKEINFO=true all-gcc > "$WORK/gcc-all.log" 2>&1 || true; } && \
  cd gcc && quiet gcc-make make -j"$JOBS" MAKEINFO=true cc1 CC_FOR_BUILD="$BUILD_CC" CFLAGS_FOR_BUILD="-O2 $W $DEFS")
# (all-gcc as far as it goes: it stops at the specs, which run the WebAssembly xgcc; then cc1, its generators the build
# machine's)

# ---- the output
log output
rm -rf "${OUT:?}"/*
mkdir -p "$OUT/tools" "$OUT/xc16/bin" "$OUT/sysroot/include" "$OUT/sysroot/silinx/lib" "$OUT/LICENSES"
for t in acme-build/gas/as-new.js:as acme-build/ld/ld-new.js:ld acme-build/binutils/ar.js:ar acme-build/binutils/bin2hex.js:bin2hex gcc-build/gcc/cc1:cc1; do
  # (the binutils' programs named with configure's .js, gcc's cc1 with none: its JavaScript, cc1.wasm beside it)
  f="$WORK/${t%%:*}"
  cp "$f" "$OUT/tools/${t##*:}.js"; cp "${f%.js}.wasm" "$OUT/tools/${t##*:}.wasm"
done
# the devices' database (cc1's -mresource, the binutils' -mdfp=<folder>: <folder>/bin/c30_device.info), trimmed to the
# package's devices (#7811: 19.6 KB of the archive's 12.9 MB, which the tools read on every run)
node "$HERE/devices.mjs" "$R/c30_device.info" "$OUT/xc16/bin/c30_device.info"
# gcc's freestanding headers (no C library: <stdint.h> is gcc's own, its types the pic30 back end's)
G="$S/XC_GCC/gcc/gcc/ginclude"
cp "$G"/{float.h,iso646.h,stdarg.h,stdbool.h,stddef.h,stdfix.h,varargs.h,stdint-gcc.h} "$OUT/sysroot/include/"
cp "$S/XC_GCC/gcc/gcc/glimits.h" "$OUT/sysroot/include/limits.h"
printf '/* @silinx/xc16: <stdint.h>, gcc'"'"'s own (no C library behind it) */\n#include "stdint-gcc.h"\n' > "$OUT/sysroot/include/stdint.h"
# Silinx's runtime: the device's header (and <xc.h>), its linker script, crt0 (assembled by the package's own as)
node "$HERE/gen-runtime.mjs" "$ROOT" "$OUT/sysroot/silinx"
node "$HERE/assemble.mjs" "$OUT"
# Silinx's libpic30 (#5938): <libpic30.h>'s delays, XC16's names and timing (build/libpic30/), sysroot/silinx/lib/libpic30.a
node "$HERE/libpic30.mjs" "$OUT"
# #pragma config's data (#5938): Silinx's table of the configuration words (build/config.mjs), as cc1 reads it
node "$HERE/config.mjs" "$OUT"
# the runtime's helpers (32-bit division, 64-bit integers, floats): GCC's libgcc2.c and fp-bit.c built by the package's
# own cc1, as and ar, with Silinx's configuration (build/libgcc/), into sysroot/silinx/lib/libgcc.a (#7810)
node "$HERE/libgcc.mjs" "$OUT" "$S/XC_GCC/gcc"
# picolibc (#7816), its release's source: libc.a and libm.a, its headers (sysroot/picolibc/include/)
PL="$WORK/picolibc-$PICOLIBC_TAG"
rm -rf "$PL"
(cd "$WORK" && tar -xJf "$(fetch "https://github.com/picolibc/picolibc/releases/download/$PICOLIBC_TAG/picolibc-$PICOLIBC_TAG.tar.xz" "$PICOLIBC_SHA256")")
node "$HERE/picolibc.mjs" "$OUT" "$PL"

# the licences
cp "$S/XC_GCC/gcc/COPYING3" "$OUT/LICENSES/GPL-3.0-gcc.txt"
cp "$S/acme/COPYING" "$OUT/LICENSES/GPL-2.0-binutils.txt"
cp "$S/XC_GCC/gcc/COPYING.RUNTIME" "$OUT/LICENSES/GCC-runtime-library-exception.txt"
cp "$PL/COPYING.picolibc" "$OUT/LICENSES/picolibc.txt"
cp "$ROOT/packages/silinx-pic24/LICENSE" "$OUT/LICENSES/MIT-silinx-runtime.txt"
cp "$HERE/SOURCES.md" "$OUT/LICENSES/SOURCES.md"

# its files' list and checksums (the package reads the manifest; the release checks the sums)
(cd "$OUT" && find . -type f ! -name manifest.json ! -name SHA256SUMS | sed 's|^\./||' | LC_ALL=C sort > "$WORK/files.txt")
node -e 'const fs=require("fs");const f=fs.readFileSync(process.argv[1],"utf8").trim().split("\n");fs.writeFileSync(process.argv[2],JSON.stringify({files:f},null,1)+"\n")' "$WORK/files.txt" "$OUT/manifest.json"
(cd "$OUT" && while IFS= read -r f; do sha "$f"; done < "$WORK/files.txt" > SHA256SUMS)
du -sh "$OUT"/* | sed "s|$OUT/||"
