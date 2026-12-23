In detail:

- **The HLS's comparison says how far it is and goes on (#1862):** `scripts/hls-compare.mjs` prints each source and its
  time as it ends and keeps its results; `--continue` goes on from those of the same two commits, sources and options. A
  source over `--limit` seconds (600), or one a stopped run did not reach, is listed as not compared, and the exit code is
  then 3.
