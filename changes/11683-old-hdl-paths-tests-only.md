In detail:

- **The old paths in `core/` of the HDL front end's modules that only tests imported are gone (#11683):** 25 of the 48 left, each only a
  re-export of its module of the package `silinx-hdl`; the tests import the package's modules. Code outside this repository that used one
  imports the module from `packages/silinx-hdl/src/`.
