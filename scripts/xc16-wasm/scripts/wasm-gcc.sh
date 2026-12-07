#!/bin/bash
# #5491: XC16's gcc (4.5.1, pic30) for WebAssembly: cc1 and the driver (all-gcc), configured as native-gcc.sh, the
# host named i686-pc-linux-gnu, the generators built for this machine (CC_FOR_BUILD), GMP from wasm-gmp.sh, MPFR and
# MPC in-tree. Needs patches/01 (64-bit HOST_WIDE_INT on the 32-bit host).
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; S=$W/src/v2.10.src/src/XC_GCC/gcc; R=$W/src/v2.10.src/src/c30_resource/src/c30
source $W/emsdk/emsdk_env.sh >/dev/null 2>&1
cd $W/wasm/gcc || exit 1
NOWARN="-Wno-error -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-pointer-types -Wno-return-type -Wno-deprecated-non-prototype"
DEFS="-DLONG_MODIFIER -D_BUILD_C30_ -D_BUILD_MCHP_ -DRESOURCE_MISMATCH_OK -DMCHP_VERSION=v2_10 -D__gmp_const=const -I $R -I ${XC16_WASM_DIR:-$HOME/xc16-wasm}/stubs/expat/include"
export EMLINK="-sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 -sEXIT_RUNTIME=1 -sSTACK_SIZE=8MB -sUSE_ZLIB=1 -L${XC16_WASM_DIR:-$HOME/xc16-wasm}/stubs/expat/lib"
export CFLAGS="-O2 -sUSE_ZLIB=1 -fcommon -std=gnu89 $NOWARN $DEFS" CXXFLAGS="-O2"
export CFLAGS_FOR_BUILD="-O2 -std=gnu89 $NOWARN $DEFS" CC_FOR_BUILD="clang" CXX_FOR_BUILD=clang++
export ac_cv_exeext=.js ac_cv_func_psignal=yes CC=$W/scripts/emcc-link CXX=em++ AR=emar RANLIB=emranlib
[ -f Makefile ] || $S/configure --host=i686-pc-linux-gnu --build=x86_64-apple-darwin --target=pic30-elf --disable-lto --with-dwarf2 \
  --disable-threads --disable-libmudflap --disable-libssp --disable-libstdcxx-pch --disable-hosted-libstdcxx --with-gnu-as \
  --with-gnu-ld --enable-languages=c --disable-nls --disable-libgomp --without-headers --disable-libffi --disable-bootstrap \
  --without-ppl --without-cloog --with-gmp=$W/wasm/host-libs --prefix=$W/wasm/install --program-prefix=pic30- \
  > configure.log 2>&1 || { echo configure failed; tail -20 configure.log; exit 1; }
# all-gcc stops at the specs (it runs ./xgcc, a .js); cc1 is then made in gcc/ with the generators' compiler given
make -j10 all-gcc MAKEINFO=true > make.log 2>&1
make -C gcc -j10 cc1 MAKEINFO=true CC_FOR_BUILD=clang CFLAGS_FOR_BUILD="$CFLAGS_FOR_BUILD" > make-cc1.log 2>&1; echo "make cc1 exit $?"
grep -E "error:|Error [0-9]" make-cc1.log | grep -v ignored | head -20
ls -la gcc/cc1* gcc/xgcc* 2>&1
