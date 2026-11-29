In detail:

- **web/js/app.js split (#6281):** at 997 of code-size's 1000 lines, its Files and Libraries pages (the files by path and
  their folders' Rename and Delete, `moveFolder`, `dropFolder`, the library's modules) moved as they were to
  `web/js/files-page.js`, re-exported by app.js; app.js 877 lines. No behaviour changed. The page's start: one module
  more (test/boot-size.test.js's budget 713), the same code. `test/ui/files-page.test.js`: app.js's names as before, the
  pages on a project.
