In detail:

- **Compare's marks of a drawing escape its objects' ids (#6934):** web/js/drawing-diff-view.js writes each object's id
  into its marks' style sheet through `CSS.escape`, so an id with any character only selects its object; the FSM editor's
  side panel finds the field being typed in again by its key through `CSS.escape` too (web/js/fsm-side.js), an output's
  name with a quote kept focused. `test/safe-output.test.js` now reviews every style sheet of web/js built from a
  non-constant string as it does the HTML sinks.
