In detail:

- **Two developer scripts read the release zip's device descriptions (#11248):** `scripts/gen-package-io.mjs` and `scripts/measure-power.mjs`
  read them in Brotli (`.json.br`) as in gzip, through the toolchain's own loader; `gen-package-io.mjs` finding none says so and writes
  nothing, where it wrote `core/package-io.js` with no package.
