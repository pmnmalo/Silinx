In detail:

- **The build's fields read on Windows too (#7871):** `build/fields.mjs` imported silinx-pic24's modules by the
  repository's path as it is, which Windows' `D:\…` (a URL's scheme to the ESM loader) and a path with a `#` broke; it
  imports them by their file URLs. Test: silinx-xc16-bits (a repository reached through a path with a `#`).
