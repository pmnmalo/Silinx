In detail:

- **`node scripts/measure-power.mjs --compare` runs from a release zip (#6371):** the user's guide documents it, but it
  imported `test/examples-lib.mjs` and read its XPower figures from `test/fixtures/power/`, both of which the release
  leaves out ("Cannot find module"). The example projects' builder (`example`, `exampleUcf`, `exampleProject`,
  `targetName`, `S3E_TARGETS`) moved as it was to `scripts/example-project.mjs`, which `test/examples-lib.mjs`
  re-exports; the figures moved to `scripts/data/xpower-examples.json`, beside the tool. Its one exception in
  `test/documented-tools.test.js` is gone, and that check now also looks at the files a documented tool reads by their
  path (`path.join(ROOT, '…')`), not only at what it imports. Tests: documented-tools (measure-power's imports and
  data outside test/, the old read of test/ caught), power.
