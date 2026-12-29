#!/usr/bin/env bash
# @silinx/mips-gcc (#11103): GCC 16.2.0 and GNU binutils 2.45 for the PIC32MX360F512L (MIPS32 release 2), compiled to
# WebAssembly, with libgcc, picolibc and Silinx's own runtime for the chip (its headers, its linker script, its start-up code:
# gen-runtime.mjs). No file of Microchip's compiler is used or read. Run by .github/workflows/silinx-mips-gcc.yml; its parts,
# native.sh and tools.sh, are kept by the workflow from one run to the next and are run here when they are not there.
#
#   packages/silinx-mips-gcc/build/build.sh <work folder> <output folder>
#
# The output (the package's dist/): tools/<tool>.js and .wasm, sysroot/, LICENSES/, manifest.json, SHA256SUMS. The work
# folder keeps native/ for the oracle (oracle.mjs).
set -euo pipefail
[ $# -eq 2 ] || { echo "usage: $0 <work folder> <output folder>"; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$1" "$2"
WORK="$(cd "$1" && pwd)" OUT="$(cd "$2" && pwd)"
# shellcheck source=sources.sh
source "$HERE/sources.sh"
[ -f "$WORK/native/.done" ] || "$HERE/native.sh" "$WORK"
[ -f "$WORK/tools/.done" ] || "$HERE/tools.sh" "$WORK"
P="$WORK/native" R="$OUT/sysroot"
rm -rf "${OUT:?}"/*
mkdir -p "$OUT/tools" "$OUT/LICENSES" "$R/gcc/lib"
cp "$WORK/tools"/*.js "$WORK/tools"/*.wasm "$OUT/tools/"
cp "$WORK/tools/licences"/* "$OUT/LICENSES/"

log "libgcc, the runtime"
cp -R "$P/lib/gcc/mipsel-elf/16.2.0/include" "$R/gcc/include"
for f in "$P"/lib/gcc/mipsel-elf/16.2.0/include-fixed/*.h; do   # (limits.h, where this GCC has it there)
  if [ -f "$f" ] && [ ! -f "$R/gcc/include/$(basename "$f")" ]; then cp "$f" "$R/gcc/include/"; fi
done
cp "$P/lib/gcc/mipsel-elf/16.2.0/libgcc.a" "$R/gcc/lib/"
node "$HERE/gen-runtime.mjs" "$R/pic32"
"$P/bin/mipsel-elf-gcc" -march=mips32r2 -mabi=32 -msoft-float -mno-abicalls -G0 -c "$R/pic32/crt0.S" -o "$R/pic32/crt0.o"
rm "$R/pic32/crt0.S"

log "picolibc"
unpack "https://github.com/picolibc/picolibc/releases/download/$PICOLIBC_TAG/picolibc-$PICOLIBC_TAG.tar.xz" "$PICOLIBC_SHA256" "$WORK/picolibc"
node "$HERE/picolibc.mjs" "$OUT" "$WORK/picolibc/picolibc-$PICOLIBC_TAG" "$P/bin"
cp "$WORK/picolibc/picolibc-$PICOLIBC_TAG/COPYING.picolibc" "$OUT/LICENSES/picolibc.txt"
cp "$HERE/runtime-licence.txt" "$OUT/LICENSES/silinx-runtime-MIT.txt"
cp "$HERE/SOURCES.md" "$OUT/LICENSES/SOURCES.md"

# its files' list and checksums (the package reads the manifest; the release checks the sums)
(cd "$OUT" && find . -type f ! -name manifest.json ! -name SHA256SUMS | sed 's|^\./||' | LC_ALL=C sort > "$WORK/files.txt")
node -e 'const fs=require("fs");const f=fs.readFileSync(process.argv[1],"utf8").trim().split("\n");fs.writeFileSync(process.argv[2],JSON.stringify({files:f},null,1)+"\n")' "$WORK/files.txt" "$OUT/manifest.json"
(cd "$OUT" && while IFS= read -r f; do sha "$f"; done < "$WORK/files.txt" > SHA256SUMS)
du -sh "$OUT"/* "$OUT/tools"/*.wasm | sed "s|$OUT/||"
