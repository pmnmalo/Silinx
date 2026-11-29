In detail:

- **The development builds within the workflows' API budget (#6119):** the Development menu's changes are typed by their
  issues' labels, and those labels were asked one REST request per issue (`devChanges`, scripts/build-info.mjs). With
  about 500 changelog fragments, and two builds per push to `main` (the Development build and the site's `dev/`), that was
  about 1000 requests a push, the installation's hourly budget, so the Publish and Pages' deploy steps failed with `API
  rate limit exceeded for installation`. The labels are now asked through GitHub's GraphQL API, 100 issues a query
  (`LABELS_BATCH`, `labelsQuery`: an issue or a pull request, its labels), at `GITHUB_GRAPHQL_URL` (else
  `GITHUB_API_URL`'s `/graphql`): 6 requests a build. An issue that is not there, or a query that fails, leaves its changes
  'other', as before. The Development build's Publish creates the `dev` release only when `gh release view` says there is
  none; another failure (the rate limit) fails the step with its message instead of trying to create a release that
  exists. Tests: build-info (one query for every 100 issues, GITHUB_GRAPHQL_URL, a failed query), build-dev-menu (a real
  build against a GraphQL API served by the test), ci-workflow (the Publish step).
