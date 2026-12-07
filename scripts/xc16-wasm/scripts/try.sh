#!/bin/bash
# #5491: each argument (a C program) through cc1 (native, or wasm with WASM=1) at $O (default 1): its exit code
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; cd $W/t
if [ -n "$WASM" ]; then C=(node $W/wasm/install/bin/bin/elf-cc1.js -mresource=$W/wasm/install/bin/c30_device.info)
else C=($W/native/install/bin/bin/elf-cc1 -mresource=$W/native/install/bin/c30_device.info); fi
for p in "$@"; do printf '%s\n' "$p" > x.c; "${C[@]}" -quiet -mcpu=24FJ1024GB610 -O${O:-1} x.c -o x.s >x.err 2>&1; echo "$? : $p"; done
