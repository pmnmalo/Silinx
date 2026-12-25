In detail:

- **The Gowin's block RAM models: BLKSEL is of CE alone (#10658):** with the block not selected, the output register still loads on OCE and
  RESET still clears, as in Gowin's own models; both waited for the selection.
