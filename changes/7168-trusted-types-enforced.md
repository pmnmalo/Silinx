In short:

- Trusted Types are enforced in Silinx's pages: a script can no longer hand a page HTML, a script's address or code of
  its own; only Silinx's own, through its one policy.

In detail:

- **Trusted Types enforced (#7168, phase 5):** the pages' Content-Security-Policy requires Trusted Types for every
  script sink, the policy `silinx` alone (`server/csp.js`), in the local server's pages (no longer report-only), in the
  Workers it starts from its scripts (each sent with a policy of its own, `workerCsp`, which governs the Worker started
  from it, with the `'unsafe-eval'` of the code they run through `scriptFunction`) and in the static editions' `<meta>`
  (their Blob Workers run under it); Chromium, Firefox and WebKit enforce it. `test/ui/trusted-types.test.js` checks that
  a string handed to an HTML sink, a script's address, `eval` or a new policy throws, and that the policy's values pass.
  The single file's bundle takes a module imported by its `/core/…` path and by a relative one as one module (its real
  path), never two copies, which would make the policy twice; the UI tests' own HTML and Workers in a page go through
  the application's policy (`__tt`, `test/ui/harness.js`). The kill switch: `TRUSTED_TYPES_ENFORCED` in
  `server/csp.js` (SECURITY.md).
