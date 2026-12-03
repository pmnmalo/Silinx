In detail:

- **Toolchain Settings: a programmer's path is data (#6994):** the path and version of a programmer found
  (`/opt/homebrew/bin/openFPGALoader (1.2.0)`) are left out of the translation (`data-no-i18n`), as the other names and
  paths are. The UI tests' check of untranslated text takes a path alone (with its version) as the same in both
  languages, a label that names a path still reported; the language test no longer fails on a machine with
  openFPGALoader installed (`test/ui/i18n-check.js`; tests: ui-i18n-check, UI app's Toolchain Settings with a
  programmer found).
