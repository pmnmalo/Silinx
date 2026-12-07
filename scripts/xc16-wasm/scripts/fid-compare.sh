#!/bin/bash
# #5491: the official XC16's preprocessed files (.i) compiled by cc1 built from the GPL source (native, and WASM) with the
# official driver's cc1 arguments; each .s compared with the official one (-save-temps=obj), then assembled by our as and
# compared with the official .o. One line per program and level.
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; F=$W/fid/out; mkdir -p $W/fid/cmp
for d in $(ls $F | grep -v -e '\.' -e '^out$'); do for O in 0 1 2 s 3; do
  o=$F/$d/O$O; [ -d $o ] || continue; c=$W/fid/cmp/$d/O$O; mkdir -p $c; r=""
  for i in $o/*.i; do b=$(basename $i .i)
    $W/native/install/bin/bin/elf-cc1 -quiet -fpreprocessed $i -mresource=$W/native/install/bin/c30_device.info -quiet -dumpbase $b.c -mcpu=24FJ1024GB610 -auxbase $b -O$O $([ $d != blinky-silinx ] && echo -Wall) -o $c/$b.n.s 2>/dev/null
    node $W/wasm/install/bin/bin/elf-cc1.js -quiet -fpreprocessed $i -mresource=$W/wasm/install/bin/c30_device.info -quiet -dumpbase $b.c -mcpu=24FJ1024GB610 -auxbase $b -O$O $([ $d != blinky-silinx ] && echo -Wall) -o $c/$b.w.s 2>/dev/null
    cmp -s $c/$b.n.s $c/$b.w.s && nw=same || nw=DIFF
    cmp -s $o/$b.s $c/$b.w.s && ow=same || ow=DIFF
    node $W/wasm/install/bin/bin/elf-as.js -p24FJ1024GB610 -mdfp=$W/wasm/install $o/$b.s -o $c/$b.w.o 2>/dev/null
    cmp -s $o/$b.o $c/$b.w.o && ao=same || ao=DIFF
    r="$r $b[native/wasm .s $nw, official/wasm .s $ow, as(official .s) .o $ao]"
  done; echo "$d O$O:$r"
done; done
