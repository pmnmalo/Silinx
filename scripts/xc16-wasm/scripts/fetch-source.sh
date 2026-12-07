#!/bin/bash
# #5491: Microchip's GPL source of XC16 v2.10 (GCC 4.5.1's pic30 back end, the pic30 binutils, the device resources),
# downloaded into $XC16_WASM_DIR and unpacked to src/v2.10.src; never into the repository.
# pinned: {"kind": "sha256", "name": "MPLAB XC16 v2.10 source", "match": "^URL=(?<url>\\S+)\\nSHA256=(?<sha256>[0-9a-f]{64})", "update": "URL and SHA256 here, the patches rebased, the fidelity runs (README.md) again"}
URL=https://ww1.microchip.com/downloads/aemDocuments/documents/DEV/ProductDocuments/SoftwareTools/v2.10.src.zip
SHA256=faf4d0c0f5d1f9c9f24f0d7203c054300b6fbb142bb286f2af3e65970a20a9c1
W=${XC16_WASM_DIR:-$HOME/xc16-wasm}; mkdir -p $W/dl $W/src || exit 1
[ -f $W/dl/v2.10.src.zip ] || curl -fL -o $W/dl/v2.10.src.zip "$URL" || exit 1
echo "$SHA256  $W/dl/v2.10.src.zip" | shasum -a 256 -c --quiet || exit 1
[ -d $W/src/v2.10.src ] || unzip -q $W/dl/v2.10.src.zip -d $W/src
# the patches, each file's original kept as .orig (02 only for a native arm64 host)
P=$(cd "$(dirname "$0")/../patches" && pwd)
for p in $P/0[1-7]-*.patch; do
  case $p in *06-gas-*) d=$W/src/v2.10.src/src/acme;; *) d=$W/src/v2.10.src/src/XC_GCC/gcc;; esac
  (cd $d && patch -p0 -N -b -s < "$p") || echo "not applied: $p"
done
