#!/bin/bash
# #5491: the pic30 binutils (as, ld, bin2hex, objdump) built for WebAssembly with Emscripten. The host is named
# i686-pc-linux-gnu (wasm32 is a 32-bit ILP32 host; the 2004-era config.sub knows no wasm32); NODERAWFS for the
# measurements under node (the browser's build would take MEMFS and MODULARIZE instead).
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; S=$W/src/v2.10.src
source $W/emsdk/emsdk_env.sh >/dev/null 2>&1
cd $W/wasm/acme || exit 1
NOWARN="-Wno-error -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-pointer-types -Wno-return-type -Wno-deprecated-non-prototype"
export CFLAGS="-DRESOURCE_MISMATCH_OK -DPIC30ELF -DMCHP_VERSION=v2_10 -O2 -fcommon -std=gnu89 $NOWARN"
export EMLINK="--profiling-funcs -sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 -sEXIT_RUNTIME=1 -sSTACK_SIZE=4MB -sEMULATE_FUNCTION_POINTER_CASTS=1"
export ac_cv_exeext=.js ac_cv_func_psignal=yes CC=$W/scripts/emcc-link AR=emar RANLIB=emranlib CC_FOR_BUILD=clang
[ -f Makefile ] || $S/src/acme/configure --target=pic30-elf --host=i686-pc-linux-gnu --build=x86_64-apple-darwin --disable-nls --disable-werror > configure.log 2>&1 || { echo configure failed; tail -20 configure.log; exit 1; }
make -j8 MAKEINFO=true all-gas all-ld all-binutils > make.log 2>&1; echo "make exit $?"
grep -E "error:|Error [0-9]" make.log | head -20
ls -la gas/as-new* ld/ld-new* binutils/bin2hex* binutils/objdump* 2>&1
