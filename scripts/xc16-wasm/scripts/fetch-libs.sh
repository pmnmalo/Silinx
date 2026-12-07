# #5491: copies (to out/) the files the official link of the course programs reads: the device's linker script, the
# libraries it names and their startup objects (for a local test of the WASM ld only; never committed)
R=$(dirname $(dirname $(ls -d /opt/microchip/xc16/*/bin/xc16-gcc | sort -V | tail -n 1)))
cp $R/support/PIC24F/gld/p24FJ1024GB610.gld out/
for l in libc99-pic30-elf.a libm-elf.a libc99-elf.a; do f=$R/lib/$l; echo "$l: $f"; cp $f out/; done
find $R/lib -maxdepth 2 -name "crt*elf*.o" -o -maxdepth 2 -name "crt0*" | head; ls $R/lib | head -40
