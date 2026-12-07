In detail:

- **The nextpnr update's comparison takes the 7-series' package (#7760):** an update of `@silinx/nextpnr-himbaechel-xc7`
  is measured as the Spartan's are (`nextpnr-update.yml`, `scripts/nextpnr-update-report.mjs`): every example on the Basys
  3 (xc7a35t, -1) and the Urbana (xc7s50, -2), base against head, its slices, LUTs, flip-flops, minimum period (nextpnr's
  estimate) and run time. Before, the package was not one of its nextpnr packages: #7759's update ran no measurement. The
  7-series' utilization is read from its map report's rows (its flow has no summary of it).
