# shellcheck shell=bash
# @silinx/mips-gcc's sources (#11103), read by native.sh, tools.sh and build.sh: each one's URL and SHA-256, checked on every
# download. The SHA-256s are the ones crosstool-NG (packages/*/chksum), Homebrew and Buildroot give for the
# same files; the workflow's run is their first use here.
# pinned: {"kind": "tag", "name": "emsdk (@silinx/mips-gcc)", "repo": "emscripten-core/emsdk", "match": "^EMSDK_TAG=\"(?<tag>[0-9.]+)\" +EMSDK_COMMIT=\"(?<commit>[0-9a-f]{40})\"", "update": "the tag and its commit here, the workflow silinx-mips-gcc run on the pull request (its oracle), then a release of the package"}
EMSDK_TAG="7.0.1" EMSDK_COMMIT="a7c808831a666cc903fedb906c171a718cd97341"
# (its commit's tarball, pinned by its SHA-256 too)
EMSDK_SHA256="5c3ac494d7917be781f29b8f75f27bd725dc268a96df2654442511d9570fadc2"
# pinned: {"kind": "sha256", "name": "GCC 16.2.0 (@silinx/mips-gcc)", "match": "^GCC_URL=\"(?<url>[^\"]+)\" +GCC_SHA256=\"(?<sha256>[0-9a-f]{64})\"", "update": "GCC, GMP, MPFR and MPC together (GCC's contrib/download_prerequisites), then binutils"}
GCC_URL="https://ftp.gnu.org/gnu/gcc/gcc-16.2.0/gcc-16.2.0.tar.xz" GCC_SHA256="e6738e29597f733270731aa90600f37ffdc045079dfc27ec7e8192cc81085c3e"
# pinned: {"kind": "sha256", "name": "GNU binutils 2.45 (@silinx/mips-gcc)", "match": "^BINUTILS_URL=\"(?<url>[^\"]+)\" +BINUTILS_SHA256=\"(?<sha256>[0-9a-f]{64})\""}
BINUTILS_URL="https://ftp.gnu.org/gnu/binutils/binutils-2.45.tar.xz" BINUTILS_SHA256="c50c0e7f9cb188980e2cc97e4537626b1672441815587f1eab69d2a1bfbef5d2"
# pinned: {"kind": "sha256", "name": "GMP 6.3.0 (@silinx/mips-gcc)", "match": "^GMP_URL=\"(?<url>[^\"]+)\" +GMP_SHA256=\"(?<sha256>[0-9a-f]{64})\""}
GMP_URL="https://ftp.gnu.org/gnu/gmp/gmp-6.3.0.tar.xz" GMP_SHA256="a3c2b80201b89e68616f4ad30bc66aee4927c3ce50e33929ca819d5c43538898"
# pinned: {"kind": "sha256", "name": "MPFR 4.2.2 (@silinx/mips-gcc)", "match": "^MPFR_URL=\"(?<url>[^\"]+)\" +MPFR_SHA256=\"(?<sha256>[0-9a-f]{64})\""}
MPFR_URL="https://ftp.gnu.org/gnu/mpfr/mpfr-4.2.2.tar.xz" MPFR_SHA256="b67ba0383ef7e8a8563734e2e889ef5ec3c3b898a01d00fa0a6869ad81c6ce01"
# pinned: {"kind": "sha256", "name": "MPC 1.4.1 (@silinx/mips-gcc)", "match": "^MPC_URL=\"(?<url>[^\"]+)\" +MPC_SHA256=\"(?<sha256>[0-9a-f]{64})\""}
MPC_URL="https://ftp.gnu.org/gnu/mpc/mpc-1.4.1.tar.xz" MPC_SHA256="91204cd32f164bd3b7c992d4a6a8ce6519511aadab30f78b6982d0bf8d73e931"
# pinned: {"kind": "tag", "name": "picolibc (@silinx/mips-gcc's C library)", "repo": "picolibc/picolibc", "match": "^PICOLIBC_TAG=\"(?<tag>[0-9.]+)\"", "update": "the tag and its tarball's SHA-256 here, build/picolibc/ followed, then a release of the package"}
PICOLIBC_TAG="1.8.12" PICOLIBC_SHA256="64e8c412e1c40fa6eb1a72d2b5cdbcbfe6ceca4cbea454edbad54557ffc747fa"

export SOURCE_DATE_EPOCH=0 LC_ALL=C TZ=UTC
JOBS="$(nproc 2>/dev/null || sysctl -n hw.ncpu)"
log() { echo "== $* ($(date -u +%H:%M:%S))"; }
quiet() { local name="$1"; shift; "$@" > "$WORK/$name.log" 2>&1 || { echo "$name failed:"; grep -nE '(^|[ :])(fatal )?error[: ]|undefined symbol|Error [0-9]' "$WORK/$name.log" | head -30; tail -40 "$WORK/$name.log"; exit 1; }; }
sha() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
fetch() {   # fetch <url> <sha256>: the file in $WORK/src, checked
  local f
  f="$WORK/src/$(basename "$1")"
  mkdir -p "$WORK/src"
  # (whole before it has its name; a server that does not answer is given up in some 4 minutes, and said to be that)
  [ -f "$f" ] || { curl -fsSL --connect-timeout 20 --retry 7 --retry-all-errors --retry-delay 10 -o "$f.part" "$1" && mv "$f.part" "$f"; } || { echo "$1: not downloaded" >&2; exit 1; }
  [ "$(sha "$f" | cut -d' ' -f1)" = "$2" ] || { echo "$1: not its SHA-256 $2" >&2; exit 1; }
  echo "$f"
}
unpack() {   # unpack <url> <sha256> <folder>: the archive's one folder in <folder>
  local f
  f="$(fetch "$1" "$2")"
  mkdir -p "$3" && tar -xf "$f" -C "$3"
}
