In detail:

- **An SPI turned off in the middle of a word leaves its pins (#10639):** clearing SPIEN cancelled the word's SDI readings but not its edges to
  come, which went on driving SCK and SDO, and left them driven. `pps.outputAt` gives its event back, and the module cancels it.
