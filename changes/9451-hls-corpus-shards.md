In detail:

- **The HLS corpus runs in parts (#9451):** `npm run test:hls -- --shard 1/4` runs the first of four parts of its designs, so
  that they can run in parallel; the parts cover every design once.
