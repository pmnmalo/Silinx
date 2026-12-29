#!/usr/bin/env bash
# @silinx/mips-gcc (#11103): the same GCC 16.2.0 and binutils 2.45 built for the machine that builds the package, for a bare
# MIPS (mipsel-elf, MIPS32 release 2, no floating-point unit): GCC's configure tests the target's assembler and linker with
# them, libgcc and picolibc are compiled by them, and they are the oracle the WebAssembly tools are compared with. Not in the
# package but for libgcc and GCC's own headers.
#
#   packages/silinx-mips-gcc/build/native.sh <work folder>          -> <work folder>/native (its prefix)
set -euo pipefail
[ $# -eq 1 ] || { echo "usage: $0 <work folder>"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$1"; WORK="$(cd "$1" && pwd)"
# shellcheck source=sources.sh
source "$HERE/sources.sh"
P="$WORK/native" B="$WORK/native-build"
rm -rf "$P" "$B" && mkdir -p "$B/binutils" "$B/gcc"

log "native binutils"
unpack "$BINUTILS_URL" "$BINUTILS_SHA256" "$B"
(cd "$B/binutils" && quiet native-binutils-configure "../binutils-2.45/configure" --target=mipsel-elf --prefix="$P" \
  --disable-nls --disable-sim --disable-gdb --disable-gprof --disable-gprofng --disable-libctf --disable-plugins --disable-werror --enable-deterministic-archives --without-zstd)
(cd "$B/binutils" && quiet native-binutils make -j"$JOBS" MAKEINFO=true && quiet native-binutils-install make install MAKEINFO=true)

log "native gcc"
unpack "$GCC_URL" "$GCC_SHA256" "$B"
S="$B/gcc-16.2.0"
for l in "gmp $GMP_URL $GMP_SHA256" "mpfr $MPFR_URL $MPFR_SHA256" "mpc $MPC_URL $MPC_SHA256"; do   # (built with it, in its tree)
  read -r name url sum <<< "$l"
  unpack "$url" "$sum" "$B"
  ln -s "../$(basename "$url" .tar.xz)" "$S/$name"
done
export PATH="$P/bin:$PATH"
# shellcheck disable=SC2046
(cd "$B/gcc" && quiet native-gcc-configure "../gcc-16.2.0/configure" --target=mipsel-elf --prefix="$P" $(cat "$HERE/gcc-options.txt"))
(cd "$B/gcc" && quiet native-gcc make -j"$JOBS" MAKEINFO=true CFLAGS_FOR_TARGET="-Os -G0 -ffunction-sections -fdata-sections" all-gcc all-target-libgcc)
(cd "$B/gcc" && quiet native-gcc-install make MAKEINFO=true install-gcc install-target-libgcc)
"$P/bin/mipsel-elf-strip" --strip-debug "$P/lib/gcc/mipsel-elf/16.2.0/libgcc.a"
rm -rf "$B" "$P/share"
touch "$P/.done"
log "native: $(du -sh "$P" | cut -f1)"
