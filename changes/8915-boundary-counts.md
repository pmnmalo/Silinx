In detail:

- **The HDL boundary's module counts (#8915):** `hdl-boundary.test.js` now expects 85 front-end modules and
  `silinx-hdl-package.test.js` 87 shims. Two changes (#8665's sv-pattern.js, #8895's interp-locals.js) each raised the
  counts by one from the same base, and their merge kept one bump. Tests: hdl-boundary, silinx-hdl-package.
