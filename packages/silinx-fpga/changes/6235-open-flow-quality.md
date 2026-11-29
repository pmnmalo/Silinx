In detail:

- **research/s3e-route/open-flow.mjs imports nothing of Silinx's tests (#6235):** its `--quality` writes the circuit's size
  and speed with `qualityOf`, now in `research/s3e-route/quality.mjs` beside it (with `describeQuality`), instead of
  Silinx's `test/designs-corpus/lib.mjs`, which a release leaves out. The JSON it writes is unchanged.
