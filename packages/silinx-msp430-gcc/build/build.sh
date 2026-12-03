#!/usr/bin/env bash
# @silinx/msp430-gcc (#6648, phase 2): TI's MSP430 toolchain for a LaunchPad's C program (the MSP-EXP430G2ET's MSP430G2553,
# the MSP-EXP430FR2433's MSP430FR2433), built inside Silinx in the browser and on the local server. The compiler and the
# binutils are TI's own (MSP430-GCC-OPENSOURCE 9.3.1.2: GCC 9.3.1.11 and binutils 2.34 with TI's (Mitto Systems') changes,
# its source-full tarball), compiled here to WebAssembly with a pinned Emscripten, configured as TI's README-build.sh
# configures them: cc1, as, ld, ar, objcopy (the gcc driver is the package's JavaScript, src/, since gcc's uses vfork). Its
# sysroot (newlib, libgcc, the hardware multiplier's libraries, crt0) is TI's Linux toolchain's, and the devices' headers,
# linker scripts and devices.csv are TI's support files, so that a program built here is the .hex TI's msp430-elf-gcc builds
# with the same flags (no LTO: WebAssembly has no linker plugin). Run by .github/workflows/silinx-msp430-gcc.yml (it installs
# emsdk: not on a developer's machine, unless EMSDK points at an emsdk already activated).
#
#   packages/silinx-msp430-gcc/build/build.sh <work folder> <output folder>
#
# The output (the package's dist/): tools/<tool>.js and .wasm, sysroot/, LICENSES/, manifest.json, SHA256SUMS. The work
# folder keeps toolchain/ (TI's Linux toolchain) and support/ (TI's support files) for the oracle (build/oracle.mjs).
set -euo pipefail
# pinned: {"kind": "tag", "name": "emsdk (@silinx/msp430-gcc)", "repo": "emscripten-core/emsdk", "match": "^EMSDK_TAG=\"(?<tag>[0-9.]+)\" +EMSDK_COMMIT=\"(?<commit>[0-9a-f]{40})\"", "update": "the tag and its commit here, the workflow silinx-msp430-gcc run on the pull request (its oracle), then a release of the package"}
EMSDK_TAG="7.0.1" EMSDK_COMMIT="a7c808831a666cc903fedb906c171a718cd97341"
# (its commit's tarball, pinned by its SHA-256 too: no git clone, which a runner could not always reach)
EMSDK_SHA256="5c3ac494d7917be781f29b8f75f27bd725dc268a96df2654442511d9570fadc2"
# pinned: {"kind": "sha256", "name": "TI's MSP430-GCC 9.3.1.11 sources (@silinx/msp430-gcc: GCC, binutils)", "match": "^SOURCE_URL=\"(?<url>[^\"]+)\" +SOURCE_SHA256=\"(?<sha256>[0-9a-f]{64})\"", "update": "TI's toolchain moves as one: its sources, its patches, its Linux toolchain and its support files together"}
SOURCE_URL="https://dr-download.ti.com/software-development/ide-configuration-compiler-or-debugger/MD-LlCjWuAbzH/9.3.1.2/msp430-gcc-9.3.1.11-source-full.tar.bz2" SOURCE_SHA256="095197fcd4a81d0df1ea03d62c3c3030f6024ca96df65d828c043bddde634fdd"
# pinned: {"kind": "sha256", "name": "TI's MSP430-GCC 9.3.1.11 patches (@silinx/msp430-gcc: SOURCES.md's)", "match": "^PATCHES_URL=\"(?<url>[^\"]+)\" +PATCHES_SHA256=\"(?<sha256>[0-9a-f]{64})\""}
PATCHES_URL="https://dr-download.ti.com/software-development/ide-configuration-compiler-or-debugger/MD-LlCjWuAbzH/9.3.1.2/msp430-gcc-9.3.1.11-source-patches.tar.bz2" PATCHES_SHA256="ec6472b034e11e8cfdeb3934b218e5bafbb7a03f3afc0e76536bd9c42653525b"
# pinned: {"kind": "sha256", "name": "TI's MSP430-GCC 9.3.1.11 for Linux (@silinx/msp430-gcc's sysroot, the oracle's compiler)", "match": "^TOOLCHAIN_URL=\"(?<url>[^\"]+)\" +TOOLCHAIN_SHA256=\"(?<sha256>[0-9a-f]{64})\""}
TOOLCHAIN_URL="https://dr-download.ti.com/software-development/ide-configuration-compiler-or-debugger/MD-LlCjWuAbzH/9.3.1.2/msp430-gcc-9.3.1.11_linux64.tar.bz2" TOOLCHAIN_SHA256="b60851b61565e3ddd2193298a3fac5120c2402597174106cc5f8482b9e9986e6"
# pinned: {"kind": "sha256", "name": "TI's MSP430-GCC support files 1.212 (@silinx/msp430-gcc: headers, linker scripts)", "match": "^SUPPORT_URL=\"(?<url>[^\"]+)\" +SUPPORT_SHA256=\"(?<sha256>[0-9a-f]{64})\""}
SUPPORT_URL="https://dr-download.ti.com/software-development/ide-configuration-compiler-or-debugger/MD-LlCjWuAbzH/9.3.1.2/msp430-gcc-support-files-1.212.zip" SUPPORT_SHA256="3b1a39f10a344dfefb767e60ac35becef4c065013be86993195b138a5fb0b8d6"
# (the host's libraries GCC needs, compiled to WebAssembly with it: @silinx/avr-gcc's, which build with this Emscripten and
# are GCC 9's minimum or later; they are the compiler's arithmetic, not its output)
GMP_URL="https://ftp.gnu.org/gnu/gmp/gmp-5.0.2.tar.bz2" GMP_SHA256="dbc2db76fdd4e99f85d5e35aa378ed62c283e0d586b91bd8703aff75a7804c28"
MPFR_URL="https://ftp.gnu.org/gnu/mpfr/mpfr-3.1.0.tar.bz2" MPFR_SHA256="74a7bbbad168dd1cc414f1c9210b8fc16ccfc8e422d34b3371a8978e31eab680"
MPC_URL="https://ftp.gnu.org/gnu/mpc/mpc-1.0.3.tar.gz" MPC_SHA256="617decc6ea09889fb08ede330917a00b16809b8db88c29c31bfbb49cbf88ecc3"
# the devices the package builds for (their headers and linker scripts from the support files)
DEVICES="msp430g2553 msp430fr2433"

[ $# -eq 2 ] || { echo "usage: $0 <work folder> <output folder>"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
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

# the host's C, for clang 21 and these old sources; libiberty's psignal is Emscripten's own (as @silinx/avr-gcc's build)
W="-w -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-function-pointer-types"
export CFLAGS="-O2 -g0 $W" CXXFLAGS="-O2 -g0 -std=gnu++98 $W" ac_cv_func_psignal=yes ac_cv_func_strsignal=yes
BUILD_CC="cc -w -Wno-implicit-function-declaration -Wno-implicit-int"
export CFLAGS_FOR_BUILD="-O2 -w" CXXFLAGS_FOR_BUILD="-O2 -w -std=gnu++98"
# a tool: a classic module (createTool(options), no ES module, so that a page loads it from its text under Silinx's CSP),
# its old function-pointer casts emulated, its memory grown as it needs
LINK="-sALLOW_MEMORY_GROWTH=1 -sMODULARIZE=1 -sEXPORT_NAME=createTool -sFORCE_FILESYSTEM=1 -sEXIT_RUNTIME=1 -sINVOKE_RUN=0 -sEXPORTED_RUNTIME_METHODS=FS,callMain -sENVIRONMENT=web,worker,node -sINITIAL_MEMORY=32MB -sSTACK_SIZE=8MB -sEMULATE_FUNCTION_POINTER_CASTS=1"
log() { echo "== $*"; }
quiet() { local name="$1"; shift; "$@" > "$WORK/$name.log" 2>&1 || { tail -40 "$WORK/$name.log"; exit 1; }; }

# ---- TI's sources (GCC and binutils; its newlib and GDB are not built: the sysroot is TI's Linux toolchain's)
log sources
S="msp430-gcc-9.3.1.11-source-full"
rm -rf "$WORK/$S"
tar -xjf "$(fetch "$SOURCE_URL" "$SOURCE_SHA256")" -C "$WORK" "$S/binutils" "$S/gcc"
fetch "$PATCHES_URL" "$PATCHES_SHA256" > /dev/null

# ---- binutils: as, ld, ar, objcopy (TI's configuration: --disable-sim, --disable-gdb, --disable-werror)
log binutils
rm -rf "$WORK/binutils-build" && mkdir "$WORK/binutils-build"
(cd "$WORK/binutils-build" && CC_FOR_BUILD="$BUILD_CC" quiet binutils-configure emconfigure "../$S/binutils/configure" --build="$("../$S/binutils/config.guess")" --host=i686-pc-linux-gnu --target=msp430-elf \
  --enable-languages=c,c++ --disable-nls --enable-initfini-array --disable-sim --disable-gdb --disable-werror --disable-doc --disable-gprof --disable-libdecnumber --disable-readline --disable-plugins --disable-shared --enable-static)
(cd "$WORK/binutils-build" && quiet binutils-make emmake make -j"$JOBS" all-gas all-ld all-binutils LDFLAGS="$LINK")

# ---- GCC's host libraries, then cc1
log gmp mpfr mpc
H="$WORK/hostlibs"
rm -rf "$H" "$WORK"/gmp-* "$WORK"/mpfr-* "$WORK"/mpc-*
tar -xjf "$(fetch "$GMP_URL" "$GMP_SHA256")" -C "$WORK"; tar -xjf "$(fetch "$MPFR_URL" "$MPFR_SHA256")" -C "$WORK"; tar -xzf "$(fetch "$MPC_URL" "$MPC_SHA256")" -C "$WORK"
(cd "$WORK/gmp-5.0.2" && quiet gmp emconfigure ./configure --host=none --build="$(./config.guess)" --prefix="$H" --disable-shared --enable-static CC=emcc CC_FOR_BUILD="$BUILD_CC" ABI=long && quiet gmp-make emmake make -j"$JOBS" && quiet gmp-install emmake make install)
(cd "$WORK/mpfr-3.1.0" && quiet mpfr emconfigure ./configure --host=i686-pc-linux-gnu --build="$(./config.guess)" --prefix="$H" --with-gmp="$H" --disable-shared --enable-static && quiet mpfr-make emmake make -j"$JOBS" && quiet mpfr-install emmake make install)
(cd "$WORK/mpc-1.0.3" && quiet mpc emconfigure ./configure --host=i686-pc-linux-gnu --build="$(./config.guess)" --prefix="$H" --with-gmp="$H" --with-mpfr="$H" --disable-shared --enable-static && quiet mpc-make emmake make -j"$JOBS" && quiet mpc-install emmake make install)
# TI's Linux toolchain (its sysroot below, the oracle's compiler): its msp430-elf-as and -ld are the ones GCC's configure tests
# the target's assembler and linker with (their features decide what cc1 writes); MSP430_BIN, another build of them
TC="$WORK/toolchain"
rm -rf "$TC" && mkdir -p "$TC" && tar -xjf "$(fetch "$TOOLCHAIN_URL" "$TOOLCHAIN_SHA256")" -C "$TC" --strip-components=1
MSP430_BIN="${MSP430_BIN:-$TC/bin}"
"$MSP430_BIN/msp430-elf-as" --version > /dev/null || { echo "$MSP430_BIN/msp430-elf-as does not run here: set MSP430_BIN to a native build of TI's 9.3.1.11 toolchain"; exit 1; }
log gcc
rm -rf "$WORK/gcc-build" && mkdir "$WORK/gcc-build"
# (TI's configuration (README-build.sh: newlib in its tree, --enable-initfini-array, --enable-target-optspace,
# --enable-newlib-nano-formatted-io), C only, but LTO and plugins: no linker plugin in WebAssembly)
(cd "$WORK/gcc-build" && CC_FOR_BUILD="$BUILD_CC" CXX_FOR_BUILD="c++ -w -std=gnu++98" quiet gcc-configure emconfigure "../$S/gcc/configure" --build="$("../$S/gcc/config.guess")" --host=i686-pc-linux-gnu --target=msp430-elf \
  --with-gmp="$H" --with-mpfr="$H" --with-mpc="$H" --with-gnu-as --with-gnu-ld --with-as="$MSP430_BIN/msp430-elf-as" --with-ld="$MSP430_BIN/msp430-elf-ld" --with-newlib \
  --enable-languages=c --disable-nls --enable-initfini-array --enable-target-optspace --enable-newlib-nano-formatted-io \
  --disable-shared --disable-doc --disable-lto --disable-plugin --without-isl --disable-bootstrap)
# (the build machine's libraries GCC's generators link, then all-gcc as far as it goes, then the compiler)
(cd "$WORK/gcc-build" && quiet gcc-build-libs make -j"$JOBS" all-build-libiberty all-build-libcpp all-build-fixincludes)
(cd "$WORK/gcc-build" && { emmake make -k -j"$JOBS" all-gcc LDFLAGS="$LINK" > "$WORK/gcc-all.log" 2>&1 || true; })
(cd "$WORK/gcc-build/gcc" && quiet gcc-make emmake make -j"$JOBS" cc1 LDFLAGS="$LINK")

# ---- the output
log output
rm -rf "$OUT"/*
mkdir -p "$OUT/tools" "$OUT/LICENSES"
for t in gas/as-new:as ld/ld-new:ld binutils/ar:ar binutils/objcopy:objcopy; do
  cp "$WORK/binutils-build/${t%%:*}" "$OUT/tools/${t##*:}.js"; cp "$WORK/binutils-build/${t%%:*}.wasm" "$OUT/tools/${t##*:}.wasm"
done
cp "$WORK/gcc-build/gcc/cc1" "$OUT/tools/cc1.js"; cp "$WORK/gcc-build/gcc/cc1.wasm" "$OUT/tools/cc1.wasm"

# the sysroot: TI's Linux toolchain's C library and libgcc, both multilibs (430: the MSP430 CPU's; the default: the MSP430X's
# small model), without exceptions (C)
R="$OUT/sysroot"
G="$TC/lib/gcc/msp430-elf/9.3.1"
mkdir -p "$R/gcc/lib/430" "$R/msp430-elf/lib/430" "$R/ti"
cp -R "$G/include" "$R/gcc/include"
cp -R "$G/include-fixed" "$R/gcc/include-fixed"
for m in . 430; do
  cp "$G/$m"/{libgcc.a,crtbegin_no_eh.o,crtend_no_eh.o,libmul_none.a,libmul_16.a,libmul_32.a,libmul_f5.a} "$R/gcc/lib/$m/"
  cp "$TC/msp430-elf/lib/$m"/{crt0.o,libc.a,libm.a,libcrt.a,libnosys.a} "$R/msp430-elf/lib/$m/"
done
(cd "$TC/msp430-elf" && find include -path include/c++ -prune -o -type f -print | while IFS= read -r f; do mkdir -p "$R/msp430-elf/$(dirname "$f")"; cp "$f" "$R/msp430-elf/$f"; done)
# TI's support files: the devices' list, msp430.h and its helpers, each device's header and linker scripts
rm -rf "$WORK/support" && mkdir "$WORK/support"
(cd "$WORK/support" && unzip -q "$(fetch "$SUPPORT_URL" "$SUPPORT_SHA256")")
I="$WORK/support/msp430-gcc-support-files/include"
cp "$I"/{devices.csv,msp430.h,in430.h,iomacros.h} "$R/ti/"
for d in $DEVICES; do cp "$I/$d.h" "$I/$d.ld" "$I/${d}_symbols.ld" "$R/ti/"; done

# the licences
cp "$WORK/$S/gcc/COPYING3" "$OUT/LICENSES/GPL-3.0-gcc-binutils.txt"
cp "$WORK/$S/gcc/COPYING.RUNTIME" "$OUT/LICENSES/GCC-runtime-library-exception.txt"
tar -xjf "$WORK/src/$(basename "$SOURCE_URL")" -C "$WORK" "$S/newlib/COPYING.NEWLIB" "$S/newlib/COPYING.LIBGLOSS"
cp "$WORK/$S/newlib/COPYING.NEWLIB" "$OUT/LICENSES/newlib.txt"
cp "$WORK/$S/newlib/COPYING.LIBGLOSS" "$OUT/LICENSES/libgloss.txt"
# (TI's support files: the BSD-3-Clause licence each device's header and linker script carries, the G2553's linker script's)
sed -n '/Copyright/,/SUCH DAMAGE/p' "$I/msp430g2553.ld" | sed -E 's#^/\* ?##; s# *\*/$##; s/ +$//' > "$OUT/LICENSES/TI-support-files-BSD-3-Clause.txt"
grep -q 'Redistribution and use' "$OUT/LICENSES/TI-support-files-BSD-3-Clause.txt" || { echo "TI's licence not found in msp430g2553.ld"; exit 1; }
cp "$HERE/SOURCES.md" "$OUT/LICENSES/SOURCES.md"

# its files' list and checksums (the package reads the manifest; the release checks the sums)
(cd "$OUT" && find . -type f ! -name manifest.json ! -name SHA256SUMS | sed 's|^\./||' | LC_ALL=C sort > "$WORK/files.txt")
node -e 'const fs=require("fs");const f=fs.readFileSync(process.argv[1],"utf8").trim().split("\n");fs.writeFileSync(process.argv[2],JSON.stringify({files:f},null,1)+"\n")' "$WORK/files.txt" "$OUT/manifest.json"
(cd "$OUT" && while IFS= read -r f; do sha "$f"; done < "$WORK/files.txt" > SHA256SUMS)
du -sh "$OUT"/* | sed "s|$OUT/||"
