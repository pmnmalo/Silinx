In detail:

- **The nextpnr update's measure jobs accept the 7-series' package (#7764):** `nextpnr-update.yml`'s check of the base's
  packages before `npm install` took only the Spartan's, so an update of `@silinx/nextpnr-himbaechel-xc7` failed its
  measure jobs (#7759) after #7760 made it one of the packages measured. Its pattern takes every package measured, which
  the test now checks.
