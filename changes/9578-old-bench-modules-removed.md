In detail:

- **The old names of the bench's modules removed (#9578):** the 110 modules renamed in #7926 (`core/system-doc.js`, now
  `core/bench-doc.js`, and the others of `core/`, `server/` and `web/js/`) were kept for one release as re-exports, which
  nothing imports any more. A repository-wide test checks that every module imported by its path exists.
