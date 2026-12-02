In detail:

- **Kept downloads checked against their pins by every process (#6922):** the RP2040's firmware files kept in
  `~/.silinx/rp2040/` are checked against their pinned SHA-256 by each process's first use, not only at download (the
  bootrom's words kept beside its bytes as downloaded, `<file>.src`, so that they can be); Arduino's avr-gcc keeps its
  tarball beside its files, and each process checks that tarball's SHA-512 against the pin and its sums against the
  files'. A kept file changed, or kept by an older version without what it is checked against, is downloaded again.
