#!/usr/bin/env bash
# The simulators that Silinx's is checked against (#11114), pinned, into the folder $1 (bin/iverilog, bin/vvp, bin/verilator, bin/ghdl), on
# Ubuntu 24.04: for .github/workflows/simulators.yml alone. Nothing of them is in the product nor in its dependencies.
# GHDL is its release's archive, its SHA-256 checked; Icarus Verilog and Verilator are built from their release's commit.
# pinned: {"kind":"tag","name":"Icarus Verilog (the weekly check of the simulator)","repo":"steveicarus/iverilog","match":"^ICARUS_TAG=(?<tag>\\S+)\\s+ICARUS_COMMIT=(?<commit>[0-9a-f]{40})"}
# pinned: {"kind":"tag","name":"Verilator (the weekly check of the simulator)","repo":"verilator/verilator","match":"^VERILATOR_TAG=(?<tag>\\S+)\\s+VERILATOR_COMMIT=(?<commit>[0-9a-f]{40})"}
# pinned: {"kind":"tag","name":"GHDL (the weekly check of the simulator)","repo":"ghdl/ghdl","match":"^GHDL_TAG=(?<tag>\\S+)"}
set -euo pipefail
ICARUS_TAG=v13_0
ICARUS_COMMIT=dfeee909ed9f20b4870dd93423156c0170c0e1ff
VERILATOR_TAG=v5.054
VERILATOR_COMMIT=bbb60a403932a9f695cb6ff001ceb73de6ad9234
GHDL_TAG=v6.1.0
GHDL_SHA256=6e72cc16852b9ebd8b125d5350df29a69a9c28644c986218d87fecf01b8a32b6

OUT=$(mkdir -p "$1" && cd "$1" && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# a repository at the commit $2, the one its tag names
fetch() {
  git init -q "$WORK/$3"
  git -C "$WORK/$3" fetch -q --depth 1 "https://github.com/$1.git" "$2"
  git -C "$WORK/$3" checkout -q FETCH_HEAD
  [ "$(git -C "$WORK/$3" rev-parse HEAD)" = "$2" ]
}

ghdl="ghdl-llvm-${GHDL_TAG#v}-ubuntu24.04-x86_64"
curl -fsSL --retry 3 -o "$WORK/ghdl.tar.gz" "https://github.com/ghdl/ghdl/releases/download/$GHDL_TAG/$ghdl.tar.gz"
echo "$GHDL_SHA256  $WORK/ghdl.tar.gz" | sha256sum -c --quiet
mkdir -p "$WORK/ghdl" && tar -xzf "$WORK/ghdl.tar.gz" -C "$WORK/ghdl"
cp -R "$(dirname "$(dirname "$(find "$WORK/ghdl" -path '*/bin/ghdl' -type f | head -1)")")/." "$OUT/"

fetch steveicarus/iverilog "$ICARUS_COMMIT" iverilog
(cd "$WORK/iverilog" && sh autoconf.sh && ./configure --prefix="$OUT" && make -j"$(nproc)" && make install) > "$WORK/icarus.log" 2>&1 || { tail -30 "$WORK/icarus.log"; exit 1; }

fetch verilator/verilator "$VERILATOR_COMMIT" verilator
(cd "$WORK/verilator" && autoconf && ./configure --prefix="$OUT" && make -j"$(nproc)" && make install) > "$WORK/verilator.log" 2>&1 || { tail -30 "$WORK/verilator.log"; exit 1; }

"$OUT/bin/ghdl" --version | head -1
"$OUT/bin/iverilog" -V | head -1
"$OUT/bin/verilator" --version
