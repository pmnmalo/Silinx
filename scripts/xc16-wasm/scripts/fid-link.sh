#!/bin/bash
# #5491: the official .o of each program linked by the WASM ld with Microchip's linker script (preprocessed: this ld
# has no #if) and libraries as xc16-gcc links them, its .hex by the WASM bin2hex, compared with the official .hex
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; M=$W/fid/mchp; X=$W/wasm/install/bin/bin; F=$W/fid/out; R=$(git rev-parse --show-toplevel)
for d in rp0-traffic rp1-timer rp2-alarm rp3-lamps rp4-edge_m rp5-edge_a rp6-edge_p rp7-edge_t rp8-blink vars b; do for O in 0 1 2 s 3; do
  o=$W/fid/ld/$d/O$O; mkdir -p $o
  node $X/elf-ld.js -p24FJ1024GB610 -mdfp=$W/wasm/install -o $o/prog.elf -L$M $F/$d/O$O/*.o --heap=512 -T $M/p24FJ1024GB610.pp.gld -Map $o/prog.map -start-group -lc99-pic30-elf -lm-elf -lc99-elf -end-group > $o/ld.log 2>&1; r=$?
  node $X/elf-bin2hex.js $o/prog.elf -a -mdfp=$W/wasm/install >> $o/ld.log 2>&1
  echo "$d O$O: ld $r, records $(cmp -s $F/$d/O$O/prog.hex $o/prog.hex && echo same || echo differ), loaded $(node $W/scripts/hexcmp.mjs $R $F/$d/O$O/prog.hex $o/prog.hex)"
done; done
