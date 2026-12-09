In detail:

- **The Zybo Z7's PS program test reads it on the bench (#7951):** the UI test of a PS Program added to a Zybo Z7
  project expected its `ps` in silinx.json, where format 5 (#7892) no longer writes it; it now expects it on the
  board's bench part, and silinx.json without it. The product was right; only the test was stale.
