In short:

- The release zip no longer ships the Spartan-6's and the 7-series' nextpnr: the first Place & Route of a Nexys3, Atlys
  or 7-series board downloads it once (about 6 and 10 MB), as the iCE40's, ECP5's and Gowin's already were.

In detail:

- **The Spartan-6's and the 7-series' nextpnr downloaded on first use (#6244):** `@silinx/nextpnr-himbaechel-spartan6`
  and `@silinx/nextpnr-himbaechel-xc7` join the packages the release zip leaves out (`DOWNLOADED_PACKAGES`; before, only
  their chip databases were left out, #2329). The local server's flow loads them through `loadOwn`
  (server/nextpnr-ice40-fetch.js): the installed package, else the one kept in `~/.silinx/nextpnr/nextpnr-spartan6-<version>`
  / `nextpnr-xc7-<version>`, else its npm tarball at package-lock.json's version and SHA-512, checked before its code runs
  (#4740), with the log line `Place & Route: downloading nextpnr-himbaechel-xc7 (about 10 MB, from registry.npmjs.org:
  once, then kept in …)…`; offline, `nextpnr-himbaechel-xc7 is not in this installation and could not be downloaded from
  … : connect to the Internet once`. `nextpnrS6Node(load)` and `nextpnrXc7Node({ load, moduleUrl })` take the loader; the
  7-series' worker threads import the module `ownModuleUrl` gives (one download when the module and its URL are asked at
  once). The local server's `/vendor/nextpnr-spartan6` and `/vendor/nextpnr-xc7` serve the installed package, else the
  copy it keeps (`ownFolder`). THIRD-PARTY-NOTICES marks both downloaded. The standalone build and the `silinx-fpga`
  package (its dependencies) are unchanged. Tests: nextpnr-s6-xc7-fetch (the first use, the cached use, offline, the
  runs apart, installed), vendor-routes, downloaded-packages, the release zip's.
