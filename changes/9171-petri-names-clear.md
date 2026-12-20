In short:

- **The Petri net editor:** a transition's name no longer hides under an arc.

In detail:

- **A Petri net transition's name clear of its arcs (#9171):** drawn on its right as before, else on its left, above or below
  its bar, the first place the fewest of its arcs cross (`core/petri-geometry.js` transitionLabelSide), its guard with it; the
  names and guards drawn with a halo of the canvas's colour.
