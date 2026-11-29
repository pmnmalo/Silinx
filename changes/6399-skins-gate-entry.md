In detail:

- **Import Skin… in the import gate's list (#6399):** test/import-gate-coverage.test.js lists web/js/skins-user.js with
  its reason. A skin's file is read as data and never kept in a project: core/skin-store.js addSkin checks it and keeps
  what passed in the browser's preferences. A new test checks that the picked file's text, its size checked first, goes
  only to addSkin, and that nothing of it is written to a project.
- **The import gate's coverage on every pull request (#6399):** test/import-gate-coverage.test.js joins the repository's
  checks (REPO_WIDE in scripts/related-tests.mjs, 0.2 s). It scans every file input, drop, zip and upload, so a new
  importer that bypasses the gate fails its own pull request, not the next one.
