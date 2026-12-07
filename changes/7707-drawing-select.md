In detail:

- **A drawing editor's selection of several items, shared (part of #7707):** the Circuit editor's (#7518) selection,
  Shift-click and the box dragged on the empty canvas, made a module of the drawing editors' own
  (web/js/drawing-select.js: each editor gives the items within a box and the group's move, in its units), the Circuit
  editor's through it (web/js/circuit-select.js, no change of what it does), for the state diagram's, the ASM chart's and
  the Petri net's to come. Tests: drawing-select (unit, new); the Circuit editor's UI tests as they were.
