In detail:

- **Two unit tests failed on Windows (#8315):** test/bench-names.test.js and test/web-i18n.test.js imported a module by
  its absolute path, which Windows' ESM loader refuses ('d:' taken for a URL scheme); they import its file URL now.
  test/import-urls.test.js, one of the repository-wide checks, fails on an import() of a bare path in the tests, the
  scripts and the sources.
