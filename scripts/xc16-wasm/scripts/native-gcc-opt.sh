#!/bin/bash
# #5491: XC16's gcc (4.5.1, pic30) built natively, cc1 and the driver only (all-gcc), as build_XC16_451 configures it
# (its defines; no lto, no graphite: ppl/cloog left out), with today's clang's errors made warnings.
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; S=$W/src/v2.10.src/src/XC_GCC/gcc
cd ${BUILD_DIR:-$W/native/gcc} || exit 1
NOWARN="-Wno-error -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-pointer-types -Wno-return-type -Wno-deprecated-non-prototype"
export CFLAGS="${OPT:--O2} -std=gnu89 $NOWARN -DLONG_MODIFIER -D_BUILD_C30_ -D_BUILD_MCHP_ -DRESOURCE_MISMATCH_OK -DMCHP_VERSION=v2_10 -D__gmp_const=const -I ${XC16_WASM_DIR:-$HOME/xc16-wasm}/src/v2.10.src/src/c30_resource/src/c30"
export CXXFLAGS="-O2"
[ -f Makefile ] || $S/configure --host=x86_64-apple-darwin --build=x86_64-apple-darwin --target=pic30-elf --disable-lto --with-dwarf2 \
  --disable-threads --disable-libmudflap --disable-libssp --disable-libstdcxx-pch --disable-hosted-libstdcxx --with-gnu-as \
  --with-gnu-ld --enable-languages=c --disable-nls --disable-libgomp --without-headers --disable-libffi --disable-bootstrap \
  --without-ppl --without-cloog --with-gmp=/opt/homebrew/opt/gmp --prefix=$W/native/install --program-prefix=pic30- \
  > configure.log 2>&1 || { echo configure failed; tail -20 configure.log; exit 1; }
make -j10 all-gcc MAKEINFO=true > make.log 2>&1; echo "make exit $?"
grep -E "error:|Error [0-9]" make.log | head -20
ls -la gcc/cc1 gcc/xgcc 2>&1
