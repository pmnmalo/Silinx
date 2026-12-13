In detail:

- **Import Project no longer warns of a top's constraints file not written yet (#8347):** since a constraints file per top
  module (#8302), a project exported before its top's I/O Pin Planning was saved names `<device>/constraints/<top>.ucf`,
  which an import now takes as New Project's `top.ucf`: not missing.
