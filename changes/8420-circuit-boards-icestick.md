In detail:

- **The circuit editor's Boards test lists the iCEstick (#8420):** since the iCEstick is a part of the bench (#8365), the
  Parts panel's Boards hold the iCEstick and the iCEstick + VGA; `test/ui/circuit-boards.test.js` expected the list
  before it and failed. The list was right; the test now expects both.
