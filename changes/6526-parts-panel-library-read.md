In detail:

- **The Parts panel reads your library only when there is one (#6526):** opening the circuit editor no longer loads the
  part packages' modules (with the HDL compiler) to read an empty library, nor draws the panel again seconds later, a
  redraw that could lose a click on the panel (the KiCad catalogue's UI tests, on a busy runner): your library is read
  when this browser keeps a part (`web/js/part-library-key.js`, a cheap look at its storage); and the panel's rows are
  built again only when something it shows changed (its search, folds, tool, symbols' standard, language, the project's
  parts, your library), not at every redraw of the editor, so a click on a row is not lost under a redraw. Tests: UI circuit-parts-panel (its rows not drawn again on their own: failed before),
  circuit-kicad-catalogue, circuit-kicad-actions, circuit-part-packages.
