#!/bin/bash
# #5491: XC16's GMP (src/XC_GCC/gmp) for WebAssembly: plain C (no assembly), static, into wasm/host-libs
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; S=$W/src/v2.10.src/src/XC_GCC/gmp
source $W/emsdk/emsdk_env.sh >/dev/null 2>&1
cd $W/wasm/gmp || exit 1
export CC=emcc CC_FOR_BUILD="clang -std=gnu89 -Wno-implicit-int -Wno-implicit-function-declaration -Wno-return-type" AR=emar RANLIB=emranlib CFLAGS="-O2 -std=gnu89 -Wno-implicit-function-declaration -Wno-int-conversion"
[ -f Makefile ] || $S/configure --host=none --build=x86_64-apple-darwin --disable-assembly --enable-static --disable-shared \
  --prefix=$W/wasm/host-libs > configure.log 2>&1 || { echo configure failed; tail -15 configure.log; exit 1; }
make -j8 > make.log 2>&1 && make install >> make.log 2>&1; echo "make exit $?"; grep -E "error:" make.log | head
ls -la $W/wasm/host-libs/lib
