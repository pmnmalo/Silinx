In detail:

- **One RegExp escape (#8392):** core/project-defaults.js's check of a top's constraints file (#8347) escaped the top's name
  with a copy of its own, which the repository's check of #4772 refuses (test/ident-escape.test.js failed on main): it uses
  core/escape.js's `escRegExp`, the same replacement. The check is now one of the repository-wide tests of every pull
  request (`REPO_WIDE` in scripts/related-tests.mjs), since it scans the sources and imports none of them, so no change
  selected it.
