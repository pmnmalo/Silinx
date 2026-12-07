# #5491: run in silinx/xc16:2.10 by mini.sh: each program folder at -O0 1 2 s 3 through the official XC16 2.10 as
# Compile Firmware runs it (-mcpu=24FJ1024GB610 -omf=elf, the device's linker script, a 512-byte heap), its
# intermediate files kept (.i, .s, .o: -save-temps=obj), its .elf and .hex; blinky-silinx with Silinx's header, crt0
# and linker script, linked with -nostartfiles -nodefaultlibs; the driver's -v once
gcc=$(command -v xc16-gcc || ls -d /opt/microchip/xc16/*/bin/xc16-gcc | sort -V | tail -n 1); B=$(dirname $gcc); R=$(dirname $B)
$gcc --version | head -1
echo "== -v"; $gcc -v -mcpu=24FJ1024GB610 -omf=elf -O1 -o /tmp/v.elf b/b.c -T $R/support/PIC24F/gld/p24FJ1024GB610.gld -Wl,--heap=512 2>&1
echo "== resource"; ls -la $B/c30_device.info $R/bin/c30_device.info 2>/dev/null; md5sum $R/bin/c30_device.info $B/c30_device.info 2>/dev/null
for d in */; do d=${d%/}; for O in 0 1 2 s 3; do
  o=out/$d/O$O; mkdir -p $o
  if [ $d = blinky-silinx ]; then
    $B/xc16-as -p24FJ1024GB610 -omf=elf $d/silinx-crt0.s -o $o/silinx-crt0.o
    $gcc -mcpu=24FJ1024GB610 -omf=elf -O$O -save-temps=obj -I $d -c $d/blinky.c -o $o/blinky.o > $o/cc.log 2>&1; echo "$d O$O cc $?"
    $gcc -mcpu=24FJ1024GB610 -omf=elf -nostartfiles -nodefaultlibs -o $o/prog.elf $o/silinx-crt0.o $o/blinky.o -T $d/silinx-p24FJ1024GB610.gld -Wl,--heap=512,-L,$o,-Map=$o/prog.map >> $o/cc.log 2>&1; echo "$d O$O ld $?"
  else
    objs=; for c in $d/*.c; do b=$(basename $c .c); $gcc -mcpu=24FJ1024GB610 -omf=elf -O$O -Wall -save-temps=obj -c $c -o $o/$b.o >> $o/cc.log 2>&1; echo "$d/$b O$O cc $?"; objs="$objs $o/$b.o"; done
    $gcc -mcpu=24FJ1024GB610 -omf=elf -O$O -o $o/prog.elf $objs -T $R/support/PIC24F/gld/p24FJ1024GB610.gld -Wl,--heap=512,-Map=$o/prog.map >> $o/cc.log 2>&1; echo "$d O$O ld $?"
  fi
  $B/xc16-bin2hex $o/prog.elf -a -omf=elf >> $o/cc.log 2>&1
done; done
cp $R/bin/c30_device.info out/ 2>/dev/null; true
