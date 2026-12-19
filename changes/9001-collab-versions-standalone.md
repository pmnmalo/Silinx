In detail:

- **A UI test's browser edition (#9001):** `collab-versions.test.js`'s deletion for good (a browser's storage) now sets the
  browser edition's API with `test/ui/browser-edition.mjs` browserEdition, its GitHub sign-in stubbed while `api.standalone`
  is set: the Collaborate tab drawn meanwhile builds the Git menu, which read `api.githubSignedIn` and threw on the
  server edition's API (a page error, the test failed now and then). Tests: collab-versions.
