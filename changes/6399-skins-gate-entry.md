In detail:

- **Import Skin… in the import gate's list (#6399):** test/import-gate-coverage.test.js lists web/js/skins-user.js with
  its reason. A skin's file is read as data and never kept in a project: core/skin-store.js addSkin checks it and keeps
  what passed in the browser's preferences. A new test checks that the picked file's text, its size checked first, goes
  only to addSkin, and that nothing of it is written to a project.
