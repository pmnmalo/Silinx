In detail:

- **Deleting a path inside a file refused on Windows too (#10652):** the local server says `'src/a.vhd' is a file, not a
  folder`, as on the other systems; on Windows, which says of such a path that it is not there, it was taken as nothing to
  do. A test that compared names with Windows's separator is corrected.
