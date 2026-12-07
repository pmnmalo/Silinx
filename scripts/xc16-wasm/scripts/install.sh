#!/bin/bash
# #5491: the native and WASM builds laid out as XC16's install is (bin/c30_device.info, bin/bin/elf-*)
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; R=$W/src/v2.10.src/src/c30_resource/src/c30
for d in native wasm; do mkdir -p $W/$d/install/bin/bin; cp $R/c30_device.info $W/$d/install/bin/; done
N=$W/native/install/bin/bin X=$W/wasm/install/bin/bin
for p in acme/gas/as-new:elf-as acme/ld/ld-new:elf-ld acme/binutils/bin2hex:elf-bin2hex acme/binutils/objdump:elf-objdump gcc/gcc/cc1:elf-cc1 gcc/gcc/xgcc:elf-gcc; do
  s=${p%%:*} d=${p##*:}
  [ -f $W/native/$s ] && cp $W/native/$s $N/$d
  [ -f $W/wasm/$s.js ] && { sed "s/$(basename $s).wasm/$d.wasm/g" $W/wasm/$s.js > $X/$d.js; cp $W/wasm/$s.wasm $X/$d.wasm; }
done
ls $N $X | tr '\n' ' '; echo
