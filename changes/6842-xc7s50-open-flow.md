In short:

- The Spartan-7's XC7S50 (the Digilent Arty S7-50, RealDigital's Boolean Board and Urbana) implemented by the Silinx
  toolchain too, beside AMD Vivado, and in the browser edition.

In detail:

- **The Spartan-7's XC7S50 in the Silinx toolchain (#6842):** the XC7S50 (CSGA324, -1 and -2) is implemented by the
  7-series' back end (Yosys, nextpnr-himbaechel's xilinx, Silinx's bitstream) as the Artix-7 is: Project X-Ray's bit
  databases of the `xc7s50csga324-1` and `-2`, nextpnr's chip database of the xc7s50 (`@silinx/nextpnr-himbaechel-xc7`
  0.6.0, pmnmalo/nextpnr-spartan#63). AMD Vivado stays the default of the local server, the Silinx toolchain on trial (the
  project's synthesis tool Silinx); the browser edition's flow is the Silinx toolchain's. Every example builds on the Arty
  S7-50, the Boolean and the Urbana with no warning, its `.bit` checked against nextpnr's FASM. The other Spartan-7 parts
  (the Arty S7-25's XC7S25 among them) stay Vivado's alone.
- **The Spartan-7 against AMD Vivado (#6842):** `scripts/xc7-vivado-compare.mjs` takes the Arty S7-50, the Boolean and
  the Urbana; their recorded comparison (`test/xc7-vivado-comparison.json`, docs/TOOLCHAIN.md's table): every example
  and lock, Vivado's builds and Silinx's netlist in Vivado DRC-clean, Silinx's `.bit` read by `write_cfgmem` with no
  warning; nextpnr's estimate on the Urbana's -2 is its -1's (its chip database's one speed grade).
