#!/usr/bin/env bash
# @silinx/mips-gcc (#11103): GCC 16.2.0's cc1 and binutils 2.45's as, ld, ar and objcopy, for a bare MIPS (mipsel-elf, as
# native.sh's), compiled to WebAssembly with a pinned Emscripten, from the sources as they are (no patch). The gcc driver is
# the package's JavaScript (src/): gcc's starts processes, which a page has not. It installs emsdk in the work folder: not on
# a developer's machine, unless EMSDK points at an emsdk already activated.
#
#   packages/silinx-mips-gcc/build/tools.sh <work folder>           -> <work folder>/tools (needs <work folder>/native)
set -euo pipefail
[ $# -eq 1 ] || { echo "usage: $0 <work folder>"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(cd "$1" && pwd)"
# shellcheck source=sources.sh
source "$HERE/sources.sh"
P="$WORK/native" OUT="$WORK/tools" B="$WORK/tools-build"
"$P/bin/mipsel-elf-as" --version > /dev/null || { echo "no native mipsel-elf-as in $P: native.sh first"; exit 1; }
rm -rf "$OUT" "$B" && mkdir -p "$OUT/licences" "$B/binutils" "$B/gcc"

# ---- Emscripten
if [ -z "${EMSDK:-}" ]; then
  log emsdk
  rm -rf "$WORK/emsdk"
  unpack "https://codeload.github.com/emscripten-core/emsdk/tar.gz/$EMSDK_COMMIT" "$EMSDK_SHA256" "$WORK"
  mv "$WORK/emsdk-$EMSDK_COMMIT" "$WORK/emsdk"
  (cd "$WORK/emsdk" && quiet emsdk-install ./emsdk install "$EMSDK_TAG" && quiet emsdk-activate ./emsdk activate "$EMSDK_TAG")
  EMSDK="$WORK/emsdk"
fi
# shellcheck disable=SC1091
source "$EMSDK/emsdk_env.sh" >/dev/null 2>&1

# (libiberty's psignal and strsignal are Emscripten's own, as in @silinx/msp430-gcc's build)
export CFLAGS="-O2 -g0 -w" CXXFLAGS="-O2 -g0 -w" CFLAGS_FOR_BUILD="-O2 -w" CXXFLAGS_FOR_BUILD="-O2 -w" ac_cv_func_psignal=yes ac_cv_func_strsignal=yes
# a tool: a classic module (createTool(options), no ES module, so that a page loads it from its text under Silinx's CSP), a
# function pointer called with another type's arguments as on other machines, its memory grown as it needs
LINK="-sALLOW_MEMORY_GROWTH=1 -sMODULARIZE=1 -sEXPORT_NAME=createTool -sFORCE_FILESYSTEM=1 -sEXIT_RUNTIME=1 -sINVOKE_RUN=0 -sEXPORTED_RUNTIME_METHODS=FS,callMain -sENVIRONMENT=web,worker,node -sINITIAL_MEMORY=64MB -sSTACK_SIZE=8MB -sEMULATE_FUNCTION_POINTER_CASTS=1"
HOST="i686-pc-linux-gnu"   # (a 32-bit Linux: what Emscripten's libc is nearest to, of the hosts these sources know)

log "binutils"
unpack "$BINUTILS_URL" "$BINUTILS_SHA256" "$B"
S="$B/binutils-2.45"
(cd "$B/binutils" && CC_FOR_BUILD=cc quiet binutils-configure emconfigure "$S/configure" --build="$("$S/config.guess")" --host="$HOST" --target=mipsel-elf \
  --disable-nls --disable-sim --disable-gdb --disable-gprof --disable-gprofng --disable-libctf --disable-plugins --disable-werror --disable-shared --enable-static --enable-deterministic-archives --without-zstd)
(cd "$B/binutils" && quiet binutils emmake make -j"$JOBS" MAKEINFO=true LDFLAGS="$LINK" all-gas all-ld all-binutils)
for t in gas/as-new:as ld/ld-new:ld binutils/ar:ar binutils/objcopy:objcopy; do
  cp "$B/binutils/${t%%:*}" "$OUT/${t##*:}.js"; cp "$B/binutils/${t%%:*}.wasm" "$OUT/${t##*:}.wasm"
done

log "gmp, mpfr, mpc"
H="$B/hostlibs"
unpack "$GMP_URL" "$GMP_SHA256" "$B"; unpack "$MPFR_URL" "$MPFR_SHA256" "$B"; unpack "$MPC_URL" "$MPC_SHA256" "$B"
BUILD="$("$S/config.guess")"
(cd "$B/gmp-6.3.0" && quiet gmp-configure emconfigure ./configure --host=none --build="$BUILD" --prefix="$H" --disable-assembly --disable-shared --enable-static CC=emcc CC_FOR_BUILD=cc && quiet gmp emmake make -j"$JOBS" MAKEINFO=true && quiet gmp-install emmake make MAKEINFO=true install)
(cd "$B/mpfr-4.2.2" && quiet mpfr-configure emconfigure ./configure --host="$HOST" --build="$BUILD" --prefix="$H" --with-gmp="$H" --disable-shared --enable-static && quiet mpfr emmake make -j"$JOBS" MAKEINFO=true && quiet mpfr-install emmake make MAKEINFO=true install)
(cd "$B/mpc-1.4.1" && quiet mpc-configure emconfigure ./configure --host="$HOST" --build="$BUILD" --prefix="$H" --with-gmp="$H" --with-mpfr="$H" --disable-shared --enable-static && quiet mpc emmake make -j"$JOBS" MAKEINFO=true && quiet mpc-install emmake make MAKEINFO=true install)

log "gcc"
# (GCC's configure tests the target's assembler with its objdump, readelf and nm too, of which it asks no option: without them
# cc1 is another, which writes the lines' table itself where the native one has the assembler do it)
export PATH="$PATH:$P/bin" gcc_cv_objdump="$P/bin/mipsel-elf-objdump" gcc_cv_readelf="$P/bin/mipsel-elf-readelf" gcc_cv_nm="$P/bin/mipsel-elf-nm"
unpack "$GCC_URL" "$GCC_SHA256" "$B"
G="$B/gcc-16.2.0"
# shellcheck disable=SC2046
(cd "$B/gcc" && CC_FOR_BUILD=cc CXX_FOR_BUILD=c++ quiet gcc-configure emconfigure "$G/configure" --build="$BUILD" --host="$HOST" --target=mipsel-elf \
  --with-gmp="$H" --with-mpfr="$H" --with-mpc="$H" --with-as="$P/bin/mipsel-elf-as" --with-ld="$P/bin/mipsel-elf-ld" $(cat "$HERE/gcc-options.txt"))
# (the libraries of the generators, which run on the build machine; then all-gcc as far as it goes, its other programs being
# of no use here; then the compiler, whose failure is one)
(cd "$B/gcc" && quiet gcc-build-libs make -j"$JOBS" all-build-libiberty all-build-libcpp all-build-fixincludes)
(cd "$B/gcc" && { emmake make -k -j"$JOBS" MAKEINFO=true LDFLAGS="$LINK" all-gcc > "$WORK/gcc-all.log" 2>&1 || true; })
[ -f "$B/gcc/gcc/Makefile" ] || { tail -60 "$WORK/gcc-all.log"; exit 1; }
(cd "$B/gcc/gcc" && quiet gcc emmake make -j"$JOBS" MAKEINFO=true LDFLAGS="$LINK" cc1)
echo "what cc1 was told of the assembler and the linker:"; grep -E '^#define (HAVE_(AS|LD|GAS|COMDAT|GNU)|GCC_AS)' "$B/gcc/gcc/auto-host.h" | cut -c9- | tr '\n' ';'; echo
grep -qE '^#define HAVE_AS_DWARF2_DEBUG_LINE 1' "$B/gcc/gcc/auto-host.h" || { echo "cc1's assembler has no .loc: its objdump was not found"; exit 1; }
cp "$B/gcc/gcc/cc1" "$OUT/cc1.js"; cp "$B/gcc/gcc/cc1.wasm" "$OUT/cc1.wasm"

cp "$G/COPYING3" "$OUT/licences/GPL-3.0-gcc-binutils.txt"
cp "$G/COPYING.RUNTIME" "$OUT/licences/GCC-runtime-library-exception.txt"
cp "$B/gmp-6.3.0/COPYING.LESSERv3" "$OUT/licences/LGPL-3.0-gmp-mpfr-mpc.txt"   # (the three libraries' in cc1: one licence)
rm -rf "$B"
touch "$OUT/.done"
log "tools: $(du -sh "$OUT" | cut -f1)"
