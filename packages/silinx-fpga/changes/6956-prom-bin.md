In detail:

- **The PROM bitstream as a .bin (#6956):** `spec.promBin` has the `prombit` step write `<top>_prom.bin` beside
  `<top>_prom.bit`: its configuration data alone (`bitBinary`, `fpga/s6/bitstream.js`), as `bitgen -g Binary:yes`
  writes it. `research/s3e-route/ise-open-check.sh` has ISE write its own (`ise-prom.bin`), and
  `research/s6/check-bitgen6.mjs`'s `compareBin` compares them.
