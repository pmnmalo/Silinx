In detail:

- **A page's bundler leaves Node out (#5934):** `createAvrGcc` imports Node's `node:module` by a variable's name, so that a
  browser bundle (Silinx's single-file edition, built by esbuild) does not try to resolve it; in Node it is imported as before.
