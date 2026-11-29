In detail:

- **Print's modules loaded on the first print (#6389):** File ▸ Print and Ctrl+P load `print-doc.js` (and with it
  print-view.js, print.js and highlight.js) when the user first prints, not at start-up: menus.js's `printActive` imports
  it then, and `printable` (a document in front) is menus.js's own. app.js's static closure goes from 701 modules to
  697 and the eager bundle from 3,775 to 3,760 KiB (found while checking #6389); the budget is now 697. Test: boot-size (the
  budget, Print's modules out of the closure), app-modules, the Print UI tests.
