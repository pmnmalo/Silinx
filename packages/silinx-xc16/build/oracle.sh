#!/usr/bin/env bash
# @silinx/xc16's oracle (#7812): the oracle's programs (build/oracle/) built by Microchip's own XC16 v2.10 (xc16-gcc,
# xc16-bin2hex: the Docker image silinx/xc16:2.10 of core/xc16-compile.js, built from Microchip's Linux installer, which no
# GitHub runner has) on Silinx's runtime (the package's dist/sysroot/: its headers, its linker script; its crt0's source
# as the oracle keeps it, build/oracle-crt0.s, #11063, assembled by XC16's own assembler), at each of the free edition's levels, as the package's driver builds them (src/flags.js).
# Their .hex files' SHA-256 and the compiler's messages are build/oracle.json's (node build/oracle.mjs), which the package's
# test (test/silinx-xc16-package.test.js) checks its own builds against. Run in the image, from a folder holding oracle/,
# oracle-crt0.s and sysroot/; writes out/<program>/<level>/program.hex and log.txt.
set -uo pipefail
gcc=$(command -v xc16-gcc || ls -d /opt/microchip/xc16/*/bin/xc16-gcc | sort -V | tail -n 1); B=$(dirname "$gcc")
"$gcc" --version | head -1
I=(-msmart-io=0 -nostdinc -isystem sysroot/silinx/include -isystem sysroot/picolibc/include -isystem sysroot/include)
CPU=(-mcpu=24FJ1024GB610 -omf=elf)
mkdir -p out/crt0 && "$B/xc16-as" -p24FJ1024GB610 -omf=elf oracle-crt0.s -o out/crt0/silinx-crt0.o || exit 1
# build <program folder> <out folder> <include options…>: its sources compiled, linked on Silinx's crt0 and linker script
build() { local d=$1 out=$2; shift 2; local p; p=$(basename "$d"); for O in O0 O1 O2 Os O3; do
  o="$out/$p/$O"; mkdir -p "$o"; objs=()
  for s in "$d"*.c "$d"*.s; do
    [ -f "$s" ] || continue
    b=$(basename "$s"); b=${b//[^A-Za-z0-9_.-]/_}
    case "$s" in
      *.c) "$gcc" "${CPU[@]}" "$@" -I "$d" -g -"$O" -c "$s" -o "$o/$b.o" >> "$o/log.txt" 2>&1 || echo "$p $O: $s failed";;
      *.s) "$B/xc16-as" --relax -p24FJ1024GB610 -omf=elf -g "$s" -o "$o/$b.o" >> "$o/log.txt" 2>&1 || echo "$p $O: $s failed";;
    esac
    objs+=("$o/$b.o")
  done
  "$gcc" "${CPU[@]}" -nostartfiles -nodefaultlibs -o "$o/program.elf" out/crt0/silinx-crt0.o "${objs[@]}" -T sysroot/silinx/p24FJ1024GB610.gld \
    -Wl,--heap=512,-Map="$o/program.map" >> "$o/log.txt" 2>&1 || echo "$p $O: link failed"
  "$B/xc16-bin2hex" "$o/program.elf" -a -omf=elf >> "$o/log.txt" 2>&1 || echo "$p $O: bin2hex failed"
done; }
for d in oracle/*/; do build "$d" out "${I[@]}"; done
# (#7815) oracle-xc/'s programs, which use the registers' bit fields: compiled on XC16's own headers (its <xc.h>, its
# device's p24FJ1024GB610.h; no code of Microchip's in the program), linked as the others; the same .hex as the
# package's on Silinx's header says each field's name, position and width are XC16's
for d in oracle-xc/*/; do [ -d "$d" ] && build "$d" out/xc; done
# (#5938) oracle-config/'s programs, which set the configuration words by #pragma config: XC16's own configuration
# data, the package's from Silinx's table (build/config.mjs); on Silinx's headers, the same .hex
for d in oracle-config/*/; do [ -d "$d" ] && build "$d" out/config "${I[@]}"; done
# (#5938) oracle-reactive/'s programs, the drawings' C as core/reactive-c-pic24.js writes it with the node's main.c
# (test/xc16-reactive-programs.mjs): on Silinx's headers, the same .hex
for d in oracle-reactive/*/; do [ -d "$d" ] && build "$d" out/reactive "${I[@]}"; done
# (#7810) oracle-libs/'s programs, which call the runtime's helpers: linked with XC16's own libraries (its driver's
# default ones), on Silinx's crt0 and linker script; their results (not their .hex, which holds Microchip's code) are
# compared, run in the PIC24 emulator (build/oracle.mjs)
for d in oracle-libs/*/; do [ -d "$d" ] || continue; p=$(basename "$d"); for O in O0 O1 O2 Os O3; do
  o="out/libs/$p/$O"; mkdir -p "$o"
  "$gcc" "${CPU[@]}" "${I[@]}" -DXC16_LIBS -g -"$O" -nostartfiles -o "$o/program.elf" out/crt0/silinx-crt0.o "$d"*.c -T sysroot/silinx/p24FJ1024GB610.gld \
    -Wl,--heap=512,-Map="$o/program.map" >> "$o/log.txt" 2>&1 || echo "$p $O: build failed"
  "$B/xc16-bin2hex" "$o/program.elf" -a -omf=elf >> "$o/log.txt" 2>&1 || echo "$p $O: bin2hex failed"
done; done
# (#7816) oracle-libc/'s programs, which use the C library: compiled on XC16's own headers and linked with its own
# libraries (its driver's defaults: libc99, libm, libpic30), on Silinx's crt0 and linker script; their results (the
# text they write, not their .hex) are compared with the package's on picolibc (build/oracle.mjs)
for d in oracle-libc/*/; do [ -d "$d" ] || continue; p=$(basename "$d"); for O in O0 O1 O2 Os O3; do
  o="out/libc/$p/$O"; mkdir -p "$o"
  "$gcc" "${CPU[@]}" -DXC16_LIBS -g -"$O" -nostartfiles -o "$o/program.elf" out/crt0/silinx-crt0.o "$d"*.c -T sysroot/silinx/p24FJ1024GB610.gld \
    -Wl,--heap=512,-Map="$o/program.map" >> "$o/log.txt" 2>&1 || echo "$p $O: build failed"
  "$B/xc16-bin2hex" "$o/program.elf" -a -omf=elf >> "$o/log.txt" 2>&1 || echo "$p $O: bin2hex failed"
done; done
echo done
