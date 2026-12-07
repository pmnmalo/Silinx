#!/bin/bash
# #5491: the pic30 binutils (acme) built natively, as src_build.sh does, with today's clang's errors made warnings.
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; S=$W/src/v2.10.src
cd $W/native/acme || exit 1
export CFLAGS="-DRESOURCE_MISMATCH_OK -DPIC30ELF -DMCHP_VERSION=v2_10 -O2 -std=gnu89 -Wno-error -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-pointer-types -Wno-return-type"
[ -f Makefile ] || $S/src/acme/configure --target=pic30-elf --host=x86_64-apple-darwin --build=x86_64-apple-darwin --disable-nls --disable-werror > configure.log 2>&1 || { echo configure failed; tail -20 configure.log; exit 1; }
make -j8 MAKEINFO=true > make.log 2>&1; echo "make exit $?"
grep -E "error:|Error [0-9]" make.log | head -20
ls -la gas/as-new ld/ld-new binutils/bin2hex 2>&1
