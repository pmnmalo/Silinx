In detail:
- The shared project's path checks (`sharedPath`, `editablePath`) a module of their own, `core/collab-shared-paths.js`,
  so the page's start-up no longer loads `core/collab-doc.js` for them: the eager bundle 3651 → 3644 KiB, under its
  budget again (#8432).
