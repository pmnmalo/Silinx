In detail:

- **The XC6SLX9's TQG144, the EDGE Spartan 6's (#7364's phase 1):** Silinx's bitgen now writes 20 of ISE's 24
  bitstreams of the EDGE's examples byte-identical; the other 4 are lock's and breadboard's input flip-flops (#7218).
  - Its device description, `devices/xc6slx9tqg144-3.json.gz`.
  - Its pads read from the CSG324's databases by site, through `bitdb/s6/xc6slx9tqg144-pads.json`
    (`research/s6/package-pads6.mjs`; `fpga/s6/bitdb.js`), for the pads and the clock pads.
  - The 27 switches its ISE routings use that no database had, measured into `s6-pips-flow` (the clock's global line 7,
    the left terminators', the I/O logic's).
  - A block RAM's inverter `#OFF` taken as its base.
  - The REGC frame of a clock pad and of a CMT found by the device whatever the package (`fpga/s6/bitgen.js`: on a
    non-CSG part none was, and a clock pad's bit was missing).
  - The research scripts' part patterns take any package.
