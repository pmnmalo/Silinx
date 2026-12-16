In detail:

- **The Design pane's re-click test waits for each view to open, not a fixed 400 ms (#8589):**
  `test/ui/design-reclick.test.js` read the view in front 400 ms after a click. On a slow runner, the u_fsm row's
  [Schematic] view opened after that, so the test took the previous badge's view for the badge's own. After a click that
  opens a view, it now waits until the view in front changes. Where the view is already in front, it waits until nothing has
  loaded or changed for 1 s. Every read then waits until no request is pending and the view has stayed the same for 300 ms. The
  requests are tracked in Chrome through the DevTools Protocol and in Firefox and WebKit through Playwright. A wait that does
  not settle in 30 s fails the test; the whole test's time limit is 5 minutes.
