In detail:

- **Start-up's size measured the same on every build (#8443):** `scripts/boot-size.mjs` measures the eager part as
  app.js's static closure in one esbuild bundle, its dynamic imports left out and not tree-shaken (the whole of each
  module, as the server sends it), instead of the eager chunks of the split bundle, whose clashing names esbuild
  renamed in a race (one commit 3,650 or 3,651 KiB); the budget rebased on the new measure with the same headroom
  (3,736 KiB of 3,742), a test building it five times.
