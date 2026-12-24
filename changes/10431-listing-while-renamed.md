In detail:

- **Two UI tests no longer fail when a folder is renamed as they read it (#10431):** the tests of a device renamed or changed that
  fails halfway list the project's files and read them while the server moves their folder; a file gone in between is now waited
  for, only where they wait. No change of the product.
