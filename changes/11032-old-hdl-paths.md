In detail:

- **The old paths in `core/` of the HDL front end's modules that nothing imported are gone (#11032):** 63 of 111, each only a
  re-export of its module of the package `silinx-hdl`. Code outside this repository that used one imports the module from
  `packages/silinx-hdl/src/`. A new module of the package needs no old path; the test asks that each one left is imported.
