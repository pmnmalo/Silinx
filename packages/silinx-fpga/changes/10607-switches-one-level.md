In detail:

- **A switch bus by direction at one level (#10607):** `boardAutoAssign` with `byDirection` puts a port named as a switch on
  the board's free switches and buttons of its first bit's level only; the bits left stay unmatched. The iCEBreaker + VGA's
  BTN_N, active low, no longer follows its BTN1..BTN3, active high.
