In detail:

- **The open flow's command-line tool runs from a release zip (#6235):** `packages/silinx-fpga/research/s3e-route/open-flow.mjs`,
  which the guide documents, imported the design corpus's `qualityOf` from `test/designs-corpus/lib.mjs`, and the release
  leaves test/ out: from the zip it failed with "Cannot find module". `qualityOf` and `describeQuality` moved, as they were,
  to `quality.mjs` beside the tool; the corpus's lib re-exports them. A new check, test/documented-tools.test.js, follows
  the imports of every tool the guide tells the user to run (`node <path>.mjs` in docs/user/) and fails on one that reaches
  a file the release leaves out (package-release.mjs's NOT_RELEASED). Its one exception, `scripts/measure-power.mjs`, whose
  data is ISE's XPower figures in test/fixtures/, is #6371. The release test runs `open-flow.mjs` from the unzipped app (its
  usage). Tests: documented-tools, release, designs-corpus.
