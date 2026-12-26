In detail:

- **The release's zip is smaller (#11182):** `scripts/package-release.mjs` writes the FPGAs' device descriptions in Brotli
  (`scripts/zip-devices.mjs`), 40 % of their size in gzip, and checks that each gives the same description. The zip's local server and
  command line read them. The repository, the site and the npm package keep gzip, which every browser decompresses. Tests: zip-devices, the
  release's.
