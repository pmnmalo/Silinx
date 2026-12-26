In detail:

- **The test corpora's downloads try again (#10956)**: on a 5xx or a 429 answer, or a network error, three tries, 5 and 15 seconds
  apart, for the design and HLS corpora, Yosys's tests, the LEKO / LEKU and EPFL circuits and AMD's `ap_int.h`, by the function
  that the Petri nets' download had (`scripts/download.mjs`). A 404 or a wrong SHA-256 is still an error at once.
