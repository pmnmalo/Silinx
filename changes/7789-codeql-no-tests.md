In detail:

- **CodeQL leaves test/ out (#7789):** `codeql.yml`'s `paths-ignore` names `test`, and a change of `test/` alone no
  longer starts the nightly analysis: test-only code, never in the app, whose alerts were all false positives
  (about 59 dismissed). SECURITY.md and ONBOARDING.md say so.
