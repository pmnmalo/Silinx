In detail:

- **test/ui/generated-hdl.test.js on main (#6520):** its check of the text editor's bar counted the closed ⋮ menu's items
  (#6426) as the bar's buttons, hidden by their menu but with no hidden attribute; it leaves them out now, and the
  bar's buttons end with the ⋮ menu's (a read-only view keeps its view's settings).
