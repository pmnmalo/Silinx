In detail:

- **A page script split out of an editor selects a UI test (#9446):** a changed page script with no UI test of its name
  selects the nearest by name (`petri-pointer.js`: `test/ui/petri.test.js`); 123 of the 271 page scripts that selected none
  now select one (37 of the others are the label files, checked by a unit test).
