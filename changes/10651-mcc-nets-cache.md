In detail:

- **The nightly's Petri nets no longer fail on one lost download (#10651):** the Model Checking Contest's nets are kept in
  a cache of `nightly.yml`, each checked against its SHA-256 when it is taken from there, and
  `scripts/fetch-diagram-corpus.mjs` tries a download four times, with pauses, on a network error or a 5xx answer.
