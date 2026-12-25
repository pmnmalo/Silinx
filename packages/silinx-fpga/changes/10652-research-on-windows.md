In detail:

- **Four research scripts run on Windows (#10652):** `gen-ioregs.mjs`, `ana-iobreg.mjs`, `dcm-mirror.mjs` and
  `gen-iobrand.mjs` of `research/s3e-bitstream` did nothing there: a path with `\` was not taken as the script run directly.
