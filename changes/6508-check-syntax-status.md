In detail:

- **Check Syntax of an assembly, JSON, TOML or Python file (#6508):** its run ended with "ERROR: status is not a
  function" on main, since the hidden status bar and its `status()` were removed (5775fa505) after the branch of
  `checkFileSyntax` for a file with its own checker (#6465, #6475, #6479) was merged; that branch now writes no status,
  as the others. `test/ui/editor-asm-check.test.js`, `editor-data-check.test.js`, `editor-py-check.test.js` pass again.
