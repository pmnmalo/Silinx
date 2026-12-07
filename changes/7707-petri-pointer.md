In detail:

- **The Petri net editor's pointer and keys a module of their own (part of #7707):** moved as they were out of
  mountPetriEditor into web/js/petri-pointer.js (no change of what they do), for its box selection to come under the
  300-line cap (#405). Tests: the Petri net editor's UI tests as they were.
